-- MEDLINK migration 0011: accounts for the clinic panel (clinic records, phase 2). Clinic staff sign in to MEDLINK like
-- everyone else (password + mandatory TOTP, one-time links); this database keeps only their account and role. The
-- patients' records stay in each clinic's own Supabase project.

-- ---------------------------------------------------------------- clinic users
ALTER TABLE users ADD COLUMN clinic_id text NULL REFERENCES clinics (id);
-- The name the clinic shows for its staff (on prescriptions, in the team list). Clinic users only.
ALTER TABLE users ADD COLUMN display_name text NULL CHECK (display_name IS NULL OR length(btrim(display_name)) BETWEEN 2 AND 120);
CREATE INDEX users_clinic ON users (clinic_id);

ALTER TABLE users DROP CONSTRAINT users_scope_check;
ALTER TABLE users ADD CONSTRAINT users_scope_check CHECK (scope IN ('company', 'hospital', 'clinic'));
-- The old rule "company ⇔ no hospital" becomes: exactly the tenant column of the scope is set.
DO $$
DECLARE c text;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint
           WHERE conrelid = 'users'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%hospital_id IS NULL%'
  LOOP
    EXECUTE format('ALTER TABLE users DROP CONSTRAINT %I', c);
  END LOOP;
END $$;
ALTER TABLE users ADD CONSTRAINT users_tenant_check CHECK (
  (scope = 'company' AND hospital_id IS NULL AND clinic_id IS NULL) OR
  (scope = 'hospital' AND hospital_id IS NOT NULL AND clinic_id IS NULL) OR
  (scope = 'clinic' AND clinic_id IS NOT NULL AND hospital_id IS NULL));
ALTER TABLE users ADD CONSTRAINT users_display_name_scope CHECK (display_name IS NULL OR scope = 'clinic');

ALTER TABLE user_roles DROP CONSTRAINT user_roles_role_check;
ALTER TABLE user_roles ADD CONSTRAINT user_roles_role_check
  CHECK (role IN ('owner', 'support', 'viewer', 'hosp_admin', 'reception', 'scanner', 'doctor',
                  'clinic_manager', 'clinic_doctor', 'clinic_reception'));

CREATE OR REPLACE FUNCTION user_roles_scope_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE s text; expected text;
BEGIN
  SELECT scope INTO s FROM users WHERE id = NEW.user_id;
  expected := CASE WHEN NEW.role IN ('owner', 'support', 'viewer') THEN 'company'
                   WHEN NEW.role LIKE 'clinic\_%' THEN 'clinic'
                   ELSE 'hospital' END;
  IF s IS DISTINCT FROM expected THEN
    RAISE EXCEPTION 'role % does not match user scope %', NEW.role, s USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;

-- ---------------------------------------------------------------- RLS: the "clinic" scope
-- app.clinic_id is set from the server-side session, like app.hospital_id.
CREATE FUNCTION app_clinic_id() RETURNS text LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('app.clinic_id', true), '') $$;
GRANT EXECUTE ON FUNCTION app_clinic_id() TO medlink_app;

DROP POLICY users_tenant ON users;
CREATE POLICY users_tenant ON users TO medlink_app
  USING (app_is_global() OR (app_scope() = 'hospital' AND hospital_id = app_hospital_id())
         OR (app_scope() = 'clinic' AND clinic_id = app_clinic_id()))
  WITH CHECK (app_is_global() OR (app_scope() = 'hospital' AND hospital_id = app_hospital_id())
              OR (app_scope() = 'clinic' AND clinic_id = app_clinic_id()));

-- A clinic session reads its own clinic's row (name, server address); changes stay with the company.
CREATE POLICY clinics_own ON clinics FOR SELECT TO medlink_app
  USING (app_scope() = 'clinic' AND id = app_clinic_id());

-- Clinic team changes are audited here without a hospital; the entries stay readable by the company only.
DROP POLICY audit_log_write ON audit_log;
CREATE POLICY audit_log_write ON audit_log FOR INSERT TO medlink_app
  WITH CHECK (app_is_global() OR (app_scope() = 'hospital' AND hospital_id = app_hospital_id())
              OR (app_scope() = 'clinic' AND hospital_id IS NULL));

-- ---------------------------------------------------------------- the clinic database's address
-- Supavisor (pooler) host of the clinic's project, read from the Management API at each check. The API connects there
-- as postgres.<ref> with the password kept in clinic_secrets.
ALTER TABLE clinics ADD COLUMN db_host text NULL CHECK (db_host IS NULL OR db_host ~ '^[a-z0-9.-]{1,120}\.supabase\.(com|co)$');
