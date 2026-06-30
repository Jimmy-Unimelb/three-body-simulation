import { getBodyRadius } from './physics.js';

const DEFAULT_DIRECTION = Object.freeze({ x: 0.58, y: 0.42, z: 0.7 });
const DEFAULT_OPTIONS = Object.freeze({
  direction: DEFAULT_DIRECTION,
  fitPadding: 1.18,
  fovDegrees: 58,
  aspect: 1,
  minDistance: 10,
  maxDistance: 160
});

function normalize(vector) {
  const length = Math.hypot(vector.x, vector.y, vector.z) || 1;
  return {
    x: vector.x / length,
    y: vector.y / length,
    z: vector.z / length
  };
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function computeBestViewFrame(bodies, options = {}) {
  const viewOptions = { ...DEFAULT_OPTIONS, ...options };
  if (!Array.isArray(bodies) || bodies.length === 0) {
    throw new Error('computeBestViewFrame requires at least one body.');
  }

  const target = bodies.reduce((center, body) => ({
    x: center.x + body.position.x,
    y: center.y + body.position.y,
    z: center.z + body.position.z
  }), { x: 0, y: 0, z: 0 });

  target.x /= bodies.length;
  target.y /= bodies.length;
  target.z /= bodies.length;

  const framingRadius = bodies.reduce((radius, body) => {
    const dx = body.position.x - target.x;
    const dy = body.position.y - target.y;
    const dz = body.position.z - target.z;
    const bodyExtent = Math.hypot(dx, dy, dz) + getBodyRadius(body.mass);
    return Math.max(radius, bodyExtent);
  }, 0);

  const halfVerticalFovRadians = (viewOptions.fovDegrees * Math.PI) / 360;
  const safeAspect = Math.max(0.01, viewOptions.aspect || 1);
  const halfHorizontalFovRadians = Math.atan(Math.tan(halfVerticalFovRadians) * safeAspect);
  const verticalFitDistance = framingRadius / Math.tan(halfVerticalFovRadians);
  const horizontalFitDistance = framingRadius / Math.tan(halfHorizontalFovRadians);
  const unclampedDistance = Math.max(verticalFitDistance, horizontalFitDistance) * viewOptions.fitPadding;
  const distance = clamp(unclampedDistance, viewOptions.minDistance, viewOptions.maxDistance);
  const direction = normalize(viewOptions.direction);

  return {
    target,
    distance,
    position: {
      x: target.x + direction.x * distance,
      y: target.y + direction.y * distance,
      z: target.z + direction.z * distance
    }
  };
}
