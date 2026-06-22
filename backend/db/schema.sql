-- =====================================================================
-- Permit to Work (PTW) System — PostgreSQL schema
-- Models the Master PTW form, connected clearances/sub-permits and
-- the dynamic safety logs. Run on a fresh database.
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";   -- gen_random_uuid()

-- ---------- Enumerated types -----------------------------------------
CREATE TYPE permit_status   AS ENUM ('applied','approved','live','suspended','closed','cancelled');
CREATE TYPE isolation_type  AS ENUM ('mechanical','electrical');
CREATE TYPE person_role     AS ENUM ('entrant','attendant');
CREATE TYPE scaffold_tag    AS ENUM ('red','green');          -- red = unsafe, green = safe
CREATE TYPE risk_level      AS ENUM ('low','moderate','high','critical');
CREATE TYPE shift_phase     AS ENUM ('before_shift','after_shift');
CREATE TYPE log_kind        AS ENUM ('take5','toolbox_talk');
CREATE TYPE sign_method     AS ENUM ('pin','biometric');
CREATE TYPE transfer_kind   AS ENUM ('shift_change','authority_transfer');

-- =====================================================================
-- Identity & RBAC
-- =====================================================================
CREATE TABLE users (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id   TEXT UNIQUE NOT NULL,
    full_name     TEXT NOT NULL,
    email         TEXT UNIQUE,
    phone         TEXT,
    password_hash TEXT,             -- web login (bcrypt)
    pin_hash      TEXT,             -- field PIN sign-off (bcrypt)
    biometric_key TEXT,             -- device public key for biometric sign-off
    active        BOOLEAN NOT NULL DEFAULT TRUE,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE roles (
    id   SERIAL PRIMARY KEY,
    name TEXT UNIQUE NOT NULL       -- permit_issuer, permit_receiver, isolation_officer,
);                                  -- fire_watch, gas_tester, supervisor, operations_head,
                                    -- facility_head, regional_om_head, worker, admin

CREATE TABLE user_roles (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_id INT  NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, role_id)
);

