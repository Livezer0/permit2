import { Router } from 'express';
import { query, withTransaction } from '../db.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { assertTransition } from '../services/permitState.js';
import { alerts } from '../services/notifications.js';

const router = Router();
router.use(authenticate);

// Generate a human-friendly permit number: PTW-YYYY-NNNN
async function nextPermitNumber(client) {
  const { rows } = await client.query(
    `SELECT COUNT(*)::int + 1 AS n FROM permits
      WHERE permit_number LIKE 'PTW-' || to_char(now(),'YYYY') || '-%'`,
  );
  return `PTW-${new Date().getFullYear()}-${String(rows[0].n).padStart(4, '0')}`;
}

// ---------------------------------------------------------------------
// GET /api/ptw?status=live,suspended&q=valve&from=...&to=...
// Dashboard listing with filtering.
// ---------------------------------------------------------------------
router.get('/', async (req, res, next) => {
  try {
    const { status, q, from, to } = req.query;
    const where = [];
    const params = [];
    if (status) {
      const list = String(status).split(',');
      params.push(list);
      where.push(`status = ANY($${params.length})`);
    }
    if (q) {
      params.push(`%${q}%`);
      where.push(`(work_description ILIKE $${params.length} OR permit_number ILIKE $${params.length} OR equipment ILIKE $${params.length})`);
    }
    if (from) { params.push(from); where.push(`planned_start >= $${params.length}`); }
    if (to)   { params.push(to);   where.push(`planned_end   <= $${params.length}`); }

    const sql = `
      SELECT p.*, ur.full_name AS receiver_name, ui.full_name AS issuer_name
        FROM permits p
        LEFT JOIN users ur ON ur.id = p.permit_receiver_id
        LEFT JOIN users ui ON ui.id = p.permit_issuer_id
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       ORDER BY p.updated_at DESC
       LIMIT 200`;
    const { rows } = await query(sql, params);
    res.json(rows);
  } catch (e) { next(e); }
});

// Status summary for dashboard counters
router.get('/summary', async (_req, res, next) => {
  try {
    const { rows } = await query('SELECT status, COUNT(*)::int AS count FROM permits GROUP BY status');
    const summary = Object.fromEntries(rows.map((r) => [r.status, r.count]));
    res.json(summary);
  } catch (e) { next(e); }
});

