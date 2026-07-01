import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createSeededRandom } from './random.js';
import {
  ACTIVE_BODY_LIMIT,
  addPerturberBody,
  createDefaultState,
  createPresetState,
  createRandomState,
  getBodyRadius,
  isBlackHoleBody,
  PERTURBER_PRESETS,
  pruneEscapedPerturbers,
  resolveBlackHoleAbsorptions,
  setBodyMass,
  stepSimulation,
  THREE_BODY_PRESETS,
  trimTrails
} from './physics.js';
import {
  clearEndingState,
  createEndingState,
  detectEnding,
  reconcileEndingState
} from './endings.js';
import { computeBestViewFrame } from './view.js';
import {
  CAMERA_MODES,
  computeBodyViewFrame,
  resolveFollowedBodyName
} from './cameraModes.js';
import { createSpaceAudio } from './audio.js';
import {
  exitDocumentFullscreen,
  getFullscreenElement,
  isFullscreenSupported,
  requestDocumentFullscreen
} from './fullscreen.js';
import {
  DEFAULT_LANGUAGE,
  SUPPORTED_LANGUAGES,
  getLanguageLabel,
  translate
} from './i18n.js';
import {
  computeEnergyDrift,
  computeSystemMetrics,
  createEnergyBaseline,
  formatMetricValue
} from './metrics.js';

const container = document.querySelector('#app');
const errorEl = document.querySelector('#webgl-error');

function showError(message) {
  if (errorEl) {
    errorEl.textContent = message;
    errorEl.hidden = false;
  }
}

if (!container || !window.WebGLRenderingContext) {
  showError(translate(DEFAULT_LANGUAGE, 'app.error.webglUnsupported'));
} else {
  try {
    startApp();
  } catch (error) {
    showError(translate(DEFAULT_LANGUAGE, 'app.error.webglStartFailed', { message: error.message }));
  }
}

