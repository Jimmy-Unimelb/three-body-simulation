import * as THREE from 'three';
import { createSeededRandom } from './random.js';

export const MASS_MIN = 0.2;
export const MASS_MAX = 6;
export const GRAVITY = 2.15;
export const SOFTENING = 0.75;
export const ACTIVE_BODY_LIMIT = 12;
export const DEFAULT_PERTURBER_VELOCITY = [0, 0, -0.18];

export const DEFAULT_BODIES = [
  { name: 'A', mass: 1.6, color: 0xff6b6b, position: [-1.4, -4.4, 0], velocity: [-0.72, 0.28, 0.12] },
  { name: 'B', mass: 1.1, color: 0x5eead4, position: [4.8, -0.35, 0.4], velocity: [-0.22, -0.58, -0.1] },
  { name: 'C', mass: 0.9, color: 0xfacc15, position: [0.3, 4.8, -0.35], velocity: [0.64, -0.18, 0.2] }
];

const LAGRANGE_RADIUS = 4.6;
const LAGRANGE_SIDE = Math.sqrt(3) * LAGRANGE_RADIUS;
const LAGRANGE_SPEED = Math.sqrt((3 * GRAVITY * 1.4) / (LAGRANGE_SIDE ** 3)) * LAGRANGE_RADIUS;

export const THREE_BODY_PRESETS = Object.freeze({
  random: { label: '随机混沌' },
  lagrange: { label: '拉格朗日三角解' },
  'figure-eight': { label: '8 字周期轨道' },
  euler: { label: '欧拉共线解（不稳定演示）' }
});

export const PERTURBER_PRESETS = Object.freeze({
  mercury: { label: '水星', mass: 0.16, color: 0xb8afa4 },
  venus: { label: '金星', mass: 0.82, color: 0xe8c878 },
  mars: { label: '火星', mass: 0.32, color: 0xc26445 },
  jupiter: { label: '木星', mass: 4.8, color: 0xd7b080 },
  saturn: { label: '土星', mass: 3.2, color: 0xe0c68a },
  uranus: { label: '天王星', mass: 2.2, color: 0x8fd7dd },
  neptune: { label: '海王星', mass: 2.4, color: 0x5277d8 },
  sun: { label: '太阳', mass: 8.8, color: 0xffd166 },
  blackhole: { label: '黑洞', mass: 12, color: 0x151827 }
});

export function createBody(body) {
  return {
    name: body.name,
    mass: body.mass,
    color: body.color,
    role: body.role || 'primary',
    presetKey: body.presetKey || null,
    position: new THREE.Vector3(...body.position),
    velocity: new THREE.Vector3(...body.velocity),
    acceleration: new THREE.Vector3(),
    trail: []
  };
}

export function clampMass(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return MASS_MIN;
  return Math.min(MASS_MAX, Math.max(MASS_MIN, numeric));
}

export function getBodyRadius(mass) {
  return 0.42 + Math.cbrt(mass) * 0.42;
}

export function isBlackHoleBody(body) {
  return body?.presetKey === 'blackhole';
}

export function resolveBlackHoleAbsorptions(state, options = {}) {
  const absorptionMultiplier = Number.isFinite(options.absorptionMultiplier)
    ? options.absorptionMultiplier
    : 1;
  const events = [];
  const absorbedIndexes = new Set();

  for (let i = 0; i < state.bodies.length; i += 1) {
    for (let j = i + 1; j < state.bodies.length; j += 1) {
      if (absorbedIndexes.has(i) || absorbedIndexes.has(j)) continue;
      const first = state.bodies[i];
      const second = state.bodies[j];
      const firstIsBlackHole = isBlackHoleBody(first);
      const secondIsBlackHole = isBlackHoleBody(second);
      if (!firstIsBlackHole && !secondIsBlackHole) continue;

      const blackHole = firstIsBlackHole ? first : second;
      const absorbed = firstIsBlackHole ? second : first;
      const absorbedIndex = firstIsBlackHole ? j : i;
      const threshold = (getBodyRadius(blackHole.mass) + getBodyRadius(absorbed.mass)) * absorptionMultiplier;
      if (blackHole.position.distanceTo(absorbed.position) > threshold) continue;

      const oldBlackHoleMass = blackHole.mass;
      const newMass = oldBlackHoleMass + absorbed.mass;
      blackHole.velocity
        .multiplyScalar(oldBlackHoleMass)
        .addScaledVector(absorbed.velocity, absorbed.mass)
        .multiplyScalar(1 / newMass);
      blackHole.position
        .multiplyScalar(oldBlackHoleMass)
        .addScaledVector(absorbed.position, absorbed.mass)
        .multiplyScalar(1 / newMass);
      blackHole.mass = newMass;
      absorbedIndexes.add(absorbedIndex);
      events.push({
        kind: firstIsBlackHole && secondIsBlackHole ? 'black-hole-merge' : 'absorption',
        blackHoleName: blackHole.name,
        absorbedName: absorbed.name,
        absorbedMass: absorbed.mass,
        newMass,
        position: {
          x: absorbed.position.x,
          y: absorbed.position.y,
          z: absorbed.position.z
        }
      });
    }
  }

  if (absorbedIndexes.size > 0) {
    state.bodies = state.bodies.filter((_, index) => !absorbedIndexes.has(index));
  }

  return events;
}

export function createDefaultState() {
  return { bodies: DEFAULT_BODIES.map(createBody), elapsed: 0 };
}