// Full permit with its clearances flags + history
router.get('/:id', async (req, res, next) => {
  try {
    const { rows } = await query('SELECT * FROM permits WHERE id = $1', [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Not found' });
    const history = await query(
      'SELECT * FROM permit_status_history WHERE permit_id = $1 ORDER BY changed_at', [req.params.id],
    );
    const gas = await query('SELECT * FROM gas_test_requirements WHERE permit_id = $1', [req.params.id]);
    res.json({ ...rows[0], status_history: history.rows, gas_test_requirements: gas.rows[0] || null });
  } catch (e) { next(e); }
});

// ---------------------------------------------------------------------
// POST /api/ptw/apply  — create a Master PTW in 'applied' state
// ---------------------------------------------------------------------
router.post('/apply', requireRole('permit_receiver', 'supervisor', 'admin'), async (req, res, next) => {
  try {
    const b = req.body;
    const permit = await withTransaction(async (client) => {
      const permitNumber = await nextPermitNumber(client);
      const { rows } = await client.query(
        `INSERT INTO permits (
            permit_number, work_description, equipment, location,
            permit_receiver_id, master_ptw_ref, outage_ref,
            moc_required, moc_reference, moc_description,
            planned_start, planned_end,
            req_loto, req_heights, req_lifting, req_excavation,
            req_hot_work, req_confined_space, req_water,
            created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)
         RETURNING *`,
        [
          permitNumber, b.work_description, b.equipment ?? null, b.location ?? null,
          b.permit_receiver_id ?? req.user.id, b.master_ptw_ref ?? null, b.outage_ref ?? null,
          !!b.moc_required, b.moc_reference ?? null, b.moc_description ?? null,
          b.planned_start ?? null, b.planned_end ?? null,
          !!b.req_loto, !!b.req_heights, !!b.req_lifting, !!b.req_excavation,
          !!b.req_hot_work, !!b.req_confined_space, !!b.req_water,
          req.user.id,
        ],
      );
      const permit = rows[0];

      // Seed gas-test requirement row (defaults match the form)
      const g = b.gas_test_requirements || {};
      await client.query(
        `INSERT INTO gas_test_requirements (permit_id, required, lel_max, co_max, o2_min, o2_max, h2s_max, interval_min)
         VALUES ($1,$2,COALESCE($3,0),COALESCE($4,0),COALESCE($5,19.5),COALESCE($6,23.5),COALESCE($7,0),COALESCE($8,60))`,
        [permit.id, !!g.required, g.lel_max, g.co_max, g.o2_min, g.o2_max, g.h2s_max, g.interval_min],
      );

      await client.query(
        `INSERT INTO permit_status_history (permit_id, from_status, to_status, changed_by, reason)
         VALUES ($1,NULL,'applied',$2,'Permit applied')`,
        [permit.id, req.user.id],
      );
      return permit;
    });
    res.status(201).json(permit);
  } catch (e) { next(e); }
});

// ---------------------------------------------------------------------
// PUT /api/ptw/:id/status  { status, reason }
// Guarded state-machine transition (applied→approved→live→…).
// ---------------------------------------------------------------------
router.put('/:id/status', async (req, res, next) => {
  try {
    const { status: to, reason } = req.body;
    const result = await withTransaction(async (client) => {
      const { rows } = await client.query('SELECT * FROM permits WHERE id = $1 FOR UPDATE', [req.params.id]);
      const permit = rows[0];
      if (!permit) return { code: 404, body: { error: 'Not found' } };

      assertTransition(permit.status, to, req.user.roles); // throws on illegal/forbidden

      const sets = ['status = $2', 'updated_at = now()'];
      const params = [permit.id, to];
      if (to === 'live' && !permit.actual_start) sets.push('actual_start = now()');
      if (to === 'closed' || to === 'cancelled') sets.push('actual_end = now()');

      const upd = await client.query(
        `UPDATE permits SET ${sets.join(', ')} WHERE id = $1 RETURNING *`, params,
      );
      await client.query(
        `INSERT INTO permit_status_history (permit_id, from_status, to_status, changed_by, reason)
         VALUES ($1,$2,$3,$4,$5)`,
        [permit.id, permit.status, to, req.user.id, reason ?? null],
      );
      return { code: 200, body: upd.rows[0], permit: upd.rows[0] };
    });

    if (result.code !== 200) return res.status(result.code).json(result.body);

    // Expiry alert wiring: when going live, warn the issuer near the end time.
    if (result.permit.status === 'live' && result.permit.planned_end && result.permit.permit_issuer_id) {
      await alerts.permitExpiring(
        result.permit.permit_issuer_id, result.permit.permit_number, result.permit.planned_end,
      );
    }
    res.json(result.body);
  } catch (e) { next(e); }
});

// PUT /api/ptw/:id/approve — Permit Issuer authorises (sets issuer + status)
router.put('/:id/approve', requireRole('permit_issuer', 'admin'), async (req, res, next) => {
  try {
    const result = await withTransaction(async (client) => {
      const { rows } = await client.query('SELECT * FROM permits WHERE id = $1 FOR UPDATE', [req.params.id]);
      const permit = rows[0];
      if (!permit) return { code: 404, body: { error: 'Not found' } };
      assertTransition(permit.status, 'approved', req.user.roles);
      const upd = await client.query(
        `UPDATE permits SET status='approved', permit_issuer_id=$2, updated_at=now()
          WHERE id=$1 RETURNING *`,
        [permit.id, req.user.id],
      );
      await client.query(
        `INSERT INTO permit_status_history (permit_id, from_status, to_status, changed_by, reason)
         VALUES ($1,$2,'approved',$3,$4)`,
        [permit.id, permit.status, req.user.id, req.body.reason ?? 'Approved by issuer'],
      );
      // Record an e-signature for the authorisation
      await client.query(
        `INSERT INTO esignatures (entity_type, entity_id, signer_id, method, meaning)
         VALUES ('permit',$1,$2,$3,'approval')`,
        [permit.id, req.user.id, req.body.method || 'pin'],
      );
      return { code: 200, body: upd.rows[0] };
    });
    res.status(result.code).json(result.body);
  } catch (e) { next(e); }
});

// Work extension request
router.post('/:id/extensions', async (req, res, next) => {
  try {
    const { rows } = await query(
      `INSERT INTO work_extensions (permit_id, new_end, reason, requested_by)
       VALUES ($1,$2,$3,$4) RETURNING *`,
      [req.params.id, req.body.new_end, req.body.reason ?? null, req.user.id],
    );
    res.status(201).json(rows[0]);
  } catch (e) { next(e); }
});

// PTW transfer (shift change / authority transfer)
router.post('/:id/transfer', async (req, res, next) => {
  try {
    const { rows } = await query(
      `INSERT INTO ptw_transfers (permit_id, kind, from_user_id, to_user_id, notes)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [req.params.id, req.body.kind, req.user.id, req.body.to_user_id, req.body.notes ?? null],
    );
    res.status(201).json(rows[0]);
  } catch (e) { next(e); }
});

export default router;
