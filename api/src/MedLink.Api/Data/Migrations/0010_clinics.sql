-- MEDLINK migration 0010: the clinic registry for patient records (owner's decision, 2026-12-09). Every clinic keeps
-- its patients' records in its OWN free Supabase project and its OWN Google Drive; this database only knows where
-- they are and holds the (encrypted) OAuth grants the company uses to set them up, update them and give support.
-- No patient data is ever stored here.

CREATE TABLE clinics (
  id               text PRIMARY KEY,
  name             text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  owner_name       text NULL CHECK (owner_name IS NULL OR length(owner_name) BETWEEN 1 AND 120),
  phone            text NULL CHECK (phone IS NULL OR phone ~ '^\+?[0-9]{6,15}$'),
  email            text NULL CHECK (email IS NULL OR (length(email) BETWEEN 3 AND 254 AND email LIKE '%@%')),
  -- The clinic's Supabase project, created by MEDLINK inside the clinic's own Supabase account.
  supabase_org     text NULL CHECK (supabase_org IS NULL OR supabase_org ~ '^[A-Za-z0-9_-]{1,64}$'),
  supabase_ref     text NULL UNIQUE CHECK (supabase_ref IS NULL OR supabase_ref ~ '^[a-z]{20}$'),
  supabase_region  text NULL CHECK (supabase_region IS NULL OR supabase_region ~ '^[a-z]{2}-[a-z]+-[0-9]$'),
  -- Last status Supabase reported (ACTIVE_HEALTHY, COMING_UP, INACTIVE, ...), and the clinic schema version applied.
  supabase_status  text NULL CHECK (supabase_status IS NULL OR supabase_status ~ '^[A-Z_]{1,32}$'),
  schema_version   integer NOT NULL DEFAULT 0 CHECK (schema_version >= 0),
  -- The MEDLINK folder in the clinic's Google Drive, and the account's usage as Google reported it.
  drive_folder_id  text NULL CHECK (drive_folder_id IS NULL OR drive_folder_id ~ '^[A-Za-z0-9_-]{1,128}$'),
  drive_email      text NULL CHECK (drive_email IS NULL OR length(drive_email) <= 254),
  drive_used_bytes bigint NULL,
  drive_limit_bytes bigint NULL,
  -- The last check (manual or daily) and the error code it ended with, if any (codes only, never response bodies).
  checked_at       timestamptz NULL,
  last_error       text NULL CHECK (last_error IS NULL OR last_error ~ '^[A-Z0-9_]{1,64}$'),
  alerted_at       timestamptz NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  created_by       text NULL REFERENCES users (id)
);
CREATE INDEX clinics_created ON clinics (created_at DESC);

-- AES-256-GCM blobs (see src/clinics/store.ts): the Supabase and Google OAuth grants and the project's database password.
CREATE TABLE clinic_secrets (
  clinic_id  text NOT NULL REFERENCES clinics (id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('supabase_oauth', 'google_oauth', 'db_password')),
  blob       bytea NOT NULL CHECK (octet_length(blob) BETWEEN 29 AND 16384),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (clinic_id, kind)
);

-- One pending OAuth authorization: the state's SHA-256 (the state itself only travels in the link) and the PKCE
-- verifier, encrypted. Single use, 30 minutes.
CREATE TABLE clinic_oauth_states (
  state_hash   bytea PRIMARY KEY CHECK (octet_length(state_hash) = 32),
  clinic_id    text NOT NULL REFERENCES clinics (id) ON DELETE CASCADE,
  provider     text NOT NULL CHECK (provider IN ('supabase', 'google')),
  verifier_enc bytea NOT NULL,
  created_by   text NULL REFERENCES users (id),
  expires_at   timestamptz NOT NULL,
  used_at      timestamptz NULL
);
CREATE INDEX clinic_oauth_states_expiry ON clinic_oauth_states (expires_at);

GRANT SELECT, INSERT, UPDATE, DELETE ON clinics, clinic_secrets, clinic_oauth_states TO medlink_app;
ALTER TABLE clinics ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinic_secrets ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinic_oauth_states ENABLE ROW LEVEL SECURITY;

-- The company console manages clinics; the system scope serves the OAuth callbacks and the daily check.
-- Hospital sessions see nothing.
CREATE POLICY clinics_all ON clinics FOR ALL TO medlink_app
  USING (app_scope() IN ('company', 'system')) WITH CHECK (app_scope() IN ('company', 'system'));
CREATE POLICY clinic_secrets_all ON clinic_secrets FOR ALL TO medlink_app
  USING (app_scope() IN ('company', 'system')) WITH CHECK (app_scope() IN ('company', 'system'));
CREATE POLICY clinic_oauth_states_all ON clinic_oauth_states FOR ALL TO medlink_app
  USING (app_scope() IN ('company', 'system')) WITH CHECK (app_scope() IN ('company', 'system'));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON clinics, clinic_secrets, clinic_oauth_states FROM anon, authenticated;
  END IF;
END $$;
