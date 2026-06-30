import * as THREE from 'three';
import { describe, expect, test } from 'vitest';
import { createDefaultState, addPerturberBody } from './physics.js';
import {
  CAMERA_MODES,
  computeBodyViewFrame,
  getCameraModeLabel,
  resolveFollowedBodyName
} from './cameraModes.js';

describe('camera mode helpers', () => {
  test('labels supported camera modes', () => {
    expect(getCameraModeLabel(CAMERA_MODES.free)).toBe('自由视角');
    expect(getCameraModeLabel(CAMERA_MODES.cinematic)).toBe('电影镜头');
    expect(getCameraModeLabel(CAMERA_MODES.body)).toBe('天体视角');
  });

  test('falls back when followed body no longer exists', () => {
    const state = createDefaultState();
    expect(resolveFollowedBodyName(state, 'B')).toBe('B');
    state.bodies = state.bodies.filter((body) => body.name !== 'B');
    expect(resolveFollowedBodyName(state, 'B')).toBe(null);
  });

  test('computes first-person frame along body velocity', () => {
    const state = createDefaultState();
    const body = state.bodies[0];
    body.position.set(1, 2, 3);
    body.velocity.set(2, 0, 0);

    const frame = computeBodyViewFrame(body, state.bodies, { radius: 1 });

    expect(frame.position.x).toBeGreaterThan(body.position.x);
    expect(frame.target.x).toBeGreaterThan(frame.position.x);
  });

  test('places black hole view outside the horizon radius', () => {
    const state = createDefaultState();
    const blackHole = addPerturberBody(state, 'blackhole', [0, 0, 0], [0, 0, 0]).body;
    const frame = computeBodyViewFrame(blackHole, state.bodies, { radius: 2 });
    const distance = new THREE.Vector3(frame.position.x, frame.position.y, frame.position.z)
      .distanceTo(blackHole.position);

    expect(distance).toBeGreaterThan(2);
  });
});
