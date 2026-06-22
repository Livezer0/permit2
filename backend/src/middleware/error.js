// Centralised error handler. Honours an `err.status` set by services
// (e.g. permitState / clearance guards) and falls back to 500.
export function errorHandler(err, _req, res, _next) {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: err.message || 'Internal Server Error' });
}
