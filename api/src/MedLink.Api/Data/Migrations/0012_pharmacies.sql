-- MEDLINK migration 0012: pharmacies and electronic prescriptions (owner's decisions, 2026-12-15).
--
-- The company opens a pharmacy and its pharmacists' accounts (password + mandatory TOTP, own panel at
-- pharmacy.<domain>). A clinic picks the pharmacies it works with; when the doctor sends a prescription (after asking
-- the patient), a routing row is written here. The prescription itself (patient, medicines) stays in the clinic's own
-- database and is read from there when the pharmacy opens it: this database holds who sent which prescription number
-- to which pharmacy, and whether it was dispensed. No medical content is stored here.

-- ---------------------------------------------------------------- pharmacies
CREATE TABLE pharmacies (
  id          text PRIMARY KEY,
  name        text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  city        text NULL CHECK (city IS NULL OR length(btrim(city)) BETWEEN 1 AND 80),
  address     text NULL CHECK (address IS NULL OR length(address) <= 200),
  phone       text NULL CHECK (phone IS NULL OR phone ~ '^\+?[0-9]{6,15}$'),
  status      text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  created_by  text NULL REFERENCES users (id)
);
CREATE INDEX pharmacies_created ON pharmacies (created_at DESC);

-- ---------------------------------------------------------------- pharmacy accounts
ALTER TABLE users ADD COLUMN pharmacy_id text NULL REFERENCES pharmacies (id);
CREATE INDEX users_pharmacy ON users (pharmacy_id);

ALTER TABLE users DROP CONSTRAINT users_scope_check;
ALTER TABLE users ADD CONSTRAINT users_scope_check CHECK (scope IN ('company', 'hospital', 'clinic', 'pharmacy'));
ALTER TABLE users DROP CONSTRAINT users_tenant_check;
ALTER TABLE users ADD CONSTRAINT users_tenant_check CHECK (
  (scope = 'company' AND hospital_id IS NULL AND clinic_id IS NULL AND pharmacy_id IS NULL) OR
  (scope = 'hospital' AND hospital_id IS NOT NULL AND clinic_id IS NULL AND pharmacy_id IS NULL) OR
  (scope = 'clinic' AND clinic_id IS NOT NULL AND hospital_id IS NULL AND pharmacy_id IS NULL) OR
  (scope = 'pharmacy' AND pharmacy_id IS NOT NULL AND hospital_id IS NULL AND clinic_id IS NULL));
ALTER TABLE users DROP CONSTRAINT users_display_name_scope;
ALTER TABLE users ADD CONSTRAINT users_display_name_scope CHECK (display_name IS NULL OR scope IN ('clinic', 'pharmacy'));

ALTER TABLE user_roles DROP CONSTRAINT user_roles_role_check;
ALTER TABLE user_roles ADD CONSTRAINT user_roles_role_check
  CHECK (role IN ('owner', 'support', 'viewer', 'hosp_admin', 'reception', 'scanner', 'doctor',
                  'clinic_manager', 'clinic_doctor', 'clinic_reception', 'pharmacist'));

CREATE OR REPLACE FUNCTION user_roles_scope_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE s text; expected text;
BEGIN
  SELECT scope INTO s FROM users WHERE id = NEW.user_id;
  expected := CASE WHEN NEW.role IN ('owner', 'support', 'viewer') THEN 'company'
                   WHEN NEW.role LIKE 'clinic\_%' THEN 'clinic'
                   WHEN NEW.role = 'pharmacist' THEN 'pharmacy'
                   ELSE 'hospital' END;
  IF s IS DISTINCT FROM expected THEN
    RAISE EXCEPTION 'role % does not match user scope %', NEW.role, s USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;

-- ---------------------------------------------------------------- RLS: the "pharmacy" scope
-- app.pharmacy_id is set from the server-side session, like app.clinic_id.
CREATE FUNCTION app_pharmacy_id() RETURNS text LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('app.pharmacy_id', true), '') $$;
GRANT EXECUTE ON FUNCTION app_pharmacy_id() TO medlink_app;

DROP POLICY users_tenant ON users;
CREATE POLICY users_tenant ON users TO medlink_app
  USING (app_is_global() OR (app_scope() = 'hospital' AND hospital_id = app_hospital_id())
         OR (app_scope() = 'clinic' AND clinic_id = app_clinic_id())
         OR (app_scope() = 'pharmacy' AND pharmacy_id = app_pharmacy_id()))
  WITH CHECK (app_is_global() OR (app_scope() = 'hospital' AND hospital_id = app_hospital_id())
              OR (app_scope() = 'clinic' AND clinic_id = app_clinic_id())
              OR (app_scope() = 'pharmacy' AND pharmacy_id = app_pharmacy_id()));

DROP POLICY audit_log_write ON audit_log;
CREATE POLICY audit_log_write ON audit_log FOR INSERT TO medlink_app
  WITH CHECK (app_is_global() OR (app_scope() = 'hospital' AND hospital_id = app_hospital_id())
              OR (app_scope() IN ('clinic', 'pharmacy') AND hospital_id IS NULL));

