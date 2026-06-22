# Permit to Work (PTW) System

A unified **Permit to Work** platform for enterprise safety & compliance, covering
office/admin use (Web App) and field use (Mobile App) on top of a single
Node.js/Express + PostgreSQL backend.

This repository is a monorepo:

```
permit2/
├── backend/   Node.js + Express API, PostgreSQL schema & business logic
├── web/       React dashboard (office / admin)
└── mobile/    React Native field app (workers, supervisors, inspectors)
```

> The system is modelled directly on the *Master Permit To Work Form* and its
> connected clearances, sub-permits and safety logs. See
> [`backend/db/schema.sql`](backend/db/schema.sql) for the full data model.

---

## 1. Permit lifecycle

Every **Master Permit** moves through a controlled state machine. Transitions are
guarded by role and recorded in `permit_status_history`.

| Status        | Meaning                                                                 | Who can set it                  |
|---------------|-------------------------------------------------------------------------|---------------------------------|
| `applied`     | Drafted & submitted, pending checks/approvals                           | Permit Receiver / Supervisor    |
| `approved`    | Authorised by the Permit Issuer, work not yet started                   | Permit Issuer                   |
| `live`        | Work actively happening within start/end window                         | Permit Issuer / Receiver        |
| `suspended`   | Temporarily halted (minor incident, lack of supplies, new threat)       | Issuer / Supervisor / Facility  |
| `closed`      | Work completed, site cleared, restored to operational readiness         | Permit Issuer                   |
| `cancelled`   | Major incident / scope change forced cancellation                       | Permit Issuer / Facility Head   |

```
applied ──► approved ──► live ──► closed
   │            │          │ ▲
   │            │          ▼ │
   │            │      suspended
   └────────────┴──────────┴────────► cancelled
```

The allowed transition map lives in `backend/src/services/permitState.js`.

## 2. Data model overview

```
users ─┬─< user_roles >─ roles
       │
permits (Master PTW) ─┬─< permit_status_history
                      ├─< gas_test_requirements
                      ├─< clearance_loto ──< loto_isolation_points
                      │                    └─< loto_break_authorizations
                      ├─< clearance_confined_space ──< confined_space_log
                      ├─< clearance_hot_work
                      ├─< clearance_lifting ──< lifting_certificates
                      ├─< clearance_heights
                      ├─< clearance_water ─┬─< diver_logs
                      │                    └─< workboat_inspections
                      ├─< task_risk_assessments
                      ├─< take5_toolbox_logs ──< take5_signatures
                      ├─< gas_monitoring_logs
                      ├─< ptw_transfers
                      ├─< media_attachments
                      └─< esignatures
notifications (per user, due-based alerts)
```

## 3. Key engineered features

- **RBAC & E-signatures** — fine-grained roles (Issuer, Receiver, Isolation
  Officer, Fire Watch, Gas Tester, Supervisor, Operations/Facility/Regional
  heads). Field sign-off via **PIN or biometric** captured as `esignatures`.
- **TRA 5×5 matrix** — probability × severity auto-scored and auto-routed to the
  correct approver by **highest residual vulnerability**
  (Low→Supervisor, Moderate→Operations Head, High→Facility Head,
  Critical→Regional O&M Head). See `backend/src/services/tra.js`.
- **Offline-first mobile** — active PTWs/clearances cached locally; Toolbox
  Talks, Gas Logs and Confined Space logs queue offline and auto-sync.
  See `mobile/src/offline.js`.
- **QR / barcode** — scan LOTO padlocks, scaffold tags, workboats to open the
  matching digital clearance.
- **Automated alerts** — gas-test interval reminders, permit-expiry warnings,
  instant High/Critical TRA and LOTO-cut alerts to Facility Heads.
- **Media attachments** — photo evidence for zero-energy tests, scaffolding,
  equipment turnover.

## 4. Running locally

```bash
# Backend
cd backend
cp .env.example .env          # set DATABASE_URL, JWT_SECRET
npm install
psql "$DATABASE_URL" -f db/schema.sql
psql "$DATABASE_URL" -f db/seed.sql
npm run dev                   # http://localhost:4000

# Web dashboard
cd ../web && npm install && npm run dev   # http://localhost:5173

# Mobile (Expo)
cd ../mobile && npm install && npm start
```

See each package's README/source for endpoint and screen details.
