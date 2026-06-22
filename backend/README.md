# PTW Backend API

Node.js + Express + PostgreSQL. All `/api/*` routes (except `auth/login`)
require `Authorization: Bearer <token>`.

## Auth
| Method | Path | Notes |
|--------|------|-------|
| POST | `/api/auth/login` | `{ employee_id, password }` → `{ token, user }` |
| GET  | `/api/auth/me` | current user + roles |

## Master PTW
| Method | Path | Notes |
|--------|------|-------|
| GET  | `/api/ptw` | filter `?status=live,suspended&q=&from=&to=` |
| GET  | `/api/ptw/summary` | status counts for dashboard |
| GET  | `/api/ptw/:id` | permit + status history + gas requirements |
| POST | `/api/ptw/apply` | create permit in `applied` (receiver/supervisor) |
| PUT  | `/api/ptw/:id/status` | guarded transition `{ status, reason }` |
| PUT  | `/api/ptw/:id/approve` | issuer authorises (records e-signature) |
| POST | `/api/ptw/:id/extensions` | work extension request |
| POST | `/api/ptw/:id/transfer` | shift/authority handover |

## Clearances & sub-permits
| Method | Path |
|--------|------|
| POST | `/api/clearances/:permitId/loto` |
| POST | `/api/clearances/loto/:clearanceId/points` |
| PUT  | `/api/clearances/loto/points/:pointId/zero-energy` |
| POST | `/api/clearances/loto/points/:pointId/break-authorization` |
| PUT  | `/api/clearances/loto/break-authorization/:id/approve` (facility head) |
| POST | `/api/clearances/:permitId/confined-space` (rescue plan mandatory) |
| POST | `/api/clearances/:permitId/hot-work` (3 mandatory controls) |
| PUT  | `/api/clearances/hot-work/:id/fire-watch` (`{action:'start'|'end'}`) |
| POST | `/api/clearances/:permitId/lifting` (critical ⇒ plan required) |
| POST | `/api/clearances/:permitId/heights` (≥3 m powerline, ≥4:1 base) |
| POST | `/api/clearances/:permitId/water` |
| POST | `/api/clearances/water/:clearanceId/workboat-inspection` |

A sub-permit can only be created when the matching flag is set on the Master PTW.

## Logs
| Method | Path | Notes |
|--------|------|-------|
| POST | `/api/logs/gas-monitor` | reading; evaluated vs limits, schedules next-due alert |
| POST | `/api/logs/take5` | Take 5 / Toolbox + worker commitment signatures |
| POST | `/api/logs/confined-space/entry` | time-in |
| PUT  | `/api/logs/confined-space/:logId/exit` | time-out |

## TRA (5×5 matrix)
| Method | Path | Notes |
|--------|------|-------|
| POST | `/api/tra` | auto-scores, auto-routes by residual risk, alerts on High/Critical |
| PUT  | `/api/tra/:id/approve` | only the routed role (or admin) may approve |
| GET  | `/api/tra/:permitId` | TRAs ordered by residual score |

## Other
| Method | Path | Notes |
|--------|------|-------|
| GET | `/api/scan?code=&type=loto\|scaffold\|workboat` | resolve a scanned tag |
| GET | `/api/notifications` | caller's alerts |
| PUT | `/api/notifications/:id/read` | mark read |

Run `npm test` for the TRA routing unit tests.
