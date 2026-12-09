// The database schema MEDLINK keeps in every clinic's own Supabase project, as numbered migrations. The company's
// API applies the missing ones through the Management API when a clinic is set up and at every check, so all clinics
// end on the same version. A migration is never edited once released: add a new one.
//
// Everything lives in the "medlink" schema, which Supabase's REST roles (anon, authenticated) cannot reach: clinic
// data is only read and written through MEDLINK's API.

export interface ClinicMigration {
  version: number;
  sql: string;
}

export const ClinicMigrations: ClinicMigration[] = [
  {
    version: 1,
    sql: `
CREATE TABLE medlink.meta (
  key        text PRIMARY KEY CHECK (key ~ '^[a-z_]{1,40}$'),
  value      text NOT NULL CHECK (length(value) <= 400),
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON SCHEMA medlink FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON SCHEMA medlink FROM anon, authenticated';
    EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA medlink FROM anon, authenticated';
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA medlink REVOKE ALL ON TABLES FROM anon, authenticated';
  END IF;
END $$;
`,
  },
];

export const CurrentClinicSchema = ClinicMigrations.at(-1)!.version;

/** Creates the bookkeeping table if needed and reads the version. Safe to run any number of times. */
export const BootstrapSql = `
CREATE SCHEMA IF NOT EXISTS medlink;
CREATE TABLE IF NOT EXISTS medlink.schema_migrations (
  version    integer PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);`;

export const VersionSql = `SELECT coalesce(max(version), 0)::int AS version FROM medlink.schema_migrations`;

/**
 * One migration and its bookkeeping row in one request: the statements of a single request run in one implicit
 * transaction, so a failed migration leaves nothing half done. The clinic id is checked by the caller (cln_ + ULID).
 */
export function migrationSql(m: ClinicMigration, clinicId: string): string {
  if (!/^cln_[0-9A-Z]{26}$/.test(clinicId)) throw new Error("bad clinic id");
  const meta = m.version === 1
    ? `\nINSERT INTO medlink.meta (key, value) VALUES ('clinic_id', '${clinicId}') ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = now();`
    : "";
  return `${m.sql}${meta}\nINSERT INTO medlink.schema_migrations (version) VALUES (${m.version});`;
}
