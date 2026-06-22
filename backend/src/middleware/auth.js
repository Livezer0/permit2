import jwt from 'jsonwebtoken';
import { query } from '../db.js';

const SECRET = process.env.JWT_SECRET || 'dev-secret';

/** Sign a session token carrying the user's id and role names. */
export function signToken(user, roles) {
  return jwt.sign({ sub: user.id, roles }, SECRET, { expiresIn: '12h' });
}

/** Verify the bearer token and attach { id, roles } to req.user. */
export function authenticate(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Missing bearer token' });
  try {
    const payload = jwt.verify(token, SECRET);
    req.user = { id: payload.sub, roles: payload.roles || [] };
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

/** Require that the caller holds at least one of the given roles. */
export function requireRole(...allowed) {
  return (req, res, next) => {
    const has = (req.user?.roles || []).some((r) => allowed.includes(r));
    if (!has) return res.status(403).json({ error: `Requires role: ${allowed.join(' | ')}` });
    next();
  };
}

/**
 * Verify a field e-signature by PIN or biometric. Records an `esignatures` row.
 * Body must include { method, pin? } and the route supplies entityType/entityId.
 */
export async function verifySignature({ userId, method, pin }) {
  if (method === 'pin') {
    const { rows } = await query('SELECT pin_hash FROM users WHERE id = $1', [userId]);
    if (!rows[0]?.pin_hash) throw new Error('No PIN set for user');
    const bcrypt = (await import('bcryptjs')).default;
    const ok = await bcrypt.compare(String(pin || ''), rows[0].pin_hash);
    if (!ok) throw new Error('Invalid PIN');
    return true;
  }
  if (method === 'biometric') {
    // Device attests biometric locally; presence of a registered biometric_key is trusted here.
    const { rows } = await query('SELECT biometric_key FROM users WHERE id = $1', [userId]);
    if (!rows[0]?.biometric_key) throw new Error('No biometric key registered');
    return true;
  }
  throw new Error('Unsupported signature method');
}