function startApp() {
  const COLLISION_EFFECT_DURATION = 1.35;
  const COLLISION_RESTART_DELAY = 1.7;
  const GRAVITATIONAL_WAVE_DURATION = 1.85;
  const ESCAPE_MARKER_SCALE = 1.45;
  const PERTURBER_ESCAPE_DISTANCE = 96;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 2400);
  const controls = new OrbitControls(camera, renderer.domElement);
  const textureLoader = new THREE.TextureLoader();
  const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

  let state = createDefaultState();
  let energyBaseline = createEnergyBaseline(computeSystemMetrics(state));
  let lastMetricsUpdateAt = 0;
  let paused = false;
  let speed = 1;
  let trailLength = 420;
  let showTrails = true;
  let showLines = true;
  let randomSeed = 76;
  let viewTransition = null;
  let cameraMode = CAMERA_MODES.free;
  let followedBodyName = 'A';
  let cinematicAngle = 0;
  let currentLanguage = DEFAULT_LANGUAGE;
  let statusMessageResolver = () => t('app.status.running');
  let textureWarningResolver = null;
  let fallbackFullscreen = false;
  let placementMode = false;
  let selectedPerturberKey = 'jupiter';
  let refreshHud = () => {};
  let metricKinetic = null;
  let metricPotential = null;
  let metricTotal = null;
  let metricDrift = null;
  let metricAngular = null;
  let metricBodies = null;
  const audioController = createSpaceAudio();
  let musicEnabled = false;
  const endingState = createEndingState();
  const highlightedEscapes = new Set();
  const dropRaycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const dropPlane = new THREE.Plane();

  const bodyTexturePaths = {
    A: '/assets/textures/body-a.png',
    B: '/assets/textures/body-b.png',
    C: '/assets/textures/body-c.png'
  };
  const backgroundTexturePath = '/assets/backgrounds/deep-space-panorama.png';
  const bodyFallbackSeeds = {
    A: 176,
    B: 276,
    C: 376
  };
  const cameraLabelKeys = {
    [CAMERA_MODES.free]: 'camera.free',
    [CAMERA_MODES.cinematic]: 'camera.cinematic',
    [CAMERA_MODES.body]: 'camera.body'
  };
  const cameraModeLabels = {
    en: 'View mode',
    zh: '视角模式',
    es: 'Modo de vista',
    ko: '시점 모드',
    ja: '視点モード'
  };
  const compactLanguageLabels = {
    en: 'EN',
    zh: '中文',
    es: 'ES',
    ko: 'KO',
    ja: 'JA'
  };
  const presetLabelKeys = {
    random: 'preset.random',
    lagrange: 'preset.lagrange',
    'figure-eight': 'preset.figureEight',
    euler: 'preset.euler'
  };
  const perturberLabelKeys = {
    mercury: 'perturber.mercury',
    venus: 'perturber.venus',
    mars: 'perturber.mars',
    jupiter: 'perturber.jupiter',
    saturn: 'perturber.saturn',
    uranus: 'perturber.uranus',
    neptune: 'perturber.neptune',
    sun: 'perturber.sun',
    blackhole: 'perturber.blackhole'
  };
  const fallbackTextureCache = new Map();

  const bodyMeshes = [];
  const trailLines = [];
  const gravityLines = [];
  const endingEffects = {
    collision: null,
    escape: null,
    absorptions: []
  };

  scene.background = new THREE.Color(0x030712);
  scene.fog = new THREE.FogExp2(0x050816, 0.006);

  camera.position.set(0, 12, 24);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.minDistance = 3;
  controls.maxDistance = 420;
  controls.zoomSpeed = 1.35;

  scene.add(new THREE.AmbientLight(0x9db8ff, 0.32));
  const keyLight = new THREE.DirectionalLight(0xffffff, 2.35);
  keyLight.position.set(18, 14, 22);
  scene.add(keyLight);
  const starTexture = createDiscTexture(64, 0.72);
  loadDeepSpaceBackground();
  scene.add(createStars(720, 260, 0xffffff, 1.45, 76, starTexture));
  scene.add(createStars(220, 90, 0x8be9ff, 2.1, 177, starTexture));
  addBodies();
  addGravityLines();
  applyBestViewFrame({ animate: false });
  bindControls();
  bindPlacementControls();
  if (import.meta.env.DEV) {
    const debugState = {
      getBodyPositions: () => state.bodies.map((body) => body.position.toArray()),
      getBodyMasses: () => state.bodies.map((body) => body.mass),
      getCameraPosition: () => camera.position.toArray(),
      getCameraDistance: () => camera.position.length(),
      getVisibility: () => ({ trails: showTrails, lines: showLines }),
      isPaused: () => paused,
      setPaused: (value) => { paused = Boolean(value); },
      getViewFrame: () => computeBestViewFrame(state.bodies, getViewOptions())
    };
    debugState.forceCollisionEnding = () => {
      clearEndingVisuals();
      clearEndingState(endingState);
      const radiusSum = getBodyRadius(state.bodies[0].mass) + getBodyRadius(state.bodies[1].mass);
      state.bodies[0].position.set(-radiusSum * 0.22, 0, 0);
      state.bodies[1].position.set(radiusSum * 0.22, 0, 0);
      state.bodies[0].velocity.set(0, 0, 0);
      state.bodies[1].velocity.set(0, 0, 0);
      state.bodies[2].position.set(5, 0, 0);
      state.bodies[2].velocity.set(0, 0, 0);
      trimTrails(state, trailLength);
    };
    debugState.forceEscapeEnding = () => {
      clearEndingVisuals();
      clearEndingState(endingState);
      state.bodies[0].position.set(-4, 0, 0);
      state.bodies[0].velocity.set(0, 0, 0.18);
      state.bodies[1].position.set(4, 0, 0);
      state.bodies[1].velocity.set(0, 0, -0.18);
      state.bodies[2].position.set(38, 0, 0);
      state.bodies[2].velocity.set(1.35, 0, 0);
      trimTrails(state, trailLength);
    };
    globalThis.__threeBodySimulator = debugState;
    globalThis.__threeBodyDebug = debugState;
  }
  animate();

  function t(key, params) {
    return translate(currentLanguage, key, params);
  }

  function resolveTranslationParams(params) {
    return Object.fromEntries(Object.entries(params).map(([name, value]) => {
      return [name, typeof value === 'function' ? value() : value];
    }));
  }

  function translatePresetLabel(presetKey) {
    const translationKey = presetLabelKeys[presetKey];
    return translationKey ? t(translationKey) : THREE_BODY_PRESETS[presetKey]?.label || presetKey;
  }

  function translatePerturberLabel(perturberKey) {
    const translationKey = perturberLabelKeys[perturberKey];
    return translationKey ? t(translationKey) : PERTURBER_PRESETS[perturberKey]?.label || perturberKey;
  }

  function translateCameraModeLabel() {
    return cameraModeLabels[currentLanguage] || cameraModeLabels[DEFAULT_LANGUAGE];
  }

  function setComputedStatusMessage(resolver) {
    statusMessageResolver = resolver;
    updateStatus();
  }

  function setLocalizedStatusMessage(key, params = {}) {
    setComputedStatusMessage(() => t(key, resolveTranslationParams(params)));
  }

  function setEndingStatusMessage(currentEnding) {
    setComputedStatusMessage(() => getEndingStatusMessage(currentEnding));
  }

  function setLocalizedTextureWarning(key) {
    textureWarningResolver = () => t(key);
    updateStatus();
  }

  function updateStatus() {
    const statusEl = document.querySelector('#status');
    if (!statusEl) return;
    const statusMessage = statusMessageResolver();
    const textureWarning = textureWarningResolver ? textureWarningResolver() : '';
    statusEl.textContent = textureWarning
      ? `${statusMessage} · ${textureWarning}`
      : statusMessage;
  }

  function createDiscTexture(size, coreStrength) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext('2d');
    const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, `rgba(255, 255, 255, ${coreStrength})`);
    gradient.addColorStop(0.35, 'rgba(255, 255, 255, 0.42)');
    gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, size, size);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  function createFallbackBodyTexture(body) {
    if (fallbackTextureCache.has(body.name)) {
      return fallbackTextureCache.get(body.name);
    }

    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext('2d');
    const baseColor = new THREE.Color(body.color);
    const darkColor = baseColor.clone().multiplyScalar(0.4);
    const midColor = baseColor.clone().lerp(new THREE.Color(0xf8fafc), 0.18);
    const lightColor = baseColor.clone().lerp(new THREE.Color(0xffffff), 0.34);
    const random = createSeededRandom(bodyFallbackSeeds[body.name] ?? 76);

    context.fillStyle = `#${darkColor.getHexString()}`;
    context.fillRect(0, 0, size, size);

    for (let band = 0; band < 9; band += 1) {
      const y = (band / 9) * size;
      const height = size * (0.08 + random() * 0.09);
      const alpha = 0.12 + random() * 0.16;
      context.fillStyle = band % 2 === 0
        ? `rgba(${Math.round(midColor.r * 255)}, ${Math.round(midColor.g * 255)}, ${Math.round(midColor.b * 255)}, ${alpha})`
        : `rgba(${Math.round(lightColor.r * 255)}, ${Math.round(lightColor.g * 255)}, ${Math.round(lightColor.b * 255)}, ${alpha * 0.7})`;
      context.fillRect(0, y, size, height);
    }

    for (let i = 0; i < 2400; i += 1) {
      const x = Math.floor(random() * size);
      const y = Math.floor(random() * size);
      const brightness = 0.55 + random() * 0.45;
      const alpha = 0.03 + random() * 0.08;
      context.fillStyle = `rgba(${Math.round(255 * brightness)}, ${Math.round(220 * brightness)}, ${Math.round(180 * brightness)}, ${alpha})`;
      context.fillRect(x, y, 2, 2);
    }

    const vignette = context.createRadialGradient(size / 2, size / 2, size * 0.22, size / 2, size / 2, size * 0.58);
    vignette.addColorStop(0, 'rgba(255, 255, 255, 0.12)');
    vignette.addColorStop(0.72, 'rgba(255, 255, 255, 0)');
    vignette.addColorStop(1, 'rgba(0, 0, 0, 0.28)');
    context.fillStyle = vignette;
    context.fillRect(0, 0, size, size);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = maxAnisotropy;
    texture.needsUpdate = true;
    fallbackTextureCache.set(body.name, texture);
    return texture;
  }

  function configureBodyTexture(texture) {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = maxAnisotropy;
    texture.needsUpdate = true;
    return texture;
  }

  function loadBodyTexture(body, material) {
    const texturePath = bodyTexturePaths[body.name];
    if (!texturePath) return;

    textureLoader.load(
      texturePath,
      (texture) => {
        material.map = configureBodyTexture(texture);
        material.needsUpdate = true;
      },
      undefined,
      () => {
        console.warn(`[three-body-simulator] Failed to load texture: ${texturePath}`);
        setLocalizedTextureWarning('warning.textureFallback');
      }
    );
  }

  function loadDeepSpaceBackground() {
    textureLoader.load(
      backgroundTexturePath,
      (texture) => {
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = maxAnisotropy;
        const geometry = new THREE.SphereGeometry(1050, 96, 48);
        const material = new THREE.MeshBasicMaterial({
          map: texture,
          side: THREE.BackSide,
          depthWrite: false
        });
        const sky = new THREE.Mesh(geometry, material);
        sky.renderOrder = -100;
        scene.add(sky);
      },
      undefined,
      () => {
        console.warn(`[three-body-simulator] Failed to load background: ${backgroundTexturePath}`);
        setLocalizedTextureWarning('warning.backgroundFallback');
      }
    );
  }

  function createStars(count, radius, color, size, seed, texture) {
    const random = createSeededRandom(seed);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const baseColor = new THREE.Color(color);

    for (let i = 0; i < count; i += 1) {
      const theta = random() * Math.PI * 2;
      const phi = Math.acos(2 * random() - 1);
      const distance = radius * (0.55 + random() * 0.45);
      const starColor = baseColor.clone().lerp(new THREE.Color(0x5eead4), random() * 0.22);

      positions[i * 3] = Math.sin(phi) * Math.cos(theta) * distance;
      positions[i * 3 + 1] = Math.cos(phi) * distance;
      positions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * distance;
      colors[i * 3] = starColor.r;
      colors[i * 3 + 1] = starColor.g;
      colors[i * 3 + 2] = starColor.b;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const material = new THREE.PointsMaterial({
      size,
      sizeAttenuation: true,
      map: texture,
      vertexColors: true,
      transparent: true,
      opacity: 0.82,
      depthWrite: false
    });
    return new THREE.Points(geometry, material);
  }

  function createBodyMesh(body) {
    const group = new THREE.Group();
    const geometry = new THREE.SphereGeometry(getBodyRadius(body.mass), 48, 32);
    const texture = createFallbackBodyTexture(body);
    const isSun = body.presetKey === 'sun';
    const isBlackHole = isBlackHoleBody(body);
    const material = new THREE.MeshStandardMaterial({
      color: isBlackHole ? 0x02040a : 0xffffff,
      map: isBlackHole ? null : texture,
      emissive: new THREE.Color(body.color).multiplyScalar(isSun ? 0.62 : 0.06),
      emissiveIntensity: isSun ? 0.75 : 0.14,
      roughness: isSun ? 0.54 : 0.9,
      metalness: 0.02
    });
    const mesh = new THREE.Mesh(geometry, material);
    const haloGeometry = new THREE.SphereGeometry(getBodyRadius(body.mass) * 1.58, 48, 32);
    const haloMaterial = new THREE.MeshBasicMaterial({
      color: body.color,
      transparent: true,
      opacity: isBlackHole ? 0.12 : 0.045,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const halo = new THREE.Mesh(haloGeometry, haloMaterial);
    const light = new THREE.PointLight(body.color, isSun ? 3.6 : 0.85, isSun ? 90 : 34);

    group.add(halo, mesh, light);
    let accretion = null;
    let accretionOuter = null;
    let lensRing = null;
    if (isBlackHole) {
      const radius = getBodyRadius(body.mass);
      accretion = new THREE.Mesh(
        new THREE.TorusGeometry(radius * 1.65, radius * 0.045, 18, 128),
        new THREE.MeshBasicMaterial({
          color: 0xfff2bf,
          transparent: true,
          opacity: 0.92,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      accretionOuter = new THREE.Mesh(
        new THREE.TorusGeometry(radius * 2.35, radius * 0.075, 18, 128),
        new THREE.MeshBasicMaterial({
          color: 0xff8a3d,
          transparent: true,
          opacity: 0.52,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      lensRing = new THREE.Mesh(
        new THREE.TorusGeometry(radius * 1.98, radius * 0.032, 16, 128),
        new THREE.MeshBasicMaterial({
          color: 0xfbbf77,
          transparent: true,
          opacity: 0.38,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      accretion.rotation.x = Math.PI / 2.8;
      accretionOuter.rotation.x = Math.PI / 2.72;
      lensRing.rotation.x = Math.PI / 2;
      lensRing.rotation.z = Math.PI / 6;
      group.add(accretion, accretionOuter, lensRing);
    }
    scene.add(group);
    loadBodyTexture(body, material);
    return { group, mesh, halo, light, accretion, accretionOuter, lensRing };
  }

  function createTrailLine(body) {
    const trailGeometry = new THREE.BufferGeometry();
    const trailMaterial = new THREE.LineBasicMaterial({
      color: body.color,
      transparent: true,
      opacity: body.role === 'perturber' ? 0.5 : 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const trail = new THREE.Line(trailGeometry, trailMaterial);
    scene.add(trail);
    return trail;
  }

  function addBodyVisual(body) {
    bodyMeshes.push(createBodyMesh(body));
    trailLines.push(createTrailLine(body));
  }

  function addBodies() {
    state.bodies.forEach(addBodyVisual);
  }

  function addGravityLines() {
    for (let a = 0; a < state.bodies.length; a += 1) {
      for (let b = a + 1; b < state.bodies.length; b += 1) {
        const geometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
        const material = new THREE.LineBasicMaterial({
          color: 0x93c5fd,
          transparent: true,
          opacity: state.bodies[a].role === 'perturber' || state.bodies[b].role === 'perturber' ? 0.09 : 0.18,
          depthWrite: false
        });
        const line = new THREE.Line(geometry, material);
        scene.add(line);
        gravityLines.push({ line, pair: [a, b] });
      }
    }
  }

  function createLabelTexture(text) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 96;
    const context = canvas.getContext('2d');
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = 'rgba(6, 12, 24, 0.82)';
    context.strokeStyle = 'rgba(145, 255, 227, 0.85)';
    context.lineWidth = 4;
    drawRoundedRect(context, 8, 8, canvas.width - 16, canvas.height - 16, 18);
    context.fill();
    context.stroke();
    context.fillStyle = '#f3fbff';
    context.font = '600 30px Inter, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(text, canvas.width / 2, canvas.height / 2);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  function createLabelSprite(text) {
    const texture = createLabelTexture(text);
    const material = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthWrite: false
    });
    const sprite = new THREE.Sprite(material);
    sprite.scale.set(3.9, 1.46, 1);
    return sprite;
  }

  function setLabelSpriteText(sprite, text) {
    const previousMap = sprite.material.map;
    sprite.material.map = createLabelTexture(text);
    sprite.material.needsUpdate = true;
    previousMap?.dispose();
  }

  function drawRoundedRect(context, x, y, width, height, radius) {
    context.beginPath();
    context.moveTo(x + radius, y);
    context.lineTo(x + width - radius, y);
    context.quadraticCurveTo(x + width, y, x + width, y + radius);
    context.lineTo(x + width, y + height - radius);
    context.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
    context.lineTo(x + radius, y + height);
    context.quadraticCurveTo(x, y + height, x, y + height - radius);
    context.lineTo(x, y + radius);
    context.quadraticCurveTo(x, y, x + radius, y);
    context.closePath();
  }

  function getEndingStatusMessage(currentEnding) {
    if (currentEnding.type === 'collision') {
      return t('status.collision', {
        first: currentEnding.bodies[0],
        second: currentEnding.bodies[1]
      });
    }

    if (currentEnding.type === 'escape') {
      return t('status.escape', { body: currentEnding.body });
    }

    return t('app.status.running');
  }

  function createCollisionEffect(position) {
    const group = new THREE.Group();
    group.position.copy(position);

    const light = new THREE.PointLight(0xfff1a8, 0, 26);
    group.add(light);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.6, 0.82, 48),
      new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.68,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    group.add(ring);

    const particleCount = 36;
    const positions = new Float32Array(particleCount * 3);
    const velocities = [];
    const random = createSeededRandom(76 + Math.round(state.elapsed * 1000));
    for (let i = 0; i < particleCount; i += 1) {
      const direction = new THREE.Vector3(
        random() * 2 - 1,
        random() * 2 - 1,
        random() * 2 - 1
      ).normalize();
      const speedValue = 3.5 + random() * 5.5;
      velocities.push(direction.multiplyScalar(speedValue));
    }

    const particleGeometry = new THREE.BufferGeometry();
    particleGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const particleMaterial = new THREE.PointsMaterial({
      color: 0xfff7cc,
      size: 0.34,
      map: starTexture,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const particles = new THREE.Points(particleGeometry, particleMaterial);
    group.add(particles);
    scene.add(group);

    return {
      group,
      light,
      ring,
      particles,
      velocities,
      startedAt: state.elapsed,
      restartAt: state.elapsed + COLLISION_RESTART_DELAY,
      disposed: false
    };
  }

  function createAbsorptionEffect(event) {
    if (event.kind === 'black-hole-merge') {
      createGravitationalWaveEffect(event);
      return;
    }

    const group = new THREE.Group();
    group.position.set(event.position.x, event.position.y, event.position.z);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.8, 0.035, 12, 80),
      new THREE.MeshBasicMaterial({
        color: 0xffd28a,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );

    const particles = new THREE.Points(
      new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(30 * 3), 3)),
      new THREE.PointsMaterial({
        color: 0xfff3bf,
        size: 0.22,
        map: starTexture,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );

    group.add(ring, particles);
    scene.add(group);
    endingEffects.absorptions.push({
      group,
      ring,
      particles,
      startedAt: state.elapsed,
      duration: 1.1
    });
  }

  function createGravitationalWaveEffect(event) {
    const group = new THREE.Group();
    group.position.set(event.position.x, event.position.y, event.position.z);
    const baseRadius = Math.max(1.1, getBodyRadius(event.newMass) * 0.95);
    const colors = [0xdbeafe, 0x93c5fd, 0x38bdf8];
    const rings = colors.map((color, index) => {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(baseRadius * (1 + index * 0.18), 0.026 + index * 0.012, 10, 128),
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.78 - index * 0.12,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      group.add(ring);
      return ring;
    });

    const particleCount = 84;
    const particlePositions = new Float32Array(particleCount * 3);
    const velocities = [];
    const random = createSeededRandom(Math.round(event.newMass * 1000) + 76);
    for (let i = 0; i < particleCount; i += 1) {
      const angle = random() * Math.PI * 2;
      const radius = baseRadius * (0.42 + random() * 0.38);
      particlePositions[i * 3] = Math.cos(angle) * radius;
      particlePositions[i * 3 + 1] = (random() - 0.5) * baseRadius * 0.18;
      particlePositions[i * 3 + 2] = Math.sin(angle) * radius;
      velocities.push(new THREE.Vector3(
        Math.cos(angle) * (2.6 + random() * 2.4),
        (random() - 0.5) * 0.75,
        Math.sin(angle) * (2.6 + random() * 2.4)
      ));
    }

    const particles = new THREE.Points(
      new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(particlePositions, 3)),
      new THREE.PointsMaterial({
        color: 0xbfefff,
        size: 0.16,
        map: starTexture,
        transparent: true,
        opacity: 0.82,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );

    group.add(particles);
    scene.add(group);
    endingEffects.absorptions.push({
      type: 'black-hole-merge',
      group,
      rings,
      particles,
      velocities,
      startedAt: state.elapsed,
      duration: GRAVITATIONAL_WAVE_DURATION
    });
  }

  function applyEscapeEmphasis(bodyName) {
    const index = state.bodies.findIndex((body) => body.name === bodyName);
    if (index < 0) return null;
    const visual = bodyMeshes[index];
    const trail = trailLines[index];
    const marker = new THREE.Sprite(new THREE.SpriteMaterial({
      map: createDiscTexture(96, 0.9),
      color: 0x8bffe3,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    }));
    marker.scale.setScalar(2.5);
    visual.group.add(marker);

    const label = createLabelSprite(t('label.escapeBody', { body: bodyName }));
    visual.group.add(label);

    return {
      bodyName,
      index,
      trail,
      trailColor: trail.material.color.clone(),
      trailOpacity: trail.material.opacity,
      marker,
      label,
      baseLightIntensity: visual.light.intensity,
      baseHaloOpacity: visual.halo.material.opacity
    };
  }

  function syncEscapeLabel() {
    if (!endingEffects.escape) return;
    const { bodyName, label } = endingEffects.escape;
    setLabelSpriteText(label, t('label.escapeBody', { body: bodyName }));
  }

  function clearEndingVisuals() {
    if (endingEffects.collision) {
      if (!endingEffects.collision.disposed) {
        endingEffects.collision.particles.geometry.dispose();
        endingEffects.collision.particles.material.dispose();
        endingEffects.collision.ring.geometry.dispose();
        endingEffects.collision.ring.material.dispose();
        scene.remove(endingEffects.collision.group);
      }
      endingEffects.collision = null;
    }

    if (endingEffects.escape) {
      const { index, trail, trailColor, trailOpacity, marker, label, baseLightIntensity, baseHaloOpacity } = endingEffects.escape;
      trail.material.color.copy(trailColor);
      trail.material.opacity = trailOpacity;
      bodyMeshes[index].light.intensity = baseLightIntensity;
      bodyMeshes[index].halo.material.opacity = baseHaloOpacity;
      bodyMeshes[index].group.remove(marker);
      bodyMeshes[index].group.remove(label);
      marker.material.map.dispose();
      marker.material.dispose();
      label.material.map.dispose();
      label.material.dispose();
      endingEffects.escape = null;
    }

    endingEffects.absorptions.forEach(disposeAbsorptionEffect);
    endingEffects.absorptions.length = 0;
  }

  function triggerEndingEffects(currentEnding) {
    clearEndingVisuals();

    if (currentEnding.type === 'collision') {
      setComputedStatusMessage(() => {
        return `${getEndingStatusMessage(currentEnding)} · ${t('status.collisionRestarting')}`;
      });
      currentEnding.bodies.forEach((bodyName) => {
        const index = state.bodies.findIndex((body) => body.name === bodyName);
        if (index >= 0 && bodyMeshes[index]) {
          bodyMeshes[index].group.visible = false;
          trailLines[index].material.opacity = 0.14;
        }
      });
      endingEffects.collision = createCollisionEffect(
        new THREE.Vector3(currentEnding.position.x, currentEnding.position.y, currentEnding.position.z)
      );
      return;
    }

    if (currentEnding.type === 'escape') {
      setEndingStatusMessage(currentEnding);
      endingEffects.escape = applyEscapeEmphasis(currentEnding.body);
    }
  }

  function updateEndingEffects() {
    if (endingEffects.collision) {
      const elapsed = state.elapsed - endingEffects.collision.startedAt;
      const progress = Math.min(1, elapsed / COLLISION_EFFECT_DURATION);
      const fade = 1 - progress;

      if (!endingEffects.collision.disposed) {
        endingEffects.collision.light.intensity = 12 * fade;
        const ringScale = 1 + progress * 13;
        endingEffects.collision.ring.scale.setScalar(ringScale);
        endingEffects.collision.ring.quaternion.copy(camera.quaternion);
        endingEffects.collision.ring.material.opacity = 0.72 * fade;

        const positions = endingEffects.collision.particles.geometry.attributes.position.array;
        endingEffects.collision.velocities.forEach((velocity, index) => {
          positions[index * 3] = velocity.x * elapsed;
          positions[index * 3 + 1] = velocity.y * elapsed;
          positions[index * 3 + 2] = velocity.z * elapsed;
        });
        endingEffects.collision.particles.geometry.attributes.position.needsUpdate = true;
        endingEffects.collision.particles.material.opacity = 0.98 * fade;
      }

      if (progress >= 1 && !endingEffects.collision.disposed) {
        endingEffects.collision.particles.geometry.dispose();
        endingEffects.collision.particles.material.dispose();
        endingEffects.collision.ring.geometry.dispose();
        endingEffects.collision.ring.material.dispose();
        scene.remove(endingEffects.collision.group);
        endingEffects.collision.disposed = true;
      }

      if (state.elapsed >= endingEffects.collision.restartAt) {
        randomSeed += 1;
        state = createRandomState(randomSeed);
        resetMetricsBaseline();
        const solutionPreset = document.querySelector('#solution-preset');
        if (solutionPreset) solutionPreset.value = 'random';
        resetVisualObjects();
        refreshHud();
        updateMetricsPanel(true);
        applyBestViewFrame();
        setLocalizedStatusMessage('status.randomRegenerated');
      }
    }

    if (endingEffects.escape) {
      const { index, trail, marker, label } = endingEffects.escape;
      const visual = bodyMeshes[index];
      trail.material.color.set(0xb6fff1);
      trail.material.opacity = 1;
      visual.light.intensity = endingEffects.escape.baseLightIntensity + 1.2;
      visual.halo.material.opacity = 0.24;
      const pulse = 1 + Math.sin(state.elapsed * 5.4) * 0.16;
      marker.position.set(0, 0, 0);
      marker.scale.setScalar(ESCAPE_MARKER_SCALE * pulse + getBodyRadius(state.bodies[index].mass) * 1.45);
      label.position.set(0, getBodyRadius(state.bodies[index].mass) * 2.9, 0);
      label.material.opacity = 0.82 + Math.sin(state.elapsed * 3.2) * 0.1;
    }

    updateAbsorptionEffects();
  }

  function updateAbsorptionEffects() {
    endingEffects.absorptions = endingEffects.absorptions.filter((effect) => {
      const progress = Math.min(1, (state.elapsed - effect.startedAt) / effect.duration);
      const fade = 1 - progress;
      if (effect.type === 'black-hole-merge') {
        effect.rings.forEach((ring, index) => {
          ring.scale.setScalar(1 + progress * (7.5 + index * 3.6));
          ring.quaternion.copy(camera.quaternion);
          ring.material.opacity = (0.76 - index * 0.14) * fade;
        });
        const positions = effect.particles.geometry.attributes.position.array;
        effect.velocities.forEach((velocity, index) => {
          positions[index * 3] += velocity.x * 0.012;
          positions[index * 3 + 1] += velocity.y * 0.012;
          positions[index * 3 + 2] += velocity.z * 0.012;
        });
        effect.particles.geometry.attributes.position.needsUpdate = true;
      } else {
        effect.ring.scale.setScalar(1 + progress * 4.8);
        effect.ring.quaternion.copy(camera.quaternion);
        effect.ring.material.opacity = 0.88 * fade;
      }
      effect.particles.material.opacity = 0.9 * fade;

      if (progress < 1) return true;

      disposeAbsorptionEffect(effect);
      return false;
    });
  }

  function disposeAbsorptionEffect(effect) {
    if (effect.rings) {
      effect.rings.forEach((ring) => {
        ring.geometry.dispose();
        ring.material.dispose();
      });
    }
    if (effect.ring) {
      effect.ring.geometry.dispose();
      effect.ring.material.dispose();
    }
    effect.particles.geometry.dispose();
    effect.particles.material.dispose();
    scene.remove(effect.group);
  }

  function syncBodies() {
    state.bodies.forEach((body, index) => {
      const visual = bodyMeshes[index];
      if (!visual) return;
      visual.group.position.copy(body.position);
      visual.mesh.rotation.y += 0.01 + body.mass * 0.0015;
      visual.halo.scale.setScalar(1 + Math.sin(state.elapsed * 3 + index) * 0.045);
      if (visual.accretion) {
        visual.accretion.rotation.z += 0.018;
      }
      if (visual.accretionOuter) {
        visual.accretionOuter.rotation.z -= 0.011;
      }
      if (visual.lensRing) {
        visual.lensRing.rotation.z += 0.006;
      }
    });
  }

  function applyTidalDisruptionVisuals() {
    state.bodies.forEach((body, index) => {
      const visual = bodyMeshes[index];
      if (!visual || isBlackHoleBody(body)) return;

      let strongest = 0;
      let direction = null;
      state.bodies.forEach((candidate) => {
        if (!isBlackHoleBody(candidate)) return;

        const offset = candidate.position.clone().sub(body.position);
        const distance = offset.length();
        const disruptionRadius = getBodyRadius(candidate.mass) * 7.5;
        const absorptionRadius = getBodyRadius(candidate.mass) + getBodyRadius(body.mass);
        if (distance <= absorptionRadius || distance >= disruptionRadius) return;

        const strength = 1 - ((distance - absorptionRadius) / (disruptionRadius - absorptionRadius));
        if (strength > strongest) {
          strongest = strength;
          direction = offset.normalize();
        }
      });

      if (!direction || strongest <= 0) {
        visual.mesh.scale.set(1, 1, 1);
        if (visual.tidalDisruptionBaseQuaternion) {
          visual.mesh.quaternion.copy(visual.tidalDisruptionBaseQuaternion);
          visual.tidalDisruptionBaseQuaternion = null;
        }
        return;
      }

      if (!visual.tidalDisruptionBaseQuaternion) {
        visual.tidalDisruptionBaseQuaternion = new THREE.Quaternion();
      }
      visual.tidalDisruptionBaseQuaternion.copy(visual.mesh.quaternion);
      visual.mesh.lookAt(body.position.clone().add(direction));
      visual.mesh.scale.set(1 + strongest * 1.25, 1 - strongest * 0.25, 1 - strongest * 0.25);
    });
  }

  function restoreTidalDisruptionVisuals() {
    bodyMeshes.forEach((visual) => {
      if (!visual.tidalDisruptionBaseQuaternion) return;
      visual.mesh.quaternion.copy(visual.tidalDisruptionBaseQuaternion);
      visual.tidalDisruptionBaseQuaternion = null;
      visual.mesh.scale.set(1, 1, 1);
    });
  }

  function syncTrails() {
    state.bodies.forEach((body, index) => {
      const line = trailLines[index];
      if (!line) return;
      line.visible = showTrails;
      if (!showTrails || body.trail.length < 2) return;
      line.geometry.dispose();
      line.geometry = new THREE.BufferGeometry().setFromPoints(body.trail);
    });
  }

  function syncGravityLines() {
    gravityLines.forEach(({ line, pair }) => {
      const [a, b] = pair;
      const hasPair = Boolean(state.bodies[a] && state.bodies[b]);
      line.visible = showLines && hasPair;
      if (!showLines || !hasPair) return;
      line.geometry.dispose();
      line.geometry = new THREE.BufferGeometry().setFromPoints([
        state.bodies[a].position,
        state.bodies[b].position
      ]);
    });
  }

  function disposeMaterial(material) {
    material.dispose();
  }

  function clearBodyVisuals() {
    bodyMeshes.forEach((visual) => {
      visual.mesh.geometry.dispose();
      disposeMaterial(visual.mesh.material);
      visual.halo.geometry.dispose();
      disposeMaterial(visual.halo.material);
      if (visual.accretion) {
        visual.accretion.geometry.dispose();
        disposeMaterial(visual.accretion.material);
      }
      if (visual.accretionOuter) {
        visual.accretionOuter.geometry.dispose();
        disposeMaterial(visual.accretionOuter.material);
      }
      if (visual.lensRing) {
        visual.lensRing.geometry.dispose();
        disposeMaterial(visual.lensRing.material);
      }
      scene.remove(visual.group);
    });
    trailLines.forEach((line) => {
      line.geometry.dispose();
      disposeMaterial(line.material);
      scene.remove(line);
    });
    bodyMeshes.length = 0;
    trailLines.length = 0;
  }

  function clearGravityLines() {
    gravityLines.forEach(({ line }) => {
      line.geometry.dispose();
      disposeMaterial(line.material);
      scene.remove(line);
    });
    gravityLines.length = 0;
  }

  function rebuildVisualObjects() {
    clearEndingVisuals();
    clearBodyVisuals();
    clearGravityLines();
    addBodies();
    addGravityLines();
  }

  function resetVisualObjects() {
    rebuildVisualObjects();
    clearEndingState(endingState);
    highlightedEscapes.clear();
  }

  function updateBodyScale(index) {
    const body = state.bodies[index];
    const visual = bodyMeshes[index];
    if (!visual) return;
    const radius = getBodyRadius(body.mass);
    visual.mesh.geometry.dispose();
    visual.mesh.geometry = new THREE.SphereGeometry(radius, 48, 32);
    visual.halo.geometry.dispose();
    visual.halo.geometry = new THREE.SphereGeometry(radius * 1.58, 48, 32);
    visual.light.intensity = body.presetKey === 'sun' ? 3.6 : 0.6 + body.mass * 0.32;
    if (visual.accretion) {
      visual.accretion.geometry.dispose();
      visual.accretion.geometry = new THREE.TorusGeometry(radius * 1.65, radius * 0.045, 18, 128);
    }
    if (visual.accretionOuter) {
      visual.accretionOuter.geometry.dispose();
      visual.accretionOuter.geometry = new THREE.TorusGeometry(radius * 2.35, radius * 0.075, 18, 128);
    }
    if (visual.lensRing) {
      visual.lensRing.geometry.dispose();
      visual.lensRing.geometry = new THREE.TorusGeometry(radius * 1.98, radius * 0.032, 16, 128);
    }
  }

  function resetMetricsBaseline() {
    energyBaseline = createEnergyBaseline(computeSystemMetrics(state));
  }

  function updateMetricsPanel(force = false) {
    const now = performance.now();
    if (!force && now - lastMetricsUpdateAt < 250) return;
    lastMetricsUpdateAt = now;

    const metrics = computeSystemMetrics(state);
    const drift = computeEnergyDrift(metrics, energyBaseline);
    if (metricKinetic) metricKinetic.value = formatMetricValue(metrics.kineticEnergy);
    if (metricPotential) metricPotential.value = formatMetricValue(metrics.potentialEnergy);
    if (metricTotal) metricTotal.value = formatMetricValue(metrics.totalEnergy);
    if (metricDrift) metricDrift.value = formatMetricValue(drift);
    if (metricAngular) metricAngular.value = formatMetricValue(metrics.angularMomentumMagnitude);
    if (metricBodies) metricBodies.value = String(metrics.bodyCount);
  }

  function getViewOptions() {
    return {
      minDistance: Math.max(10, controls.minDistance * 2.4),
      maxDistance: controls.maxDistance,
      fovDegrees: camera.fov,
      aspect: camera.aspect
    };
  }

  function applyBestViewFrame({ animate = true, durationMs = 720 } = {}) {
    const frame = computeBestViewFrame(state.bodies, getViewOptions());
    const targetPosition = new THREE.Vector3(frame.position.x, frame.position.y, frame.position.z);
    const targetTarget = new THREE.Vector3(frame.target.x, frame.target.y, frame.target.z);

    if (!animate) {
      camera.position.copy(targetPosition);
      controls.target.copy(targetTarget);
      controls.update();
      viewTransition = null;
      return frame;
    }

    viewTransition = {
      startedAt: performance.now(),
      durationMs,
      fromPosition: camera.position.clone(),
      fromTarget: controls.target.clone(),
      toPosition: targetPosition,
      toTarget: targetTarget
    };
    return frame;
  }

  function updateViewTransition(now) {
    if (!viewTransition) return false;
    const progress = Math.min(1, (now - viewTransition.startedAt) / viewTransition.durationMs);
    const eased = 1 - (1 - progress) ** 3;

    camera.position.lerpVectors(viewTransition.fromPosition, viewTransition.toPosition, eased);
    controls.target.lerpVectors(viewTransition.fromTarget, viewTransition.toTarget, eased);

    if (progress >= 1) {
      camera.position.copy(viewTransition.toPosition);
      controls.target.copy(viewTransition.toTarget);
      viewTransition = null;
    }
    return true;
  }

  function resizeRendererToWindow() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  }

  function isAppFullscreenActive() {
    return Boolean(getFullscreenElement() || fallbackFullscreen);
  }

  function setFallbackFullscreen(active) {
    fallbackFullscreen = active;
    document.documentElement.classList.toggle('app-fullscreen', active);
    resizeRendererToWindow();
  }

  function updateCameraMode() {
    if (viewTransition || cameraMode === CAMERA_MODES.free) return;

    if (cameraMode === CAMERA_MODES.cinematic) {
      const frame = computeBestViewFrame(state.bodies, getViewOptions());
      cinematicAngle += 0.0016;
      const distance = frame.distance * 1.08;
      const target = new THREE.Vector3(frame.target.x, frame.target.y, frame.target.z);
      camera.position.set(
        target.x + Math.cos(cinematicAngle) * distance,
        target.y + distance * 0.42,
        target.z + Math.sin(cinematicAngle) * distance
      );
      controls.target.lerp(target, 0.055);
      return;
    }

    if (cameraMode === CAMERA_MODES.body) {
      const resolved = resolveFollowedBodyName(state, followedBodyName);
      if (!resolved) {
        cameraMode = CAMERA_MODES.free;
        refreshHud();
        setLocalizedStatusMessage('app.status.running');
        return;
      }
      followedBodyName = resolved;
      const body = state.bodies.find((item) => item.name === followedBodyName);
      const frame = computeBodyViewFrame(body, state.bodies, { radius: getBodyRadius(body.mass) });
      camera.position.lerp(new THREE.Vector3(frame.position.x, frame.position.y, frame.position.z), 0.18);
      controls.target.lerp(new THREE.Vector3(frame.target.x, frame.target.y, frame.target.z), 0.18);
    }
  }

  function getDropPointFromEvent(event) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointerNdc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -(((event.clientY - rect.top) / rect.height) * 2 - 1);
    dropRaycaster.setFromCamera(pointerNdc, camera);
    const normal = camera.getWorldDirection(new THREE.Vector3()).normalize();
    dropPlane.setFromNormalAndCoplanarPoint(normal, controls.target);
    const point = new THREE.Vector3();
    return dropRaycaster.ray.intersectPlane(dropPlane, point) ? point : null;
  }

  function placePerturberAt(point) {
    const result = addPerturberBody(state, selectedPerturberKey, point);
    if (result.added) {
      addBodyVisual(result.body);
      clearGravityLines();
      addGravityLines();
      refreshHud();
      setLocalizedStatusMessage('placement.status.added', { body: result.body.name });
    } else if (result.reason === 'limit') {
      setLocalizedStatusMessage('placement.status.limitWithCount', { limit: ACTIVE_BODY_LIMIT });
    }
  }

  function bindPlacementControls() {
    renderer.domElement.addEventListener('pointerdown', (event) => {
      if (!placementMode || event.button !== 0) return;
      if (endingState.type !== 'ongoing') {
        setLocalizedStatusMessage('placement.status.blocked');
        return;
      }
      const point = getDropPointFromEvent(event);
      if (!point) return;
      placePerturberAt(point);
      event.preventDefault();
    });
  }

  function bindControls() {
    const massInputs = [
      document.querySelector('#mass-a'),
      document.querySelector('#mass-b'),
      document.querySelector('#mass-c')
    ];
    const massOutputs = [
      document.querySelector('#mass-a-value'),
      document.querySelector('#mass-b-value'),
      document.querySelector('#mass-c-value')
    ];
    const speedInput = document.querySelector('#speed');
    const speedOutput = document.querySelector('#speed-value');
    const trailInput = document.querySelector('#trail-length');
    const trailOutput = document.querySelector('#trail-length-value');
    const pauseButton = document.querySelector('#pause-toggle');
    const resetButton = document.querySelector('#reset');
    const randomButton = document.querySelector('#randomize');
    const bestViewButton = document.querySelector('#best-view');
    const fullscreenButton = document.querySelector('#fullscreen-toggle');
    const trailsInput = document.querySelector('#show-trails');
    const linesInput = document.querySelector('#show-lines');
    const status = document.querySelector('#status');
    const musicToggle = document.querySelector('#music-toggle');
    const volumeInput = document.querySelector('#volume');
    const volumeValue = document.querySelector('#volume-value');
    const musicStatus = document.querySelector('#music-status');
    const solutionPreset = document.querySelector('#solution-preset');
    const perturberSelect = document.querySelector('#perturber-select');
    const placementToggle = document.querySelector('#placement-toggle');
    const placementStatus = document.querySelector('#placement-status');
    const bodyCountValue = document.querySelector('#body-count-value');
    const cameraModeSelect = document.querySelector('#camera-mode');
    const followBodySelect = document.querySelector('#follow-body');
    const languageSelect = document.querySelector('#language-select');
    const languageLabel = document.querySelector('#language-label');
    metricKinetic = document.querySelector('#metric-kinetic');
    metricPotential = document.querySelector('#metric-potential');
    metricTotal = document.querySelector('#metric-total');
    metricDrift = document.querySelector('#metric-drift');
    metricAngular = document.querySelector('#metric-angular');
    metricBodies = document.querySelector('#metric-bodies');
    let musicStatusKey = null;

    function setLeadingTextWithOutput(container, text) {
      if (!container) return;
      const textNode = Array.from(container.childNodes).find((node) => node.nodeType === Node.TEXT_NODE);
      if (textNode) {
        textNode.textContent = `${text} `;
      } else {
        container.prepend(document.createTextNode(`${text} `));
      }
    }

    function setToggleLabelText(label, text) {
      if (!label) return;
      const textNode = Array.from(label.childNodes).find((node) => node.nodeType === Node.TEXT_NODE);
      if (textNode) {
        textNode.textContent = ` ${text}`;
      } else {
        label.appendChild(document.createTextNode(` ${text}`));
      }
    }

    function syncOptionLabels(select, labelForValue) {
      if (!select) return;
      Array.from(select.options).forEach((option) => {
        option.textContent = labelForValue(option.value);
      });
    }

    function syncLanguageOptions() {
      if (!languageSelect) return;
      languageSelect.innerHTML = '';
      SUPPORTED_LANGUAGES.forEach((language) => {
        const option = document.createElement('option');
        option.value = language.code;
        option.textContent = compactLanguageLabels[language.code] || getLanguageLabel(language.code);
        languageSelect.appendChild(option);
      });
      languageSelect.value = currentLanguage;
    }

    function syncMusicUi(nextStatusKey = undefined) {
      if (nextStatusKey !== undefined) {
        musicStatusKey = nextStatusKey;
      }
      if (musicToggle) {
        musicToggle.textContent = musicEnabled ? t('music.button.on') : t('music.button.off');
        musicToggle.setAttribute('aria-pressed', String(musicEnabled));
      }
      if (musicStatus) {
        if (musicStatusKey) {
          musicStatus.textContent = t(musicStatusKey);
        } else if (!audioController.isSupported) {
          musicStatus.textContent = t('music.status.unsupported');
        } else {
          musicStatus.textContent = musicEnabled ? t('music.status.playing') : t('music.status.idle');
        }
      }
    }

    function syncFullscreenUi() {
      if (!fullscreenButton) return;
      fullscreenButton.textContent = isAppFullscreenActive() ? t('fullscreen.exit') : t('fullscreen.enter');
      fullscreenButton.disabled = false;
    }

    function syncMassOutputs() {
      state.bodies.slice(0, 3).forEach((body, index) => {
        massInputs[index].value = String(body.mass);
        massOutputs[index].value = body.mass.toFixed(2);
        updateBodyScale(index);
      });
    }

    function syncPlacementUi() {
      if (bodyCountValue) {
        bodyCountValue.value = t('perturber.bodyCount', {
          count: state.bodies.length,
          limit: ACTIVE_BODY_LIMIT
        });
      }
      if (placementToggle) {
        placementToggle.setAttribute('aria-pressed', String(placementMode));
        placementToggle.disabled = state.bodies.length >= ACTIVE_BODY_LIMIT;
        placementToggle.textContent = placementMode ? t('placement.button.active') : t('placement.button.idle');
      }
      if (placementStatus) {
        if (state.bodies.length >= ACTIVE_BODY_LIMIT) {
          placementStatus.textContent = t('placement.status.limit');
        } else {
          const preset = translatePerturberLabel(selectedPerturberKey);
          placementStatus.textContent = placementMode
            ? t('placement.status.active', { preset })
            : t('placement.status.ready');
        }
      }
    }

    function syncCameraUi() {
      if (cameraModeSelect) cameraModeSelect.value = cameraMode;
      if (followBodySelect) {
        const previous = followBodySelect.value || followedBodyName;
        followBodySelect.innerHTML = '';
        state.bodies.forEach((body) => {
          const option = document.createElement('option');
          option.value = body.name;
          option.textContent = body.name;
          followBodySelect.appendChild(option);
        });
        followedBodyName = resolveFollowedBodyName(state, previous) || state.bodies[0]?.name || '';
        followBodySelect.value = followedBodyName;
        followBodySelect.disabled = cameraMode !== CAMERA_MODES.body || state.bodies.length === 0;
      }
    }

    refreshHud = () => {
      syncMassOutputs();
      syncPlacementUi();
      syncCameraUi();
    };

    function syncLocalizedHud() {
      document.documentElement.lang = currentLanguage === 'zh' ? 'zh-CN' : currentLanguage;
      document.title = t('app.documentTitle');
      const title = document.querySelector('.hud h1');
      if (title) title.textContent = t('app.title');
      const hud = document.querySelector('.hud');
      if (hud) hud.setAttribute('aria-label', t('aria.hud'));
      const settingsPanel = document.querySelector('.settings-panel');
      if (settingsPanel) settingsPanel.setAttribute('aria-label', t('aria.settingsPanel'));
      const cameraPanel = document.querySelector('.camera-panel');
      if (cameraPanel) cameraPanel.setAttribute('aria-label', t('aria.cameraPanel'));
      const metricsPanel = document.querySelector('#metrics-panel');
      if (metricsPanel) metricsPanel.setAttribute('aria-label', t('aria.metricsPanel'));
      const presetPanel = document.querySelector('.preset-panel');
      if (presetPanel) presetPanel.setAttribute('aria-label', t('aria.presetPanel'));
      const musicPanel = document.querySelector('.music-panel');
      if (musicPanel) musicPanel.setAttribute('aria-label', t('aria.musicPanel'));
      if (languageLabel) languageLabel.textContent = t('settings.language');
      if (languageSelect) languageSelect.setAttribute('aria-label', t('settings.language'));
      setLeadingTextWithOutput(massInputs[0]?.closest('label')?.querySelector('span'), t('controls.massA'));
      setLeadingTextWithOutput(massInputs[1]?.closest('label')?.querySelector('span'), t('controls.massB'));
      setLeadingTextWithOutput(massInputs[2]?.closest('label')?.querySelector('span'), t('controls.massC'));
      setLeadingTextWithOutput(speedInput?.closest('label')?.querySelector('span'), t('controls.speed'));
      setLeadingTextWithOutput(trailInput?.closest('label')?.querySelector('span'), t('controls.trailLength'));
      setLeadingTextWithOutput(volumeInput?.closest('label')?.querySelector('span'), t('music.volume'));
      setLeadingTextWithOutput(cameraModeSelect?.closest('label')?.querySelector('span'), translateCameraModeLabel());
      setLeadingTextWithOutput(followBodySelect?.closest('label')?.querySelector('span'), t('camera.follow'));
      setLeadingTextWithOutput(solutionPreset?.closest('label')?.querySelector('span'), t('preset.panel'));
      setLeadingTextWithOutput(perturberSelect?.closest('label')?.querySelector('span'), t('perturber.panel'));
      setToggleLabelText(trailsInput?.closest('label'), t('controls.showTrails'));
      setToggleLabelText(linesInput?.closest('label'), t('controls.showLines'));
      const metricKeys = [
        ['#metric-kinetic', 'metrics.kinetic'],
        ['#metric-potential', 'metrics.potential'],
        ['#metric-total', 'metrics.total'],
        ['#metric-drift', 'metrics.drift'],
        ['#metric-angular', 'metrics.angular'],
        ['#metric-bodies', 'metrics.bodies']
      ];
      metricKeys.forEach(([selector, key]) => {
        const label = document.querySelector(selector)?.parentElement?.querySelector('span');
        if (label) label.textContent = t(key);
      });
      syncOptionLabels(cameraModeSelect, (value) => t(cameraLabelKeys[value] || 'camera.free'));
      syncOptionLabels(solutionPreset, translatePresetLabel);
      syncOptionLabels(perturberSelect, translatePerturberLabel);
      if (pauseButton) pauseButton.textContent = paused ? t('actions.resume') : t('actions.pause');
      if (resetButton) resetButton.textContent = t('actions.reset');
      if (randomButton) randomButton.textContent = t('actions.random');
      if (bestViewButton) bestViewButton.textContent = t('actions.bestView');
      syncPlacementUi();
      syncCameraUi();
      syncFullscreenUi();
      syncMusicUi();
      syncEscapeLabel();
      updateStatus();
    }

    function applyNewState(nextState, statusResolver) {
      paused = false;
      state = nextState;
      resetMetricsBaseline();
      resetVisualObjects();
      refreshHud();
      updateMetricsPanel(true);
      applyBestViewFrame();
      if (pauseButton) pauseButton.textContent = t('actions.pause');
      setComputedStatusMessage(statusResolver);
    }

    massInputs.forEach((input, index) => {
      input.addEventListener('input', () => {
        setBodyMass(state, index, input.value);
        syncMassOutputs();
      });
    });

    speedInput.addEventListener('input', () => {
      speed = Number(speedInput.value);
      speedOutput.value = `${speed.toFixed(1)}x`;
    });

    trailInput.addEventListener('input', () => {
      trailLength = Number(trailInput.value);
      trailOutput.value = String(trailLength);
      trimTrails(state, trailLength);
    });

    pauseButton.addEventListener('click', () => {
      paused = !paused;
      pauseButton.textContent = paused ? t('actions.resume') : t('actions.pause');
      if (endingState.type !== 'ongoing') {
        setEndingStatusMessage(endingState);
      } else {
        setLocalizedStatusMessage(paused ? 'app.status.paused' : 'app.status.running');
      }
    });

    resetButton.addEventListener('click', () => {
      if (solutionPreset) solutionPreset.value = 'random';
      applyNewState(createDefaultState(), () => t('app.status.running'));
    });

    randomButton.addEventListener('click', () => {
      randomSeed += 1;
      if (solutionPreset) solutionPreset.value = 'random';
      applyNewState(createRandomState(randomSeed), () => t('app.status.running'));
    });

    bestViewButton.addEventListener('click', () => {
      applyBestViewFrame();
    });

    if (fullscreenButton) {
      fullscreenButton.addEventListener('click', async () => {
        const isExitingNativeFullscreen = Boolean(getFullscreenElement());
        try {
          if (isExitingNativeFullscreen) {
            await exitDocumentFullscreen();
            setLocalizedStatusMessage('fullscreen.status.exited');
            return;
          }
          if (fallbackFullscreen) {
            setFallbackFullscreen(false);
            setLocalizedStatusMessage('fullscreen.status.exited');
            return;
          }
          if (!isFullscreenSupported()) {
            setFallbackFullscreen(true);
            setLocalizedStatusMessage('fullscreen.status.entered');
            return;
          }
          await requestDocumentFullscreen();
          setLocalizedStatusMessage('fullscreen.status.entered');
        } catch (error) {
          if (isExitingNativeFullscreen) {
            setLocalizedStatusMessage('fullscreen.status.failed');
            console.error('[three-body-simulator] Failed to exit fullscreen.', error);
          } else {
            setFallbackFullscreen(true);
            setLocalizedStatusMessage('fullscreen.status.entered');
            console.warn('[three-body-simulator] Native fullscreen failed; using in-page fullscreen fallback.', error);
          }
        } finally {
          syncFullscreenUi();
        }
      });

      document.addEventListener('fullscreenchange', syncFullscreenUi);
      document.addEventListener('webkitfullscreenchange', syncFullscreenUi);
      document.addEventListener('fullscreenerror', () => {
        if (!fallbackFullscreen) setLocalizedStatusMessage('fullscreen.status.failed');
        syncFullscreenUi();
      });
      document.addEventListener('webkitfullscreenerror', () => {
        if (!fallbackFullscreen) setLocalizedStatusMessage('fullscreen.status.failed');
        syncFullscreenUi();
      });
    }

    trailsInput.addEventListener('change', () => {
      showTrails = trailsInput.checked;
      trailLines.forEach((line) => { line.visible = showTrails; });
    });

    linesInput.addEventListener('change', () => {
      showLines = linesInput.checked;
      gravityLines.forEach(({ line }) => { line.visible = showLines; });
    });

    if (solutionPreset) {
      solutionPreset.addEventListener('change', () => {
        const value = solutionPreset.value;
        if (value === 'random') {
          randomSeed += 1;
          applyNewState(createRandomState(randomSeed), () => {
            return t('status.presetLoaded', { preset: translatePresetLabel('random') });
          });
          return;
        }
        applyNewState(createPresetState(value), () => {
          return t('status.presetLoaded', { preset: translatePresetLabel(value) });
        });
      });
    }

    if (perturberSelect) {
      perturberSelect.addEventListener('change', () => {
        selectedPerturberKey = perturberSelect.value;
        syncPlacementUi();
      });
    }

    if (placementToggle) {
      placementToggle.addEventListener('click', () => {
        placementMode = !placementMode;
        syncPlacementUi();
      });
    }

    if (cameraModeSelect) {
      cameraModeSelect.addEventListener('change', () => {
        cameraMode = cameraModeSelect.value;
        syncCameraUi();
        if (cameraMode === CAMERA_MODES.body) {
          setComputedStatusMessage(() => `${t('camera.body')}: ${followedBodyName}`);
        } else {
          setLocalizedStatusMessage('app.status.running');
        }
      });
    }

    if (followBodySelect) {
      followBodySelect.addEventListener('change', () => {
        followedBodyName = followBodySelect.value;
        setComputedStatusMessage(() => `${t('camera.body')}: ${followedBodyName}`);
      });
    }

    if (volumeInput && volumeValue) {
      audioController.setVolume(volumeInput.value);
      volumeValue.value = `${Math.round(Number(volumeInput.value) * 100)}%`;
      volumeInput.addEventListener('input', () => {
        const volume = Number(volumeInput.value);
        volumeValue.value = `${Math.round(volume * 100)}%`;
        audioController.setVolume(volume);
      });
    }

    if (musicToggle) {
      if (!audioController.isSupported) {
        musicToggle.disabled = true;
        syncMusicUi('music.status.unsupported');
      } else {
        musicToggle.addEventListener('click', async () => {
          try {
            if (musicEnabled) {
              audioController.stop();
              musicEnabled = false;
              syncMusicUi(null);
              return;
            }

            await audioController.start();
            musicEnabled = true;
            syncMusicUi(null);
          } catch (error) {
            musicEnabled = false;
            syncMusicUi('music.status.failed');
            console.error('[three-body-simulator] Failed to start open-source background music.', error);
          }
        });
      }
    }

    if (languageSelect) {
      syncLanguageOptions();
      languageSelect.addEventListener('change', () => {
        currentLanguage = languageSelect.value;
        syncLocalizedHud();
      });
    }

    syncMassOutputs();
    syncPlacementUi();
    syncCameraUi();
    speedOutput.value = `${speed.toFixed(1)}x`;
    trailOutput.value = String(trailLength);
    syncMusicUi(null);
    syncFullscreenUi();
    syncLocalizedHud();
    updateMetricsPanel(true);
    if (status) {
      updateStatus();
    }
  }

  function animate(now) {
    requestAnimationFrame(animate);
    if (!paused && speed > 0) {
      const steps = Math.max(1, Math.ceil(speed));
      const dt = 0.009 * Math.max(0, speed) / steps;
      for (let i = 0; i < steps; i += 1) {
        stepSimulation(state, dt);
      }
      trimTrails(state, trailLength);
      const endingTypeBeforeReconcile = endingState.type;
      reconcileEndingState(state, endingState);
      if (endingTypeBeforeReconcile !== 'ongoing' && endingState.type === 'ongoing') {
        refreshHud();
        setLocalizedStatusMessage('app.status.running');
      }
      if (endingState.type === 'ongoing') {
        const absorptionEvents = resolveBlackHoleAbsorptions(state);
        if (absorptionEvents.length > 0) {
          clearEndingState(endingState);
          rebuildVisualObjects();
          refreshHud();
          resetMetricsBaseline();
          updateMetricsPanel(true);
          absorptionEvents.forEach(createAbsorptionEffect);
          const lastEvent = absorptionEvents[absorptionEvents.length - 1];
          const statusKey = lastEvent.kind === 'black-hole-merge'
            ? 'status.blackHoleMerged'
            : 'status.absorbed';
          setLocalizedStatusMessage(statusKey, {
            absorbed: lastEvent.absorbedName,
            mass: lastEvent.newMass.toFixed(2)
          });
        }
      }
      const removedPerturbers = pruneEscapedPerturbers(state, {
        escapeDistance: PERTURBER_ESCAPE_DISTANCE,
        escapeVelocityDot: 0.08
      });
      if (removedPerturbers.length > 0) {
        rebuildVisualObjects();
        refreshHud();
        setLocalizedStatusMessage('status.removedEscapedPerturbers', {
          bodies: removedPerturbers.join(', ')
        });
      }
      const previousType = endingState.type;
      detectEnding(state, endingState, { ignoredEscapes: highlightedEscapes });
      if (previousType === 'ongoing' && endingState.type !== 'ongoing') {
        triggerEndingEffects(endingState);
        if (endingState.type === 'escape') {
          highlightedEscapes.add(endingState.body);
          clearEndingState(endingState);
          refreshHud();
        }
      }
    }
    updateMetricsPanel();
    syncBodies();
    applyTidalDisruptionVisuals();
    syncTrails();
    syncGravityLines();
    updateEndingEffects();
    const transitionWroteCamera = updateViewTransition(now);
    if (!transitionWroteCamera) {
      updateCameraMode();
    }
    controls.update();
    try {
      renderer.render(scene, camera);
    } finally {
      restoreTidalDisruptionVisuals();
    }
  }

  window.addEventListener('resize', () => {
    resizeRendererToWindow();
  });
}
