import { Router } from 'express';
import { query, withTransaction } from '../db.js';
import { authenticate } from '../middleware/auth.js';
import { evaluateReading, nextDue } from '../services/gas.js';
import { alerts } from '../services/notifications.js';

const router = Router();
router.use(authenticate);

// ---------------------------------------------------------------------
// POST /api/logs/gas-monitor  — periodic gas reading
// Evaluates against the permit limits and schedules the next-due alert.
// ---------------------------------------------------------------------
router.post('/gas-monitor', async (req, res, next) => {
  try {
    const b = req.body; // { permit_id, lel, co, o2, h2s }
    const reqRow = await query('SELECT * FROM gas_test_requirements WHERE permit_id = $1', [b.permit_id]);
    const limits = reqRow.rows[0] || { lel_max: 0, co_max: 0, o2_min: 19.5, o2_max: 23.5, h2s_max: 0, interval_min: 60 };

    const within = evaluateReading(b, limits);
    const loggedAt = b.logged_at ? new Date(b.logged_at) : new Date();
    const due = nextDue(loggedAt, limits.interval_min);

    const { rows } = await query(
      `INSERT INTO gas_monitoring_logs (permit_id, lel, co, o2, h2s, within_limits, logged_by, logged_at, next_due_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [b.permit_id, b.lel ?? null, b.co ?? null, b.o2 ?? null, b.h2s ?? null, within, req.user.id, loggedAt, due],
    );

    // Schedule the "next gas test due" notification for the logger.
    const permit = await query('SELECT permit_number FROM permits WHERE id = $1', [b.permit_id]);
    if (permit.rows[0]) await alerts.gasTestDue(req.user.id, permit.rows[0].permit_number, due);

    res.status(201).json({ ...rows[0], within_limits: within });
  } catch (e) { next(e); }
});

router.get('/gas-monitor/:permitId', async (req, res, next) => {
  try {
    const { rows } = await query(
      'SELECT * FROM gas_monitoring_logs WHERE permit_id = $1 ORDER BY logged_at DESC', [req.params.permitId],
    );
    res.json(rows);
  } catch (e) { next(e); }
});

// ---------------------------------------------------------------------
// POST /api/logs/take5  — Take 5 / Toolbox Talk with worker signatures
// body: { permit_id, kind, phase, discussion:{fire,fall,chemicals}, signatures:[{worker_id?,worker_name,commitment_confirmed}] }
// ---------------------------------------------------------------------
router.post('/take5', async (req, res, next) => {
  try {
    const b = req.body;
    const log = await withTransaction(async (client) => {
      const { rows } = await client.query(
        `INSERT INTO take5_toolbox_logs (permit_id, kind, phase, discussion, led_by, log_date)
         VALUES ($1,$2,$3,$4,$5,COALESCE($6,CURRENT_DATE)) RETURNING *`,
        [b.permit_id, b.kind || 'take5', b.phase || 'before_shift', b.discussion ?? {}, req.user.id, b.log_date ?? null],
      );
      const log = rows[0];
      for (const s of b.signatures || []) {
        await client.query(
          `INSERT INTO take5_signatures (log_id, worker_id, worker_name, commitment_confirmed)
           VALUES ($1,$2,$3,$4)`,
          [log.id, s.worker_id ?? null, s.worker_name, !!s.commitment_confirmed],
        );
      }
      return log;
    });
    res.status(201).json(log);
  } catch (e) { next(e); }
});

router.get('/take5/:permitId', async (req, res, next) => {
  try {
    const logs = await query(
      'SELECT * FROM take5_toolbox_logs WHERE permit_id = $1 ORDER BY log_date DESC, created_at DESC',
      [req.params.permitId],
    );
    res.json(logs.rows);
  } catch (e) { next(e); }
});

// ---------------------------------------------------------------------
// Confined Space Entry / Exit log
// POST /api/logs/confined-space/entry  { clearance_id, person_id?, person_name, person_role }
// PUT  /api/logs/confined-space/:logId/exit
// ---------------------------------------------------------------------
router.post('/confined-space/entry', async (req, res, next) => {
  try {
    const b = req.body;
    const { rows } = await query(
      `INSERT INTO confined_space_log (clearance_id, person_id, person_name, person_role, time_in)
       VALUES ($1,$2,$3,$4, now()) RETURNING *`,
      [b.clearance_id, b.person_id ?? null, b.person_name, b.person_role],
    );
    res.status(201).json(rows[0]);
  } catch (e) { next(e); }
});

router.put('/confined-space/:logId/exit', async (req, res, next) => {
  try {
    const { rows } = await query(
      `UPDATE confined_space_log SET time_out = now() WHERE id = $1 AND time_out IS NULL RETURNING *`,
      [req.params.logId],
    );
    if (!rows[0]) return res.status(404).json({ error: 'Open entry not found' });
    res.json(rows[0]);
  } catch (e) { next(e); }
});

router.get('/confined-space/:clearanceId', async (req, res, next) => {
  try {
    const { rows } = await query(
      'SELECT * FROM confined_space_log WHERE clearance_id = $1 ORDER BY time_in DESC', [req.params.clearanceId],
    );
    res.json(rows);
  } catch (e) { next(e); }
});

export default router;
