import * as THREE from 'three';

export const CAMERA_MODES = Object.freeze({
  free: 'free',
  cinematic: 'cinematic',
  body: 'body'
});

export function getCameraModeLabel(mode) {
  if (mode === CAMERA_MODES.cinematic) return '电影镜头';
  if (mode === CAMERA_MODES.body) return '天体视角';
  return '自由视角';
}

export function resolveFollowedBodyName(state, followedBodyName) {
  return state.bodies.some((body) => body.name === followedBodyName) ? followedBodyName : null;
}

export function computeBodyViewFrame(body, bodies, options = {}) {
  const radius = Number.isFinite(options.radius) ? options.radius : 1;
  const systemCenter = bodies
    .reduce((sum, item) => sum.add(item.position), new THREE.Vector3())
    .multiplyScalar(1 / Math.max(1, bodies.length));
  const velocityDirection = body.velocity.lengthSq() > 1e-6
    ? body.velocity.clone().normalize()
    : systemCenter.clone().sub(body.position).normalize();
  if (velocityDirection.lengthSq() < 1e-6) {
    velocityDirection.set(0, 0, 1);
  }
  const side = new THREE.Vector3(0, 1, 0).cross(velocityDirection).normalize();
  if (side.lengthSq() < 1e-6) {
    side.set(1, 0, 0);
  }
  const cameraDistance = radius * (body.presetKey === 'blackhole' ? 2.8 : 1.8);
  const lookDistance = Math.max(6, radius * 6);
  const position = body.position.clone()
    .addScaledVector(velocityDirection, cameraDistance)
    .addScaledVector(side, radius * 0.35);
  const target = position.clone().addScaledVector(velocityDirection, lookDistance);

  return {
    position: { x: position.x, y: position.y, z: position.z },
    target: { x: target.x, y: target.y, z: target.z }
  };
}
