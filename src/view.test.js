import { describe, expect, test } from 'vitest';
import { computeBestViewFrame } from './view.js';

function createBody(position, mass = 1) {
  return {
    mass,
    position: { x: position[0], y: position[1], z: position[2] }
  };
}

describe('computeBestViewFrame', () => {
  test('centers a compact system and uses a stable diagonal view direction', () => {
    const frame = computeBestViewFrame([
      createBody([-2, 0, 0], 1.4),
      createBody([2, 0, 0], 1.4),
      createBody([0, 3, 0], 1.2)
    ], {
      minDistance: 4,
      maxDistance: 80
    });

    expect(frame.target).toEqual({ x: 0, y: 1, z: 0 });
    expect(frame.distance).toBeGreaterThan(4);
    expect(frame.position.x).toBeGreaterThan(frame.target.x);
    expect(frame.position.y).toBeGreaterThan(frame.target.y);
    expect(frame.position.z).toBeGreaterThan(frame.target.z);

    const offset = {
      x: frame.position.x - frame.target.x,
      y: frame.position.y - frame.target.y,
      z: frame.position.z - frame.target.z
    };
    const offsetLength = Math.hypot(offset.x, offset.y, offset.z);

    expect(offsetLength).toBeCloseTo(frame.distance, 6);
    expect(offset.x / offsetLength).toBeCloseTo(0.58 / Math.hypot(0.58, 0.42, 0.7), 6);
    expect(offset.y / offsetLength).toBeCloseTo(0.42 / Math.hypot(0.58, 0.42, 0.7), 6);
    expect(offset.z / offsetLength).toBeCloseTo(0.7 / Math.hypot(0.58, 0.42, 0.7), 6);
  });

  test('moves farther back for a wider system', () => {
    const compact = computeBestViewFrame([
      createBody([-2, 0, 0], 1),
      createBody([2, 0, 0], 1),
      createBody([0, 1, 0], 1)
    ]);
    const wide = computeBestViewFrame([
      createBody([-12, 0, 0], 1),
      createBody([12, 0, 0], 1),
      createBody([0, 7, 0], 1)
    ]);

    expect(wide.distance).toBeGreaterThan(compact.distance);
    expect(wide.target).toEqual({ x: 0, y: 7 / 3, z: 0 });
  });

  test('uses horizontal field of view when framing on narrow screens', () => {
    const bodies = [
      createBody([-12, 0, 0], 1),
      createBody([12, 0, 0], 1),
      createBody([0, 7, 0], 1)
    ];
    const square = computeBestViewFrame(bodies, {
      aspect: 1,
      minDistance: 4,
      maxDistance: 120
    });
    const portrait = computeBestViewFrame(bodies, {
      aspect: 390 / 844,
      minDistance: 4,
      maxDistance: 120
    });

    expect(portrait.distance).toBeGreaterThan(square.distance);
    expect(portrait.distance).toBeCloseTo(square.distance / (390 / 844), 6);
  });

  test('clamps the computed distance to configured min and max bounds', () => {
    const near = computeBestViewFrame([
      createBody([0, 0, 0], 1),
      createBody([0.2, 0, 0], 1),
      createBody([0, 0.2, 0], 1)
    ], {
      minDistance: 10,
      maxDistance: 80
    });
    const far = computeBestViewFrame([
      createBody([-200, 0, 0], 1),
      createBody([200, 0, 0], 1),
      createBody([0, 150, 0], 1)
    ], {
      minDistance: 10,
      maxDistance: 80
    });

    expect(near.distance).toBe(10);
    expect(far.distance).toBe(80);
  });
});
