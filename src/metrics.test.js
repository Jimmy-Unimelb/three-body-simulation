import { describe, expect, test } from 'vitest';
import { createDefaultState } from './physics.js';
import {
  computeEnergyDrift,
  computeSystemMetrics,
  createEnergyBaseline,
  formatMetricValue
} from './metrics.js';

describe('system metrics', () => {
  test('computes finite energy and angular momentum for the default state', () => {
    const metrics = computeSystemMetrics(createDefaultState());

    expect(Number.isFinite(metrics.kineticEnergy)).toBe(true);
    expect(Number.isFinite(metrics.potentialEnergy)).toBe(true);
    expect(Number.isFinite(metrics.totalEnergy)).toBe(true);
    expect(Number.isFinite(metrics.angularMomentumMagnitude)).toBe(true);
    expect(metrics.bodyCount).toBe(3);
  });

  test('computes relative energy drift from a baseline', () => {
    const metrics = computeSystemMetrics(createDefaultState());
    const baseline = createEnergyBaseline(metrics);
    const drift = computeEnergyDrift({
      ...metrics,
      totalEnergy: metrics.totalEnergy * 1.05
    }, baseline);

    expect(drift).toBeCloseTo(0.05, 6);
  });

  test('formats compact metric values', () => {
    expect(formatMetricValue(0)).toBe('0.000');
    expect(formatMetricValue(12.3456)).toBe('12.346');
    expect(formatMetricValue(123456)).toBe('1.23e+5');
  });
});
