import { Router } from 'express';
import { query } from '../db.js';
import { authenticate } from '../middleware/auth.js';
import { evaluateTra } from '../services/tra.js';
import { alerts } from '../services/notifications.js';

const router = Router();
router.use(authenticate);

// POST /api/tra  — submit a Task Risk Assessment; auto-scores + auto-routes.
router.post('/', async (req, res, next) => {
  try {
    const b = req.body;
    const { residualScore, riskLevel, requiredRole, urgent } = evaluateTra({
      residualProbability: b.residual_probability,
      residualSeverity: b.residual_severity,
    });

    const { rows } = await query(
      `INSERT INTO task_risk_assessments
        (permit_id, hazard, control_measures, probability, severity,
         residual_probability, residual_severity, risk_level, required_role, submitted_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [b.permit_id, b.hazard, b.control_measures ?? null,
       b.probability, b.severity, b.residual_probability, b.residual_severity,
       riskLevel, requiredRole, req.user.id],
    );

    // High/Critical -> instant Facility Head alert
    if (urgent) {
      const permit = await query('SELECT permit_number FROM permits WHERE id = $1', [b.permit_id]);
      await alerts.highRiskTra(permit.rows[0]?.permit_number ?? b.permit_id, riskLevel);
    }

    res.status(201).json({ ...rows[0], routed_to_role: requiredRole, residual_score: residualScore });
  } catch (e) { next(e); }
});

// PUT /api/tra/:id/approve  — approver of the routed role signs off
router.put('/:id/approve', async (req, res, next) => {
  try {
    const tra = await query('SELECT * FROM task_risk_assessments WHERE id = $1', [req.params.id]);
    if (!tra.rows[0]) return res.status(404).json({ error: 'Not found' });
    const required = tra.rows[0].required_role;
    if (!req.user.roles.includes(required) && !req.user.roles.includes('admin')) {
      return res.status(403).json({ error: `Approval requires role: ${required}` });
    }
    const { rows } = await query(
      `UPDATE task_risk_assessments SET approver_id = $2, approved_at = now() WHERE id = $1 RETURNING *`,
      [req.params.id, req.user.id],
    );
    res.json(rows[0]);
  } catch (e) { next(e); }
});

router.get('/:permitId', async (req, res, next) => {
  try {
    const { rows } = await query(
      'SELECT * FROM task_risk_assessments WHERE permit_id = $1 ORDER BY residual_score DESC',
      [req.params.permitId],
    );
    res.json(rows);
  } catch (e) { next(e); }
});

export default router;
