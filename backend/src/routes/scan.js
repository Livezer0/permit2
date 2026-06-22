import { Router } from 'express';
import { query } from '../db.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);

// GET /api/scan?code=<value>&type=loto|scaffold|workboat
// Resolve a scanned QR/barcode to the digital clearance/inspection it represents.
router.get('/', async (req, res, next) => {
  try {
    const { code, type } = req.query;
    if (!code) return res.status(400).json({ error: 'code is required' });

    if (type === 'loto' || !type) {
      const { rows } = await query(
        `SELECT 'loto' AS kind, lp.*, p.permit_number, p.id AS permit_id
           FROM loto_isolation_points lp
           JOIN clearance_loto cl ON cl.id = lp.clearance_id
           JOIN permits p ON p.id = cl.permit_id
          WHERE lp.lock_number = $1 OR lp.tag_number = $1 LIMIT 1`, [code]);
      if (rows[0]) return res.json(rows[0]);
    }
    if (type === 'scaffold' || !type) {
      const { rows } = await query(
        `SELECT 'scaffold' AS kind, ch.*, p.permit_number, p.id AS permit_id
           FROM clearance_heights ch JOIN permits p ON p.id = ch.permit_id
          WHERE ch.scaffold_tag_number = $1 LIMIT 1`, [code]);
      if (rows[0]) return res.json(rows[0]);
    }
    if (type === 'workboat' || !type) {
      const { rows } = await query(
        `SELECT 'workboat' AS kind, wi.*, p.permit_number, p.id AS permit_id
           FROM workboat_inspections wi
           JOIN clearance_water cw ON cw.id = wi.clearance_id
           JOIN permits p ON p.id = cw.permit_id
          WHERE wi.workboat_id = $1 ORDER BY wi.inspected_at DESC LIMIT 1`, [code]);
      if (rows[0]) return res.json(rows[0]);
    }
    res.status(404).json({ error: 'No clearance found for that code' });
  } catch (e) { next(e); }
});

export default router;
