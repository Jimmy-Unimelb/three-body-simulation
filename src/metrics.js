import * as THREE from 'three';
import { GRAVITY, SOFTENING } from './physics.js';

export function computeSystemMetrics(state) {
  let kineticEnergy = 0;
  let potentialEnergy = 0;
  const angularMomentum = new THREE.Vector3();

  state.bodies.forEach((body) => {
    kineticEnergy += 0.5 * body.mass * body.velocity.lengthSq();
    angularMomentum.add(body.position.clone().cross(body.velocity).multiplyScalar(body.mass));
  });

  for (let i = 0; i < state.bodies.length; i += 1) {
    for (let j = i + 1; j < state.bodies.length; j += 1) {
      const first = state.bodies[i];
      const second = state.bodies[j];
      const distance = Math.sqrt(first.position.distanceToSquared(second.position) + SOFTENING);
      potentialEnergy -= (GRAVITY * first.mass * second.mass) / distance;
    }
  }

  return {
    kineticEnergy,
    potentialEnergy,
    totalEnergy: kineticEnergy + potentialEnergy,
    angularMomentumMagnitude: angularMomentum.length(),
    bodyCount: state.bodies.length
  };
}

export function createEnergyBaseline(metrics) {
  return { totalEnergy: metrics.totalEnergy };
}

export function computeEnergyDrift(metrics, baseline) {
  if (!baseline || Math.abs(baseline.totalEnergy) < 1e-9) return 0;
  return Math.abs(metrics.totalEnergy - baseline.totalEnergy) / Math.abs(baseline.totalEnergy);
}

export function formatMetricValue(value) {
  if (!Number.isFinite(value)) return 'n/a';
  if (value === 0) return '0.000';
  if (Math.abs(value) >= 10000 || Math.abs(value) < 0.001) return value.toExponential(2);
  return value.toFixed(3);
}