-- ---------------------------------------------------------------- the pharmacies a clinic works with
CREATE TABLE clinic_pharmacies (
  clinic_id    text NOT NULL REFERENCES clinics (id) ON DELETE CASCADE,
  pharmacy_id  text NOT NULL REFERENCES pharmacies (id) ON DELETE CASCADE,
  added_by     text NULL REFERENCES users (id),
  added_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (clinic_id, pharmacy_id)
);
CREATE INDEX clinic_pharmacies_pharmacy ON clinic_pharmacies (pharmacy_id);

-- ---------------------------------------------------------------- prescriptions sent to a pharmacy
-- One row per sending. A prescription has at most one waiting row; sending it elsewhere cancels the earlier one.
-- dispensed_items: the item positions (1-based, as in the clinic's prescription) the pharmacy handed over.
CREATE TABLE rx_routes (
  id               text PRIMARY KEY,
  clinic_id        text NOT NULL REFERENCES clinics (id) ON DELETE CASCADE,
  rx_id            uuid NOT NULL,
  pharmacy_id      text NOT NULL REFERENCES pharmacies (id) ON DELETE CASCADE,
  status           text NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'dispensed', 'partial', 'cancelled')),
  sent_at          timestamptz NOT NULL DEFAULT now(),
  sent_by          text NULL REFERENCES users (id),
  -- The doctor confirmed the patient agreed to this pharmacy receiving the prescription.
  consent_at       timestamptz NOT NULL,
  dispensed_at     timestamptz NULL,
  dispensed_by     text NULL REFERENCES users (id),
  dispensed_by_name text NULL CHECK (dispensed_by_name IS NULL OR length(dispensed_by_name) <= 120),
  dispensed_items  smallint[] NULL,
  cancelled_at     timestamptz NULL,
  cancel_reason    text NULL CHECK (cancel_reason IS NULL OR cancel_reason IN ('voided', 'resent', 'withdrawn')),
  -- Wrong pickup codes typed for this prescription; after five only its QR code is accepted.
  code_failures    smallint NOT NULL DEFAULT 0 CHECK (code_failures >= 0),
  CHECK ((status IN ('dispensed', 'partial')) = (dispensed_at IS NOT NULL)),
  CHECK ((status = 'cancelled') = (cancelled_at IS NOT NULL))
);
CREATE UNIQUE INDEX rx_routes_waiting ON rx_routes (clinic_id, rx_id) WHERE status = 'sent';
CREATE INDEX rx_routes_rx ON rx_routes (clinic_id, rx_id, sent_at DESC);
CREATE INDEX rx_routes_pharmacy ON rx_routes (pharmacy_id, status, sent_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON pharmacies, clinic_pharmacies, rx_routes TO medlink_app;
ALTER TABLE pharmacies ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinic_pharmacies ENABLE ROW LEVEL SECURITY;
ALTER TABLE rx_routes ENABLE ROW LEVEL SECURITY;

-- The company manages pharmacies. A clinic sees the active ones (to choose from); a pharmacy sees its own row.
CREATE POLICY pharmacies_all ON pharmacies FOR ALL TO medlink_app
  USING (app_scope() IN ('company', 'system')) WITH CHECK (app_scope() IN ('company', 'system'));
CREATE POLICY pharmacies_clinic ON pharmacies FOR SELECT TO medlink_app
  USING (app_scope() = 'clinic' AND status = 'active');
CREATE POLICY pharmacies_own ON pharmacies FOR SELECT TO medlink_app
  USING (app_scope() = 'pharmacy' AND id = app_pharmacy_id());

CREATE POLICY clinic_pharmacies_all ON clinic_pharmacies FOR ALL TO medlink_app
  USING (app_scope() IN ('company', 'system')) WITH CHECK (app_scope() IN ('company', 'system'));
CREATE POLICY clinic_pharmacies_clinic ON clinic_pharmacies FOR ALL TO medlink_app
  USING (app_scope() = 'clinic' AND clinic_id = app_clinic_id()) WITH CHECK (app_scope() = 'clinic' AND clinic_id = app_clinic_id());

-- A clinic sees and changes its own sendings; a pharmacy those sent to it. The clinic's name is read in the
-- system scope (the pharmacy cannot list clinics).
CREATE POLICY rx_routes_all ON rx_routes FOR ALL TO medlink_app
  USING (app_scope() IN ('company', 'system')) WITH CHECK (app_scope() IN ('company', 'system'));
CREATE POLICY rx_routes_clinic ON rx_routes FOR ALL TO medlink_app
  USING (app_scope() = 'clinic' AND clinic_id = app_clinic_id()) WITH CHECK (app_scope() = 'clinic' AND clinic_id = app_clinic_id());
CREATE POLICY rx_routes_pharmacy_read ON rx_routes FOR SELECT TO medlink_app
  USING (app_scope() = 'pharmacy' AND pharmacy_id = app_pharmacy_id());
CREATE POLICY rx_routes_pharmacy_update ON rx_routes FOR UPDATE TO medlink_app
  USING (app_scope() = 'pharmacy' AND pharmacy_id = app_pharmacy_id()) WITH CHECK (app_scope() = 'pharmacy' AND pharmacy_id = app_pharmacy_id());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON pharmacies, clinic_pharmacies, rx_routes FROM anon, authenticated;
  END IF;
END $$;