-- =====================================================================
-- Master Permit To Work
-- =====================================================================
CREATE TABLE permits (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    permit_number      TEXT UNIQUE NOT NULL,
    status             permit_status NOT NULL DEFAULT 'applied',

    -- Application details
    work_description   TEXT NOT NULL,
    equipment          TEXT,
    location           TEXT,
    permit_receiver_id UUID REFERENCES users(id),
    permit_issuer_id   UUID REFERENCES users(id),
    master_ptw_ref     TEXT,        -- linkage to a parent Master PTW
    outage_ref         TEXT,        -- linkage to an Outage

    -- Management of Change
    moc_required       BOOLEAN NOT NULL DEFAULT FALSE,
    moc_reference      TEXT,
    moc_description    TEXT,

    -- Validity window
    planned_start      TIMESTAMPTZ,
    planned_end        TIMESTAMPTZ,
    actual_start       TIMESTAMPTZ,
    actual_end         TIMESTAMPTZ,

    -- Clearance flags — when TRUE the matching sub-permit must exist
    req_loto           BOOLEAN NOT NULL DEFAULT FALSE,
    req_heights        BOOLEAN NOT NULL DEFAULT FALSE,
    req_lifting        BOOLEAN NOT NULL DEFAULT FALSE,
    req_excavation     BOOLEAN NOT NULL DEFAULT FALSE,
    req_hot_work       BOOLEAN NOT NULL DEFAULT FALSE,
    req_confined_space BOOLEAN NOT NULL DEFAULT FALSE,
    req_water          BOOLEAN NOT NULL DEFAULT FALSE,

    -- Worksite turnover / closeout / restoration
    turnover_notes     TEXT,
    closeout_notes     TEXT,
    restored_ready     BOOLEAN NOT NULL DEFAULT FALSE,

    created_by         UUID REFERENCES users(id),
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_permits_status ON permits(status);
CREATE INDEX idx_permits_window ON permits(planned_start, planned_end);

CREATE TABLE permit_status_history (
    id          BIGSERIAL PRIMARY KEY,
    permit_id   UUID NOT NULL REFERENCES permits(id) ON DELETE CASCADE,
    from_status permit_status,
    to_status   permit_status NOT NULL,
    reason      TEXT,                       -- e.g. "minor incident", "scope change"
    changed_by  UUID REFERENCES users(id),
    changed_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_status_hist_permit ON permit_status_history(permit_id);

-- Work-extension requests against a permit
CREATE TABLE work_extensions (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    permit_id     UUID NOT NULL REFERENCES permits(id) ON DELETE CASCADE,
    new_end       TIMESTAMPTZ NOT NULL,
    reason        TEXT,
    requested_by  UUID REFERENCES users(id),
    approved_by   UUID REFERENCES users(id),
    approved_at   TIMESTAMPTZ,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- =====================================================================
-- Gas testing requirements (limits captured on the Master PTW)
-- Defaults reflect the form: LEL 0%, CO 0ppm, O2 19.5–23.5%, H2S 0ppm
-- =====================================================================
CREATE TABLE gas_test_requirements (
    permit_id    UUID PRIMARY KEY REFERENCES permits(id) ON DELETE CASCADE,
    required     BOOLEAN NOT NULL DEFAULT FALSE,
    lel_max      NUMERIC NOT NULL DEFAULT 0,      -- % LEL
    co_max       NUMERIC NOT NULL DEFAULT 0,      -- ppm
    o2_min       NUMERIC NOT NULL DEFAULT 19.5,   -- %
    o2_max       NUMERIC NOT NULL DEFAULT 23.5,   -- %
    h2s_max      NUMERIC NOT NULL DEFAULT 0,      -- ppm
    interval_min INT NOT NULL DEFAULT 60          -- re-test frequency, minutes
);

-- =====================================================================
-- Clearance: Energy Isolation (LOTO)
-- =====================================================================
CREATE TABLE clearance_loto (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    permit_id   UUID NOT NULL REFERENCES permits(id) ON DELETE CASCADE,
    isolation_officer_id UUID REFERENCES users(id),
    sanction_to_test     BOOLEAN NOT NULL DEFAULT FALSE,
    sanction_approved_by UUID REFERENCES users(id),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (permit_id)
);

CREATE TABLE loto_isolation_points (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clearance_id     UUID NOT NULL REFERENCES clearance_loto(id) ON DELETE CASCADE,
    isolation_type   isolation_type NOT NULL,     -- mechanical / electrical registry
    description      TEXT,
    pid_ref          TEXT,                         -- P&ID reference
    lock_number      TEXT,
    tag_number       TEXT,
    initial_position TEXT,                         -- e.g. "Open", "Energised"
    isolated_position TEXT,                        -- e.g. "Closed/Locked"
    zero_energy_tested BOOLEAN NOT NULL DEFAULT FALSE,
    tested_by        UUID REFERENCES users(id),
    tested_at        TIMESTAMPTZ
);
CREATE INDEX idx_loto_points_clear ON loto_isolation_points(clearance_id);
CREATE INDEX idx_loto_lock ON loto_isolation_points(lock_number);  -- QR scan lookup

-- Breaking Isolation Lock Authorization (lost / damaged key)
CREATE TABLE loto_break_authorizations (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    isolation_point_id UUID NOT NULL REFERENCES loto_isolation_points(id) ON DELETE CASCADE,
    reason           TEXT NOT NULL,                -- lost / damaged key, etc.
    requested_by     UUID REFERENCES users(id),
    facility_head_id UUID REFERENCES users(id),    -- mandatory approver
    approved_at      TIMESTAMPTZ,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- =====================================================================
-- Clearance: Confined Space Entry
-- =====================================================================
CREATE TABLE clearance_confined_space (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    permit_id             UUID NOT NULL REFERENCES permits(id) ON DELETE CASCADE,
    space_description     TEXT,
    rescue_plan_url       TEXT NOT NULL,           -- mandatory Emergency Rescue Plan
    rescue_team_contact   TEXT,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (permit_id)
);

CREATE TABLE confined_space_log (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clearance_id UUID NOT NULL REFERENCES clearance_confined_space(id) ON DELETE CASCADE,
    person_id    UUID REFERENCES users(id),
    person_name  TEXT NOT NULL,                    -- supports non-system contractors
    person_role  person_role NOT NULL,            -- entrant / attendant
    time_in      TIMESTAMPTZ,
    time_out     TIMESTAMPTZ,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_cs_log_clear ON confined_space_log(clearance_id);

-- =====================================================================
-- Clearance: Hot Work
-- =====================================================================
CREATE TABLE clearance_hot_work (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    permit_id          UUID NOT NULL REFERENCES permits(id) ON DELETE CASCADE,
    fire_extinguisher  BOOLEAN NOT NULL DEFAULT FALSE,  -- mandatory
    gas_monitoring     BOOLEAN NOT NULL DEFAULT FALSE,  -- mandatory
    fire_watch_present BOOLEAN NOT NULL DEFAULT FALSE,  -- mandatory
    fire_watch_id      UUID REFERENCES users(id),
    fire_watch_start   TIMESTAMPTZ,
    fire_watch_end     TIMESTAMPTZ,                     -- duration tracked
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (permit_id),
    CONSTRAINT hot_work_mandatory CHECK (fire_extinguisher AND gas_monitoring AND fire_watch_present)
);

-- =====================================================================
-- Clearance: Lifting
-- =====================================================================
CREATE TABLE clearance_lifting (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    permit_id        UUID NOT NULL REFERENCES permits(id) ON DELETE CASCADE,
    is_critical      BOOLEAN NOT NULL DEFAULT FALSE,
    lifting_plan_url TEXT,                            -- required when is_critical
    crane_swl_kg     NUMERIC,                         -- Safe Working Load
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (permit_id),
    CONSTRAINT critical_needs_plan CHECK (NOT is_critical OR lifting_plan_url IS NOT NULL)
);

CREATE TABLE lifting_certificates (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clearance_id  UUID NOT NULL REFERENCES clearance_lifting(id) ON DELETE CASCADE,
    person_name   TEXT NOT NULL,
    person_role   TEXT NOT NULL,                      -- operator / rigger
    tesda_cert_no TEXT NOT NULL,                      -- TESDA certificate
    cert_expiry   DATE
);

-- =====================================================================
-- Clearance: Working at Heights & Scaffolding
-- =====================================================================
CREATE TABLE clearance_heights (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    permit_id            UUID NOT NULL REFERENCES permits(id) ON DELETE CASCADE,
    scaffold_tag         scaffold_tag,               -- red = unsafe, green = safe
    scaffold_tag_number  TEXT,                        -- QR scan lookup
    powerline_clearance_m NUMERIC,                    -- must be >= 3 m
    base_width_ratio     NUMERIC,                      -- must be >= 4 (4:1)
    checklist            JSONB NOT NULL DEFAULT '{}',  -- strict checklist items
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (permit_id),
    CONSTRAINT min_powerline_clearance CHECK (powerline_clearance_m IS NULL OR powerline_clearance_m >= 3),
    CONSTRAINT min_base_ratio CHECK (base_width_ratio IS NULL OR base_width_ratio >= 4)
);
CREATE INDEX idx_heights_tag ON clearance_heights(scaffold_tag_number);

-- =====================================================================
-- Clearance: Work Under / Over Water
-- =====================================================================
CREATE TABLE clearance_water (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    permit_id           UUID NOT NULL REFERENCES permits(id) ON DELETE CASCADE,
    marine_traffic_ctrl BOOLEAN NOT NULL DEFAULT FALSE,
    pollution_ctrl      BOOLEAN NOT NULL DEFAULT FALSE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (permit_id)
);

CREATE TABLE diver_logs (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clearance_id UUID NOT NULL REFERENCES clearance_water(id) ON DELETE CASCADE,
    diver_name   TEXT NOT NULL,
    time_in      TIMESTAMPTZ,
    time_out     TIMESTAMPTZ,
    max_depth_m  NUMERIC
);

CREATE TABLE workboat_inspections (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    clearance_id    UUID NOT NULL REFERENCES clearance_water(id) ON DELETE CASCADE,
    workboat_id     TEXT,                             -- QR scan lookup
    engine_condition TEXT,
    life_rings_ok   BOOLEAN NOT NULL DEFAULT FALSE,
    auxiliary_fuel_ok BOOLEAN NOT NULL DEFAULT FALSE,
    checklist       JSONB NOT NULL DEFAULT '{}',
    inspected_by    UUID REFERENCES users(id),
    inspected_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_workboat_id ON workboat_inspections(workboat_id);

-- =====================================================================
-- Task Risk Assessment (5x5 matrix, auto-routed)
-- =====================================================================
CREATE TABLE task_risk_assessments (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    permit_id            UUID NOT NULL REFERENCES permits(id) ON DELETE CASCADE,
    hazard               TEXT NOT NULL,
    control_measures     TEXT,
    -- Inherent risk
    probability          INT NOT NULL CHECK (probability BETWEEN 1 AND 5),
    severity             INT NOT NULL CHECK (severity   BETWEEN 1 AND 5),
    inherent_score       INT GENERATED ALWAYS AS (probability * severity) STORED,
    -- Residual risk (after controls) — drives routing
    residual_probability INT NOT NULL CHECK (residual_probability BETWEEN 1 AND 5),
    residual_severity    INT NOT NULL CHECK (residual_severity   BETWEEN 1 AND 5),
    residual_score       INT GENERATED ALWAYS AS (residual_probability * residual_severity) STORED,
    risk_level           risk_level NOT NULL,
    required_role        TEXT NOT NULL,               -- supervisor / operations_head / ...
    approver_id          UUID REFERENCES users(id),
    approved_at          TIMESTAMPTZ,
    submitted_by         UUID REFERENCES users(id),
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_tra_permit ON task_risk_assessments(permit_id);

-- =====================================================================
-- Take 5 & Toolbox Talk (daily logs + worker commitment signatures)
-- =====================================================================
CREATE TABLE take5_toolbox_logs (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    permit_id    UUID NOT NULL REFERENCES permits(id) ON DELETE CASCADE,
    kind         log_kind NOT NULL,
    phase        shift_phase NOT NULL,
    -- hazard mitigation discussion: { "fire": "...", "fall": "...", "chemicals": "..." }
    discussion   JSONB NOT NULL DEFAULT '{}',
    led_by       UUID REFERENCES users(id),
    log_date     DATE NOT NULL DEFAULT CURRENT_DATE,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_take5_permit_date ON take5_toolbox_logs(permit_id, log_date);

CREATE TABLE take5_signatures (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    log_id               UUID NOT NULL REFERENCES take5_toolbox_logs(id) ON DELETE CASCADE,
    worker_id            UUID REFERENCES users(id),
    worker_name          TEXT NOT NULL,
    commitment_confirmed BOOLEAN NOT NULL DEFAULT FALSE,  -- "Commitment to Working Safely"
    signed_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- =====================================================================
-- Gas Monitoring Log (periodic readings)
-- =====================================================================
CREATE TABLE gas_monitoring_logs (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    permit_id    UUID NOT NULL REFERENCES permits(id) ON DELETE CASCADE,
    lel          NUMERIC,        -- % LEL
    co           NUMERIC,        -- ppm
    o2           NUMERIC,        -- %
    h2s          NUMERIC,        -- ppm
    within_limits BOOLEAN,       -- evaluated against gas_test_requirements
    logged_by    UUID REFERENCES users(id),
    logged_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    next_due_at  TIMESTAMPTZ     -- drives the "gas test due" notification
);
CREATE INDEX idx_gas_log_permit ON gas_monitoring_logs(permit_id, logged_at);

-- =====================================================================
-- PTW Transfer (shift change / authority transfer)
-- =====================================================================
CREATE TABLE ptw_transfers (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    permit_id     UUID NOT NULL REFERENCES permits(id) ON DELETE CASCADE,
    kind          transfer_kind NOT NULL,
    from_user_id  UUID REFERENCES users(id),
    to_user_id    UUID REFERENCES users(id),
    notes         TEXT,
    transferred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    accepted_at   TIMESTAMPTZ
);

-- =====================================================================
-- Media attachments (polymorphic) & E-signatures
-- =====================================================================
CREATE TABLE media_attachments (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entity_type TEXT NOT NULL,        -- 'permit','loto_isolation_point','clearance_heights',...
    entity_id   UUID NOT NULL,
    url         TEXT NOT NULL,
    context     TEXT,                 -- 'zero_energy_test','scaffold','turnover',...
    caption     TEXT,
    geo_lat     NUMERIC,
    geo_lng     NUMERIC,
    uploaded_by UUID REFERENCES users(id),
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_media_entity ON media_attachments(entity_type, entity_id);

CREATE TABLE esignatures (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entity_type TEXT NOT NULL,        -- what is being signed
    entity_id   UUID NOT NULL,
    signer_id   UUID NOT NULL REFERENCES users(id),
    method      sign_method NOT NULL,
    meaning     TEXT,                 -- 'approval','sanction_to_test','acceptance',...
    signed_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_esign_entity ON esignatures(entity_type, entity_id);

-- =====================================================================
-- Notifications / alerts
-- =====================================================================
CREATE TABLE notifications (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type        TEXT NOT NULL,        -- 'gas_test_due','permit_expiry','tra_high','loto_cut'
    message     TEXT NOT NULL,
    entity_type TEXT,
    entity_id   UUID,
    due_at      TIMESTAMPTZ,
    sent        BOOLEAN NOT NULL DEFAULT FALSE,
    read        BOOLEAN NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_notif_user ON notifications(user_id, read);
CREATE INDEX idx_notif_due ON notifications(due_at) WHERE sent = FALSE;
