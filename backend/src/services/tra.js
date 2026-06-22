// Task Risk Assessment — 5x5 matrix scoring and approval routing.
//
// Probability (1..5): Rare, Unlikely, Possible, Likely, Almost Certain
// Severity    (1..5): Negligible, Minor, Moderate, Major, Catastrophic
//
// Routing is driven by the HIGHEST RESIDUAL VULNERABILITY (score after controls):
//   Low      -> Supervisor
//   Moderate -> Operations Head
//   High     -> Facility Head
//   Critical -> Regional O&M Head

export const PROBABILITY_LABELS = ['Rare', 'Unlikely', 'Possible', 'Likely', 'Almost Certain'];
export const SEVERITY_LABELS = ['Negligible', 'Minor', 'Moderate', 'Major', 'Catastrophic'];

/** Map a 1..25 score onto a risk band. Thresholds follow a standard 5x5 banding. */
export function scoreToLevel(score) {
  if (score <= 4) return 'low';
  if (score <= 9) return 'moderate';
  if (score <= 16) return 'high';
  return 'critical';
}

const APPROVER_ROLE = {
  low: 'supervisor',
  moderate: 'operations_head',
  high: 'facility_head',
  critical: 'regional_om_head',
};

export function approverRoleForLevel(level) {
  return APPROVER_ROLE[level];
}

/**
 * Evaluate a TRA submission.
 * @returns { residualScore, riskLevel, requiredRole, urgent }
 */
export function evaluateTra({ residualProbability, residualSeverity }) {
  const p = Number(residualProbability);
  const s = Number(residualSeverity);
  if (!(p >= 1 && p <= 5) || !(s >= 1 && s <= 5)) {
    throw Object.assign(new Error('Probability and severity must be 1..5'), { status: 400 });
  }
  const residualScore = p * s;
  const riskLevel = scoreToLevel(residualScore);
  return {
    residualScore,
    riskLevel,
    requiredRole: approverRoleForLevel(riskLevel),
    // High & Critical trigger instant Facility-Head alerting
    urgent: riskLevel === 'high' || riskLevel === 'critical',
  };
}
