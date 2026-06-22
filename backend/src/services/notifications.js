// Notification helpers. Persists rows in `notifications`; a push worker (or the
// /api/notifications poll endpoint) is responsible for delivery to devices.

import { query } from '../db.js';

export async function notify({ userId, type, message, entityType, entityId, dueAt }) {
  const { rows } = await query(
    `INSERT INTO notifications (user_id, type, message, entity_type, entity_id, due_at)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [userId, type, message, entityType ?? null, entityId ?? null, dueAt ?? null],
  );
  return rows[0];
}

/** Fan out a notification to every user holding a role (e.g. all facility_head). */
export async function notifyRole(roleName, payload) {
  const { rows } = await query(
    `SELECT u.id FROM users u
       JOIN user_roles ur ON ur.user_id = u.id
       JOIN roles r ON r.id = ur.role_id
      WHERE r.name = $1 AND u.active`,
    [roleName],
  );
  return Promise.all(rows.map((u) => notify({ ...payload, userId: u.id })));
}

// Convenience builders for the alert types in the spec --------------------

export const alerts = {
  gasTestDue: (userId, permitNumber, dueAt) =>
    notify({
      userId, type: 'gas_test_due', dueAt,
      message: `Gas test due for permit ${permitNumber} at ${new Date(dueAt).toLocaleTimeString()}`,
    }),

  permitExpiring: (userId, permitNumber, endsAt) =>
    notify({
      userId, type: 'permit_expiry', dueAt: endsAt,
      message: `Permit ${permitNumber} is nearing its expiry time (${new Date(endsAt).toLocaleString()})`,
    }),

  highRiskTra: (permitNumber, level) =>
    notifyRole('facility_head', {
      type: 'tra_high',
      message: `${level.toUpperCase()} residual-risk TRA submitted for permit ${permitNumber} — approval required`,
    }),

  lotoCut: (lockNumber, permitNumber) =>
    notifyRole('facility_head', {
      type: 'loto_cut',
      message: `LOTO padlock ${lockNumber} on permit ${permitNumber} requires forced cutting — authorization needed`,
    }),
};
