import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateTra, scoreToLevel, approverRoleForLevel } from '../src/services/tra.js';

test('scoreToLevel bands 1..25 correctly', () => {
  assert.equal(scoreToLevel(1), 'low');       // 1x1
  assert.equal(scoreToLevel(4), 'low');       // 2x2
  assert.equal(scoreToLevel(6), 'moderate');  // 2x3
  assert.equal(scoreToLevel(12), 'high');     // 3x4
  assert.equal(scoreToLevel(25), 'critical'); // 5x5
});

test('routes by highest residual vulnerability', () => {
  assert.equal(approverRoleForLevel('low'), 'supervisor');
  assert.equal(approverRoleForLevel('moderate'), 'operations_head');
  assert.equal(approverRoleForLevel('high'), 'facility_head');
  assert.equal(approverRoleForLevel('critical'), 'regional_om_head');
});

test('evaluateTra computes score, level, route and urgency', () => {
  const r = evaluateTra({ residualProbability: 5, residualSeverity: 4 }); // 20 -> critical
  assert.equal(r.residualScore, 20);
  assert.equal(r.riskLevel, 'critical');
  assert.equal(r.requiredRole, 'regional_om_head');
  assert.equal(r.urgent, true);

  const low = evaluateTra({ residualProbability: 1, residualSeverity: 2 }); // 2 -> low
  assert.equal(low.urgent, false);
  assert.equal(low.requiredRole, 'supervisor');
});

test('evaluateTra rejects out-of-range input', () => {
  assert.throws(() => evaluateTra({ residualProbability: 0, residualSeverity: 3 }));
  assert.throws(() => evaluateTra({ residualProbability: 3, residualSeverity: 6 }));
});
