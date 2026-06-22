import { Router } from 'express';
import { query } from '../db.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { alerts } from '../services/notifications.js';

const router = Router();
router.use(authenticate);

// Guard: a sub-permit may only be created if its flag is set on the Master PTW.
async function assertFlag(permitId, flagColumn) {
  const { rows } = await query(`SELECT ${flagColumn} AS flag FROM permits WHERE id = $1`, [permitId]);
  if (!rows[0]) throw Object.assign(new Error('Permit not found'), { status: 404 });
  if (!rows[0].flag) {
    throw Object.assign(
      new Error(`Master PTW does not flag ${flagColumn} — cannot create this clearance`),
      { status: 409 },
    );
  }
}

// ---------------- Energy Isolation (LOTO) ----------------------------
router.post('/:permitId/loto', requireRole('isolation_officer', 'permit_issuer', 'admin'), async (req, res, next) => {
  try {
    await assertFlag(req.params.permitId, 'req_loto');
    const { rows } = await query(
      `INSERT INTO clearance_loto (permit_id, isolation_officer_id)
       VALUES ($1,$2) RETURNING *`,
      [req.params.permitId, req.user.id],
    );
    res.status(201).json(rows[0]);
  } catch (e) { next(e); }
});

// Add a mechanical/electrical isolation point (lock/tag/P&ID/positions)
router.post('/loto/:clearanceId/points', async (req, res, next) => {
  try {
    const b = req.body;
    const { rows } = await query(
      `INSERT INTO loto_isolation_points
        (clearance_id, isolation_type, description, pid_ref, lock_number, tag_number,
         initial_position, isolated_position)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [req.params.clearanceId, b.isolation_type, b.description ?? null, b.pid_ref ?? null,
       b.lock_number ?? null, b.tag_number ?? null, b.initial_position ?? null, b.isolated_position ?? null],
    );
    res.status(201).json(rows[0]);
  } catch (e) { next(e); }
});

// Zero-energy test sign-off on an isolation point
router.put('/loto/points/:pointId/zero-energy', async (req, res, next) => {
  try {
    const { rows } = await query(
      `UPDATE loto_isolation_points
          SET zero_energy_tested = TRUE, tested_by = $2, tested_at = now()
        WHERE id = $1 RETURNING *`,
      [req.params.pointId, req.user.id],
    );
    if (!rows[0]) return res.status(404).json({ error: 'Not found' });
    // Optional photo evidence reference
    if (req.body.photo_url) {
      await query(
        `INSERT INTO media_attachments (entity_type, entity_id, url, context, uploaded_by)
         VALUES ('loto_isolation_point',$1,$2,'zero_energy_test',$3)`,
        [req.params.pointId, req.body.photo_url, req.user.id],
      );
    }
    res.json(rows[0]);
  } catch (e) { next(e); }
});

// Breaking Isolation Lock Authorization (lost/damaged key) — needs Facility Head
router.post('/loto/points/:pointId/break-authorization', async (req, res, next) => {
  try {
    const { rows } = await query(
      `INSERT INTO loto_break_authorizations (isolation_point_id, reason, requested_by)
       VALUES ($1,$2,$3) RETURNING *`,
      [req.params.pointId, req.body.reason, req.user.id],
    );
    // Alert facility heads that a padlock needs forced cutting
    const lock = await query(
      `SELECT lp.lock_number, p.permit_number
         FROM loto_isolation_points lp
         JOIN clearance_loto cl ON cl.id = lp.clearance_id
         JOIN permits p ON p.id = cl.permit_id
        WHERE lp.id = $1`, [req.params.pointId],
    );
    if (lock.rows[0]) await alerts.lotoCut(lock.rows[0].lock_number, lock.rows[0].permit_number);
    res.status(201).json(rows[0]);
  } catch (e) { next(e); }
});

router.put('/loto/break-authorization/:id/approve', requireRole('facility_head', 'admin'), async (req, res, next) => {
  try {
    const { rows } = await query(
      `UPDATE loto_break_authorizations
          SET facility_head_id = $2, approved_at = now()
        WHERE id = $1 RETURNING *`,
      [req.params.id, req.user.id],
    );
    res.json(rows[0]);
  } catch (e) { next(e); }
});

// ---------------- Confined Space ------------------------------------
router.post('/:permitId/confined-space', async (req, res, next) => {
  try {
    await assertFlag(req.params.permitId, 'req_confined_space');
    if (!req.body.rescue_plan_url) {
      return res.status(400).json({ error: 'Emergency Rescue Plan attachment is mandatory' });
    }
    const { rows } = await query(
      `INSERT INTO clearance_confined_space (permit_id, space_description, rescue_plan_url, rescue_team_contact)
       VALUES ($1,$2,$3,$4) RETURNING *`,
      [req.params.permitId, req.body.space_description ?? null, req.body.rescue_plan_url, req.body.rescue_team_contact ?? null],
    );
    res.status(201).json(rows[0]);
  } catch (e) { next(e); }
});

// ---------------- Hot Work ------------------------------------------
router.post('/:permitId/hot-work', async (req, res, next) => {
  try {
    await assertFlag(req.params.permitId, 'req_hot_work');
    const b = req.body;
    // CHECK constraint enforces all three mandatory controls = TRUE
    const { rows } = await query(
      `INSERT INTO clearance_hot_work (permit_id, fire_extinguisher, gas_monitoring, fire_watch_present, fire_watch_id)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [req.params.permitId, !!b.fire_extinguisher, !!b.gas_monitoring, !!b.fire_watch_present, b.fire_watch_id ?? null],
    );
    res.status(201).json(rows[0]);
  } catch (e) {
    if (e.constraint === 'hot_work_mandatory') {
      return res.status(400).json({ error: 'Fire extinguisher, gas monitoring and fire watch are all mandatory' });
    }
    next(e);
  }
});

