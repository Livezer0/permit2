import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { query } from '../db.js';
import { signToken, authenticate } from '../middleware/auth.js';

const router = Router();

async function rolesFor(userId) {
  const { rows } = await query(
    `SELECT r.name FROM roles r
       JOIN user_roles ur ON ur.role_id = r.id
      WHERE ur.user_id = $1`,
    [userId],
  );
  return rows.map((r) => r.name);
}

// POST /api/auth/login  { employee_id, password }
router.post('/login', async (req, res, next) => {
  try {
    const { employee_id, password } = req.body;
    const { rows } = await query(
      'SELECT * FROM users WHERE employee_id = $1 AND active', [employee_id],
    );
    const user = rows[0];
    if (!user || !(await bcrypt.compare(String(password || ''), user.password_hash || ''))) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    const roles = await rolesFor(user.id);
    res.json({
      token: signToken(user, roles),
      user: { id: user.id, full_name: user.full_name, employee_id: user.employee_id, roles },
    });
  } catch (e) { next(e); }
});

// GET /api/auth/me
router.get('/me', authenticate, async (req, res, next) => {
  try {
    const { rows } = await query(
      'SELECT id, employee_id, full_name, email, phone FROM users WHERE id = $1',
      [req.user.id],
    );
    res.json({ ...rows[0], roles: req.user.roles });
  } catch (e) { next(e); }
});

export default router;
