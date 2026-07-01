import * as THREE from 'three';
import { describe, expect, test } from 'vitest';
import * as physics from './physics.js';

async function loadEndingsModule() {
  const result = await import('./endings.js')
    .then((module) => ({ module }))
    .catch((error) => ({ error }));

  expect(result.error).toBeUndefined();
  return result.module;
}

function createState(bodies, elapsed = 12.5) {
  return { bodies, elapsed };
}

function createBody({
  name,
  mass = 1,
  position = [0, 0, 0],
  velocity = [0, 0, 0]
}) {
  return {
    name,
    mass,
    color: 0xffffff,
    position: new THREE.Vector3(...position),
    velocity: new THREE.Vector3(...velocity),
    acceleration: new THREE.Vector3(),
    trail: []
  };
}

describe('ending detection', () => {
  test('exports the shared body radius helper from physics', () => {
    expect(typeof physics.getBodyRadius).toBe('function');
    expect(physics.getBodyRadius(1)).toBeCloseTo(0.84);
    expect(physics.getBodyRadius(8)).toBeCloseTo(1.26);
  });

  test('returns ongoing for the default body configuration', async () => {
    const endings = await loadEndingsModule();
    const endingState = endings.createEndingState();
    const result = endings.detectEnding(physics.createDefaultState(), endingState, {});

    expect(result).toEqual({ type: 'ongoing' });
  });

  test('detects a collision and records the midpoint and trigger time', async () => {
    const endings = await loadEndingsModule();
    const radius = physics.getBodyRadius(1);
    const state = createState([
      createBody({ name: 'A', position: [0, 0, 0] }),
      createBody({ name: 'B', position: [radius, 0, 0] }),
      createBody({ name: 'C', position: [6, 0, 0] })
    ], 4.2);

    const result = endings.detectEnding(state, endings.createEndingState(), {});

    expect(result.type).toBe('collision');
    expect(result.bodies).toEqual(['A', 'B']);
    expect(result.position).toEqual({ x: radius / 2, y: 0, z: 0 });
    expect(result.triggeredAt).toBe(4.2);
  });

  test('does not report black hole contact as ordinary collision', async () => {
    const endings = await loadEndingsModule();
    const radius = physics.getBodyRadius(12);
    const state = createState([
      createBody({ name: 'A', position: [0, 0, 0] }),
      {
        ...createBody({ name: '黑洞 1', mass: 12, position: [radius * 0.2, 0, 0] }),
        role: 'perturber',
        presetKey: 'blackhole'
      },
      createBody({ name: 'C', position: [12, 0, 0] })
    ], 5);

    const result = endings.detectEnding(state, endings.createEndingState(), {});

    expect(result).toEqual({ type: 'ongoing' });
  });

  test('detects escape when a far body moves outward from the system center', async () => {
    const endings = await loadEndingsModule();
    const state = createState([
      createBody({ name: 'A', position: [-5, 0, 0] }),
      createBody({ name: 'B', position: [5, 0, 0] }),
      createBody({ name: 'C', position: [50, 0, 0], velocity: [1.5, 0, 0] })
    ], 9.75);

    const result = endings.detectEnding(state, endings.createEndingState(), {
      escapeDistance: 20,
      escapeVelocityDot: 0.1
    });

    expect(result).toEqual({
      type: 'escape',
      body: 'C',
      triggeredAt: 9.75
    });
  });

  test('does not re-detect ignored escape bodies', async () => {
    const endings = await loadEndingsModule();
    const state = createState([
      createBody({ name: 'A', position: [-5, 0, 0] }),
      createBody({ name: 'B', position: [5, 0, 0] }),
      createBody({ name: 'C', position: [50, 0, 0], velocity: [1.5, 0, 0] })
    ], 9.75);

    const result = endings.detectEnding(state, endings.createEndingState(), {
      escapeDistance: 20,
      escapeVelocityDot: 0.1,
      ignoredEscapes: new Set(['C'])
    });

    expect(result).toEqual({ type: 'ongoing' });
  });

  test('ignores escaping perturbers as terminal endings', async () => {
    const endings = await loadEndingsModule();
    const state = createState([
      createBody({ name: 'A', mass: 50, position: [-5, 0, 0] }),
      createBody({ name: 'B', mass: 50, position: [5, 0, 0] }),
      {
        ...createBody({ name: '黑洞 3', mass: 24, position: [50, 0, 0], velocity: [1.5, 0, 0] }),
        role: 'perturber',
        presetKey: 'blackhole'
      }
    ], 9.75);

    const result = endings.detectEnding(state, endings.createEndingState(), {
      escapeDistance: 20,
      escapeVelocityDot: 0.1
    });

    expect(result).toEqual({ type: 'ongoing' });
  });

  test('does not detect escape when the far body moves inward', async () => {
    const endings = await loadEndingsModule();
    const state = createState([
      createBody({ name: 'A', position: [-5, 0, 0] }),
      createBody({ name: 'B', position: [5, 0, 0] }),
      createBody({ name: 'C', position: [50, 0, 0], velocity: [-1.5, 0, 0] })
    ]);

    const result = endings.detectEnding(state, endings.createEndingState(), {
      escapeDistance: 20,
      escapeVelocityDot: 0.1
    });

    expect(result).toEqual({ type: 'ongoing' });
  });

  test('clears ending state back to ongoing', async () => {
    const endings = await loadEndingsModule();
    const collisionState = endings.detectEnding(createState([
      createBody({ name: 'A', position: [0, 0, 0] }),
      createBody({ name: 'B', position: [0.5, 0, 0] }),
      createBody({ name: 'C', position: [5, 0, 0] })
    ]), endings.createEndingState(), {});

    const cleared = endings.clearEndingState(collisionState);

    expect(cleared).toBe(collisionState);
    expect(cleared).toEqual({ type: 'ongoing' });
  });

  test('releases a stale escape ending back to ongoing', async () => {
    const endings = await loadEndingsModule();
    const staleEnding = {
      type: 'escape',
      body: '黑洞 3',
      triggeredAt: 9.75
    };
    const state = createState([
      createBody({ name: 'A', position: [-5, 0, 0] }),
      createBody({ name: 'B', position: [5, 0, 0] }),
      {
        ...createBody({ name: '黑洞 3', mass: 24, position: [50, 0, 0], velocity: [1.5, 0, 0] }),
        role: 'perturber',
        presetKey: 'blackhole'
      }
    ]);

    const result = endings.reconcileEndingState(state, staleEnding);

    expect(result).toBe(staleEnding);
    expect(result).toEqual({ type: 'ongoing' });
  });

  test('releases a primary body escape ending back to ongoing', async () => {
    const endings = await loadEndingsModule();
    const escapeEnding = {
      type: 'escape',
      body: 'C',
      triggeredAt: 9.75
    };
    const state = createState([
      createBody({ name: 'A', position: [-5, 0, 0] }),
      createBody({ name: 'B', position: [5, 0, 0] }),
      createBody({ name: 'C', position: [50, 0, 0], velocity: [1.5, 0, 0] })
    ]);

    const result = endings.reconcileEndingState(state, escapeEnding);

    expect(result).toBe(escapeEnding);
    expect(result).toEqual({ type: 'ongoing' });
  });

  test('preserves an existing ending until reset', async () => {
    const endings = await loadEndingsModule();
    const existing = {
      type: 'escape',
      body: 'C',
      triggeredAt: 3.5
    };

    const result = endings.detectEnding(createState([
      createBody({ name: 'A', position: [0, 0, 0] }),
      createBody({ name: 'B', position: [0.5, 0, 0] }),
      createBody({ name: 'C', position: [6, 0, 0] })
    ], 8), existing, {});

    expect(result).toBe(existing);
    expect(result).toEqual({
      type: 'escape',
      body: 'C',
      triggeredAt: 3.5
    });
  });
});
