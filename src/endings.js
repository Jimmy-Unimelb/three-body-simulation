import { getBodyRadius, isBlackHoleBody } from './physics.js';

const DEFAULT_COLLISION_MULTIPLIER = 1;
const DEFAULT_ESCAPE_DISTANCE = 24;
const DEFAULT_ESCAPE_VELOCITY_DOT = 0;

export function createEndingState() {
  return { type: 'ongoing' };
}

export function clearEndingState(endingState) {
  Object.keys(endingState).forEach((key) => {
    delete endingState[key];
  });
  endingState.type = 'ongoing';
  return endingState;
}

export function reconcileEndingState(state, endingState) {
  if (endingState.type !== 'escape') {
    return endingState;
  }

  const escapedBody = state.bodies.find((body) => body.name === endingState.body);
  if (escapedBody?.role === 'perturber') {
    return clearEndingState(endingState);
  }

  return endingState;
}

export function detectEnding(state, endingState, options = {}) {
  if (endingState.type !== 'ongoing') {
    return endingState;
  }

  const collision = detectCollision(state, options);
  if (collision) {
    Object.assign(endingState, collision);
    return endingState;
  }

  const escape = detectEscape(state, options);
  if (escape) {
    Object.assign(endingState, escape);
    return endingState;
  }

  return endingState;
}

function detectCollision(state, options) {
  const collisionMultiplier = Number.isFinite(options.collisionMultiplier)
    ? options.collisionMultiplier
    : DEFAULT_COLLISION_MULTIPLIER;

  for (let i = 0; i < state.bodies.length; i += 1) {
    for (let j = i + 1; j < state.bodies.length; j += 1) {
      const first = state.bodies[i];
      const second = state.bodies[j];
      if (isBlackHoleBody(first) || isBlackHoleBody(second)) {
        continue;
      }
      const threshold = (getBodyRadius(first.mass) + getBodyRadius(second.mass)) * collisionMultiplier;
      const distance = first.position.distanceTo(second.position);

      if (distance <= threshold) {
        return {
          type: 'collision',
          bodies: [first.name, second.name],
          position: {
            x: (first.position.x + second.position.x) / 2,
            y: (first.position.y + second.position.y) / 2,
            z: (first.position.z + second.position.z) / 2
          },
          triggeredAt: state.elapsed
        };
      }
    }
  }

  return null;
}

function detectEscape(state, options) {
  const escapeDistance = Number.isFinite(options.escapeDistance)
    ? options.escapeDistance
    : DEFAULT_ESCAPE_DISTANCE;
  const escapeVelocityDot = Number.isFinite(options.escapeVelocityDot)
    ? options.escapeVelocityDot
    : DEFAULT_ESCAPE_VELOCITY_DOT;
  const center = getSystemCenter(state);

  for (const body of state.bodies) {
    if (body.role === 'perturber') continue;
    const offset = body.position.clone().sub(center);
    if (offset.length() <= escapeDistance) continue;

    const outwardVelocity = body.velocity.dot(offset.normalize());
    if (outwardVelocity > escapeVelocityDot) {
      return {
        type: 'escape',
        body: body.name,
        triggeredAt: state.elapsed
      };
    }
  }

  return null;
}

function getSystemCenter(state) {
  const totalMass = state.bodies.reduce((sum, body) => sum + body.mass, 0);
  if (totalMass <= 0) {
    return state.bodies
      .reduce((center, body) => center.add(body.position), state.bodies[0].position.clone().set(0, 0, 0))
      .multiplyScalar(1 / Math.max(1, state.bodies.length));
  }

  return state.bodies.reduce((center, body) => {
    return center.addScaledVector(body.position, body.mass / totalMass);
  }, state.bodies[0].position.clone().set(0, 0, 0));
}
