// Master PTW state machine. Defines which transitions are legal and which
// roles may perform them. Keeps lifecycle rules in one place.

export const STATUSES = ['applied', 'approved', 'live', 'suspended', 'closed', 'cancelled'];

// from -> allowed next states
const TRANSITIONS = {
  applied:   ['approved', 'cancelled'],
  approved:  ['live', 'cancelled'],
  live:      ['suspended', 'closed', 'cancelled'],
  suspended: ['live', 'closed', 'cancelled'],
  closed:    [],
  cancelled: [],
};

// which roles may move a permit INTO a given status
const ROLE_FOR_TARGET = {
  approved:  ['permit_issuer'],
  live:      ['permit_issuer', 'permit_receiver'],
  suspended: ['permit_issuer', 'supervisor', 'facility_head'],
  closed:    ['permit_issuer'],
  cancelled: ['permit_issuer', 'facility_head'],
};

export function canTransition(from, to) {
  return TRANSITIONS[from]?.includes(to) ?? false;
}

export function rolesAllowedToSet(to) {
  return ROLE_FOR_TARGET[to] || [];
}

/** Throws a descriptive Error if the transition is not permitted for the roles. */
export function assertTransition(from, to, roles) {
  if (!canTransition(from, to)) {
    throw Object.assign(new Error(`Illegal transition ${from} -> ${to}`), { status: 409 });
  }
  const allowed = rolesAllowedToSet(to);
  if (allowed.length && !roles.some((r) => allowed.includes(r))) {
    throw Object.assign(
      new Error(`Status '${to}' requires role: ${allowed.join(' | ')}`),
      { status: 403 },
    );
  }
}