// Fire watch presence in/out (tracks duration)
router.put('/hot-work/:id/fire-watch', async (req, res, next) => {
  try {
    const field = req.body.action === 'end' ? 'fire_watch_end' : 'fire_watch_start';
    const { rows } = await query(
      `UPDATE clearance_hot_work SET ${field} = now() WHERE id = $1 RETURNING *`, [req.params.id],
    );
    res.json(rows[0]);
  } catch (e) { next(e); }
});

// ---------------- Lifting -------------------------------------------
router.post('/:permitId/lifting', async (req, res, next) => {
  try {
    await assertFlag(req.params.permitId, 'req_lifting');
    const b = req.body;
    if (b.is_critical && !b.lifting_plan_url) {
      return res.status(400).json({ error: 'Critical lifts require an attached Lifting Plan' });
    }
    const { rows } = await query(
      `INSERT INTO clearance_lifting (permit_id, is_critical, lifting_plan_url, crane_swl_kg)
       VALUES ($1,$2,$3,$4) RETURNING *`,
      [req.params.permitId, !!b.is_critical, b.lifting_plan_url ?? null, b.crane_swl_kg ?? null],
    );
    // Operator / rigger TESDA certificates
    for (const c of b.certificates || []) {
      await query(
        `INSERT INTO lifting_certificates (clearance_id, person_name, person_role, tesda_cert_no, cert_expiry)
         VALUES ($1,$2,$3,$4,$5)`,
        [rows[0].id, c.person_name, c.person_role, c.tesda_cert_no, c.cert_expiry ?? null],
      );
    }
    res.status(201).json(rows[0]);
  } catch (e) { next(e); }
});

// ---------------- Working at Heights & Scaffolding ------------------
router.post('/:permitId/heights', async (req, res, next) => {
  try {
    await assertFlag(req.params.permitId, 'req_heights');
    const b = req.body;
    const { rows } = await query(
      `INSERT INTO clearance_heights
        (permit_id, scaffold_tag, scaffold_tag_number, powerline_clearance_m, base_width_ratio, checklist)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [req.params.permitId, b.scaffold_tag ?? null, b.scaffold_tag_number ?? null,
       b.powerline_clearance_m ?? null, b.base_width_ratio ?? null, b.checklist ?? {}],
    );
    res.status(201).json(rows[0]);
  } catch (e) {
    if (e.constraint === 'min_powerline_clearance') return res.status(400).json({ error: 'Minimum powerline clearance is 3 m' });
    if (e.constraint === 'min_base_ratio') return res.status(400).json({ error: 'Scaffold base width ratio must be at least 4:1' });
    next(e);
  }
});

// ---------------- Work Under/Over Water -----------------------------
router.post('/:permitId/water', async (req, res, next) => {
  try {
    await assertFlag(req.params.permitId, 'req_water');
    const b = req.body;
    const { rows } = await query(
      `INSERT INTO clearance_water (permit_id, marine_traffic_ctrl, pollution_ctrl)
       VALUES ($1,$2,$3) RETURNING *`,
      [req.params.permitId, !!b.marine_traffic_ctrl, !!b.pollution_ctrl],
    );
    res.status(201).json(rows[0]);
  } catch (e) { next(e); }
});

router.post('/water/:clearanceId/workboat-inspection', async (req, res, next) => {
  try {
    const b = req.body;
    const { rows } = await query(
      `INSERT INTO workboat_inspections
        (clearance_id, workboat_id, engine_condition, life_rings_ok, auxiliary_fuel_ok, checklist, inspected_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [req.params.clearanceId, b.workboat_id ?? null, b.engine_condition ?? null,
       !!b.life_rings_ok, !!b.auxiliary_fuel_ok, b.checklist ?? {}, req.user.id],
    );
    res.status(201).json(rows[0]);
  } catch (e) { next(e); }
});

export default router;
