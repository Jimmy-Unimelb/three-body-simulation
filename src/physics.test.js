import { describe, expect, test } from 'vitest';
import {
  ACTIVE_BODY_LIMIT,
  addPerturberBody,
  clampMass,
  createDefaultState,
  createPresetState,
  createRandomState,
  isBlackHoleBody,
  PERTURBER_PRESETS,
  pruneEscapedPerturbers,
  resolveBlackHoleAbsorptions,
  setBodyMass,
  stepSimulation,
  trimTrails
} from './physics.js';

describe('three-body physics', () => {
  test('creates a deterministic default state with three bodies', () => {
    const state = createDefaultState();
    expect(state.bodies).toHaveLength(3);
    expect(state.bodies.map((body) => body.name)).toEqual(['A', 'B', 'C']);
    expect(state.bodies.map((body) => body.mass)).toEqual([1.6, 1.1, 0.9]);
  });

  test('clamps masses to the UI range', () => {
    expect(clampMass(-10)).toBe(0.2);
    expect(clampMass(3.3)).toBe(3.3);
    expect(clampMass(20)).toBe(6);
  });

  test('updates a body mass without replacing positions', () => {
    const state = createDefaultState();
    const originalX = state.bodies[1].position.x;
    setBodyMass(state, 1, 4.25);
    expect(state.bodies[1].mass).toBe(4.25);
    expect(state.bodies[1].position.x).toBe(originalX);
  });

  test('advances positions and appends trails', () => {
    const state = createDefaultState();
    const before = state.bodies.map((body) => body.position.clone());
    stepSimulation(state, 0.015);
    state.bodies.forEach((body, index) => {
      expect(body.position.distanceTo(before[index])).toBeGreaterThan(0);
      expect(body.trail).toHaveLength(1);
    });
  });

  test('trims trails to the requested length', () => {
    const state = createDefaultState();
    for (let i = 0; i < 12; i += 1) {
      stepSimulation(state, 0.015);
    }
    trimTrails(state, 5);
    state.bodies.forEach((body) => expect(body.trail).toHaveLength(5));
  });

  test('creates reproducible random states from seed 76', () => {
    const first = createRandomState(76);
    const second = createRandomState(76);
    expect(first.bodies.map((body) => body.position.toArray())).toEqual(
      second.bodies.map((body) => body.position.toArray())
    );
    expect(first.bodies.map((body) => body.velocity.toArray())).toEqual(
      second.bodies.map((body) => body.velocity.toArray())
    );
  });

  test('mass changes persist across simulation steps', () => {
    const state = createDefaultState();
    setBodyMass(state, 0, 5.75);
    stepSimulation(state, 0.015);
    expect(state.bodies[0].mass).toBe(5.75);
  });

  test('creates named special three-body preset states', () => {
    const lagrange = createPresetState('lagrange');
    expect(lagrange.bodies).toHaveLength(3);
    expect(lagrange.bodies.map((body) => body.role)).toEqual(['primary', 'primary', 'primary']);
    expect(lagrange.bodies.map((body) => body.mass)).toEqual([1.4, 1.4, 1.4]);
    expect(lagrange.bodies[0].position.distanceTo(lagrange.bodies[1].position)).toBeCloseTo(
      lagrange.bodies[1].position.distanceTo(lagrange.bodies[2].position),
      6
    );

    const figureEight = createPresetState('figure-eight');
    expect(figureEight.bodies.map((body) => body.mass)).toEqual([1, 1, 1]);
    expect(figureEight.bodies[0].velocity.y).toBeCloseTo(figureEight.bodies[1].velocity.y, 6);
    expect(figureEight.bodies[2].velocity.y).toBeCloseTo(-2 * figureEight.bodies[0].velocity.y, 6);

    const euler = createPresetState('euler');
    expect(euler.bodies.map((body) => body.position.y)).toEqual([0, 0, 0]);
  });

  test('adds fixed preset perturbers until the active body limit', () => {
    const state = createDefaultState();
    const result = addPerturberBody(state, 'jupiter', [8, 0, 0], [0, 0.5, 0]);

    expect(result.added).toBe(true);
    expect(result.body.role).toBe('perturber');
    expect(result.body.presetKey).toBe('jupiter');
    expect(result.body.mass).toBe(PERTURBER_PRESETS.jupiter.mass);
    expect(state.bodies).toHaveLength(4);

    while (state.bodies.length < ACTIVE_BODY_LIMIT) {
      addPerturberBody(state, 'mercury', [state.bodies.length, 0, 0], [0, 0, 0]);
    }

    const rejected = addPerturberBody(state, 'mars', [20, 0, 0], [0, 0, 0]);
    expect(rejected).toEqual({ added: false, reason: 'limit' });
    expect(state.bodies).toHaveLength(ACTIVE_BODY_LIMIT);
  });

  test('uses a fixed default velocity when adding a perturber from one click', () => {
    const state = createDefaultState();
    const result = addPerturberBody(state, 'mars', [7, 1, -2]);

    expect(result.added).toBe(true);
    expect(result.body.position.toArray()).toEqual([7, 1, -2]);
    expect(result.body.velocity.toArray()).toEqual([0, 0, -0.18]);
  });

  test('removes only far outward-moving perturbers', () => {
    const state = createDefaultState();
    addPerturberBody(state, 'neptune', [120, 0, 0], [2, 0, 0]);
    addPerturberBody(state, 'mars', [9, 0, 0], [2, 0, 0]);

    const removed = pruneEscapedPerturbers(state, {
      escapeDistance: 60,
      escapeVelocityDot: 0.1
    });

    expect(removed).toEqual(['海王星 1']);
    expect(state.bodies.map((body) => body.name)).toEqual(['A', 'B', 'C', '火星 2']);
  });

  test('black hole absorbs a contacting body and conserves approximate momentum', () => {
    const state = createDefaultState();
    const blackHole = addPerturberBody(state, 'blackhole', [0, 0, 0], [0.2, 0, 0]).body;
    state.bodies[0].position.copy(blackHole.position);
    state.bodies[0].velocity.set(-0.4, 0, 0);
    state.bodies[0].mass = 2;

    const events = resolveBlackHoleAbsorptions(state);

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      blackHoleName: blackHole.name,
      absorbedName: 'A',
      absorbedMass: 2,
      newMass: 14
    });
    expect(state.bodies.map((body) => body.name)).not.toContain('A');
    const grownBlackHole = state.bodies.find((body) => body.name === blackHole.name);
    expect(grownBlackHole.mass).toBeCloseTo(14, 6);
    expect(grownBlackHole.velocity.x).toBeCloseTo(((12 * 0.2) + (2 * -0.4)) / 14, 6);
  });

  test('contacting black holes merge into one larger black hole', () => {
    const state = createDefaultState();
    const first = addPerturberBody(state, 'blackhole', [0, 0, 0], [0.3, 0, 0]).body;
    const second = addPerturberBody(state, 'blackhole', [0.4, 0, 0], [-0.1, 0, 0]).body;

    const events = resolveBlackHoleAbsorptions(state);

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      kind: 'black-hole-merge',
      blackHoleName: first.name,
      absorbedName: second.name,
      absorbedMass: 12,
      newMass: 24
    });
    expect(state.bodies.filter(isBlackHoleBody)).toHaveLength(1);
    const merged = state.bodies.find(isBlackHoleBody);
    expect(merged.name).toBe(first.name);
    expect(merged.mass).toBeCloseTo(24, 6);
    expect(merged.velocity.x).toBeCloseTo(((12 * 0.3) + (12 * -0.1)) / 24, 6);
    expect(merged.position.x).toBeCloseTo(((12 * 0) + (12 * 0.4)) / 24, 6);
  });

  test('black hole absorption leaves non-contacting bodies in the system', () => {
    const state = createDefaultState();
    addPerturberBody(state, 'blackhole', [60, 0, 0], [0, 0, 0]);

    const events = resolveBlackHoleAbsorptions(state);

    expect(events).toEqual([]);
    expect(state.bodies).toHaveLength(4);
  });
});