export function createRandomState(seed = 76) {
  const random = createSeededRandom(seed);
  const bodies = DEFAULT_BODIES.map((body, index) => {
    const angle = (Math.PI * 2 * index) / 3 + random() * 0.9;
    const radius = 3.6 + random() * 3.2;
    const height = (random() - 0.5) * 1.8;
    const tangent = angle + Math.PI / 2;
    const speed = 0.38 + random() * 0.4;
    return createBody({
      ...body,
      mass: clampMass(0.7 + random() * 3.4),
      position: [Math.cos(angle) * radius, height, Math.sin(angle) * radius],
      velocity: [Math.cos(tangent) * speed, (random() - 0.5) * 0.22, Math.sin(tangent) * speed]
    });
  });
  return { bodies, elapsed: 0 };
}

export function createPresetState(presetKey) {
  if (presetKey === 'lagrange') {
    const bodies = DEFAULT_BODIES.map((body, index) => {
      const angle = (Math.PI * 2 * index) / 3;
      const tangent = angle + Math.PI / 2;
      return createBody({
        ...body,
        mass: 1.4,
        position: [Math.cos(angle) * LAGRANGE_RADIUS, 0, Math.sin(angle) * LAGRANGE_RADIUS],
        velocity: [Math.cos(tangent) * LAGRANGE_SPEED, 0, Math.sin(tangent) * LAGRANGE_SPEED]
      });
    });
    return { bodies, elapsed: 0, presetKey };
  }

  if (presetKey === 'figure-eight') {
    const positionScale = 4.1;
    const velocityScale = 0.86;
    const base = [
      {
        position: [-0.97000436 * positionScale, 0.24308753 * positionScale, 0],
        velocity: [0.466203685 * velocityScale, 0.43236573 * velocityScale, 0]
      },
      {
        position: [0.97000436 * positionScale, -0.24308753 * positionScale, 0],
        velocity: [0.466203685 * velocityScale, 0.43236573 * velocityScale, 0]
      },
      {
        position: [0, 0, 0],
        velocity: [-0.93240737 * velocityScale, -0.86473146 * velocityScale, 0]
      }
    ];
    const bodies = DEFAULT_BODIES.map((body, index) => createBody({
      ...body,
      mass: 1,
      position: base[index].position,
      velocity: base[index].velocity
    }));
    return { bodies, elapsed: 0, presetKey };
  }

  if (presetKey === 'euler') {
    const bodies = DEFAULT_BODIES.map((body, index) => {
      const x = (index - 1) * 4.4;
      return createBody({
        ...body,
        mass: 1.2,
        position: [x, 0, 0],
        velocity: [0, 0, (index - 1) * -0.42]
      });
    });
    return { bodies, elapsed: 0, presetKey };
  }

  return createRandomState(76);
}

function toVector3(value) {
  if (value instanceof THREE.Vector3) {
    return value.toArray();
  }
  return value;
}

export function addPerturberBody(state, presetKey, position, velocity) {
  if (state.bodies.length >= ACTIVE_BODY_LIMIT) {
    return { added: false, reason: 'limit' };
  }

  const preset = PERTURBER_PRESETS[presetKey];
  if (!preset) {
    return { added: false, reason: 'unknown-preset' };
  }

  const count = state.bodies.filter((body) => body.role === 'perturber').length + 1;
  const body = createBody({
    name: `${preset.label} ${count}`,
    role: 'perturber',
    presetKey,
    mass: preset.mass,
    color: preset.color,
    position: toVector3(position),
    velocity: toVector3(velocity ?? DEFAULT_PERTURBER_VELOCITY)
  });
  state.bodies.push(body);
  return { added: true, body };
}

export function pruneEscapedPerturbers(state, options = {}) {
  const escapeDistance = Number.isFinite(options.escapeDistance) ? options.escapeDistance : 80;
  const escapeVelocityDot = Number.isFinite(options.escapeVelocityDot) ? options.escapeVelocityDot : 0;
  const removed = [];
  const center = state.bodies
    .filter((body) => body.role !== 'perturber')
    .reduce((sum, body) => sum.add(body.position), new THREE.Vector3())
    .multiplyScalar(1 / Math.max(1, state.bodies.filter((body) => body.role !== 'perturber').length));

  state.bodies = state.bodies.filter((body) => {
    if (body.role !== 'perturber') return true;
    const offset = body.position.clone().sub(center);
    if (offset.length() <= escapeDistance) return true;
    if (body.velocity.dot(offset.normalize()) <= escapeVelocityDot) return true;
    removed.push(body.name);
    return false;
  });

  return removed;
}

export function setBodyMass(state, index, mass) {
  state.bodies[index].mass = clampMass(mass);
}

function computeAccelerations(state) {
  state.bodies.forEach((body) => body.acceleration.set(0, 0, 0));
  for (let i = 0; i < state.bodies.length; i += 1) {
    for (let j = i + 1; j < state.bodies.length; j += 1) {
      const a = state.bodies[i];
      const b = state.bodies[j];
      const delta = new THREE.Vector3().subVectors(b.position, a.position);
      const distanceSq = delta.lengthSq() + SOFTENING;
      const direction = delta.normalize();
      const force = GRAVITY / distanceSq;
      a.acceleration.addScaledVector(direction, force * b.mass);
      b.acceleration.addScaledVector(direction, -force * a.mass);
    }
  }
}

export function stepSimulation(state, dt) {
  computeAccelerations(state);
  state.bodies.forEach((body) => {
    body.velocity.addScaledVector(body.acceleration, dt);
    body.position.addScaledVector(body.velocity, dt);
    body.trail.push(body.position.clone());
  });
  state.elapsed += dt;
}

export function trimTrails(state, maxLength) {
  const safeLength = Math.max(0, Math.floor(Number(maxLength) || 0));
  state.bodies.forEach((body) => {
    if (body.trail.length > safeLength) {
      body.trail.splice(0, body.trail.length - safeLength);
    }
  });
}
