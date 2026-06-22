// Gas reading evaluation against the permit's configured limits.
// Default limits (the form): LEL 0% max, CO 0ppm max, O2 19.5–23.5%, H2S 0ppm max.

export function evaluateReading(reading, limits) {
  const checks = [];
  if (reading.lel != null) checks.push(reading.lel <= limits.lel_max);
  if (reading.co != null) checks.push(reading.co <= limits.co_max);
  if (reading.o2 != null) checks.push(reading.o2 >= limits.o2_min && reading.o2 <= limits.o2_max);
  if (reading.h2s != null) checks.push(reading.h2s <= limits.h2s_max);
  return checks.length > 0 && checks.every(Boolean);
}

/** next_due_at = logged_at + interval minutes. */
export function nextDue(loggedAt, intervalMin) {
  return new Date(new Date(loggedAt).getTime() + intervalMin * 60_000);
}
