// Clinic set-up and checks. The company database keeps only where each clinic's server and Drive folder are, and the
// clinic's OAuth grants and database password, encrypted (AES-256-GCM, key derived from TOTP_ENC_KEY with its own label).
import type { OAuthClient } from "../config.ts";
import { audit, Scopes, type Tx } from "../db.ts";
import type { AppDeps } from "../http.ts";
import { base64Url, decryptSecret, encryptSecret, newToken, randomBytes, tokenHash } from "../security.ts";
import { Google, pkceChallenge, ProviderError, Supabase, type Tokens } from "./providers.ts";
import { BootstrapSql, ClinicMigrations, CurrentClinicSchema, migrationSql, VersionSql } from "./schema.ts";
import { ClinicUnavailable, pingClinic } from "./connection.ts";

export type Provider = "supabase" | "google";
export type SecretKind = "supabase_oauth" | "google_oauth" | "db_password";

export const StateTtlMs = 30 * 60_000;
/** Refresh an access token this long before it runs out. */
const RefreshMarginMs = 120_000;

const http = (d: AppDeps) => d.http ?? fetch;
const te = new TextEncoder();
const td = new TextDecoder();

export interface ClinicRow {
  id: string;
  name: string;
  owner_name: string | null;
  phone: string | null;
  email: string | null;
  supabase_org: string | null;
  supabase_ref: string | null;
  supabase_region: string | null;
  supabase_status: string | null;
  schema_version: number;
  db_host: string | null;
  drive_folder_id: string | null;
  drive_email: string | null;
  drive_used_bytes: number | null;
  drive_limit_bytes: number | null;
  checked_at: Date | null;
  last_error: string | null;
  created_at: Date;
  has_supabase: boolean;
  has_google: boolean;
}

export const clinicSelect = (tx: Tx) => tx`
  SELECT c.id, c.name, c.owner_name, c.phone, c.email, c.supabase_org, c.supabase_ref, c.supabase_region, c.supabase_status,
         c.schema_version, c.db_host, c.drive_folder_id, c.drive_email, c.drive_used_bytes, c.drive_limit_bytes, c.checked_at, c.last_error,
         c.created_at,
         EXISTS (SELECT 1 FROM clinic_secrets s WHERE s.clinic_id = c.id AND s.kind = 'supabase_oauth') AS has_supabase,
         EXISTS (SELECT 1 FROM clinic_secrets s WHERE s.clinic_id = c.id AND s.kind = 'google_oauth') AS has_google
  FROM clinics c`;

export function clinicDto(r: ClinicRow) {
  const schemaReady = r.supabase_ref !== null && r.schema_version >= CurrentClinicSchema;
  return {
    id: r.id,
    name: r.name,
    ownerName: r.owner_name,
    phone: r.phone,
    email: r.email,
    createdAt: r.created_at.toISOString(),
    supabase: {
      connected: r.has_supabase,
      organization: r.supabase_org,
      ref: r.supabase_ref,
      region: r.supabase_region,
      status: r.supabase_status,
      schemaVersion: r.schema_version,
      schemaCurrent: CurrentClinicSchema,
      databaseLinked: r.db_host !== null,
      dashboardUrl: r.supabase_ref ? `https://supabase.com/dashboard/project/${r.supabase_ref}` : null,
    },
    drive: {
      connected: r.has_google,
      folderId: r.drive_folder_id,
      folderUrl: r.drive_folder_id ? `https://drive.google.com/drive/folders/${r.drive_folder_id}` : null,
      email: r.drive_email,
      usedBytes: r.drive_used_bytes,
      limitBytes: r.drive_limit_bytes,
    },
    checkedAt: r.checked_at?.toISOString() ?? null,
    lastError: r.last_error,
    ready: schemaReady && r.db_host !== null && r.drive_folder_id !== null && r.has_google && r.has_supabase && r.last_error === null,
  };
}

// ---------------------------------------------------------------- encrypted secrets
export async function putSecret(d: AppDeps, tx: Tx, clinicId: string, kind: SecretKind, value: unknown) {
  const blob = await encryptSecret(d.config.clinicSecretsKey, te.encode(JSON.stringify(value)));
  await tx`
    INSERT INTO clinic_secrets (clinic_id, kind, blob) VALUES (${clinicId}, ${kind}, ${blob})
    ON CONFLICT (clinic_id, kind) DO UPDATE SET blob = excluded.blob, updated_at = now()`;
}

export async function readSecret<T>(d: AppDeps, tx: Tx, clinicId: string, kind: SecretKind, lock: boolean): Promise<T | null> {
  const rows = lock
    ? await tx<{ blob: Uint8Array }[]>`SELECT blob FROM clinic_secrets WHERE clinic_id = ${clinicId} AND kind = ${kind} FOR UPDATE`
    : await tx<{ blob: Uint8Array }[]>`SELECT blob FROM clinic_secrets WHERE clinic_id = ${clinicId} AND kind = ${kind}`;
  if (rows.length === 0) return null;
  try {
    return JSON.parse(td.decode(await decryptSecret(d.config.clinicSecretsKey, rows[0].blob))) as T;
  } catch {
    // Encrypted with another key (TOTP_ENC_KEY was replaced): the clinic must be connected again.
    throw new ProviderError("SECRET_UNREADABLE");
  }
}

function client(d: AppDeps, p: Provider): OAuthClient {
  const c = p === "supabase" ? d.config.supabaseOauth : d.config.googleOauth;
  if (!c || !d.config.apiPublicUrl) throw new ProviderError("NOT_CONFIGURED");
  return c;
}

export const callbackUrl = (d: AppDeps, p: Provider) => `${d.config.apiPublicUrl}/public/oauth/${p}`;

/**
 * A valid access token for the clinic, refreshed (and the new grant stored) when it is about to run out. The row lock
 * makes concurrent refreshes wait for each other, so a rotated refresh token is never used twice.
 */
export async function accessToken(d: AppDeps, clinicId: string, p: Provider): Promise<string> {
  const c = client(d, p);
  const kind: SecretKind = p === "supabase" ? "supabase_oauth" : "google_oauth";
  return await d.db.run(Scopes.system, async (tx) => {
    const t = await readSecret<Tokens>(d, tx, clinicId, kind, true);
    if (!t) throw new ProviderError(p === "supabase" ? "SUPABASE_NOT_CONNECTED" : "GOOGLE_NOT_CONNECTED");
    const now = d.now().getTime();
    if (t.expiresAt - RefreshMarginMs > now) return t.access;
    const fresh = await (p === "supabase" ? Supabase : Google).refresh(http(d), c, t.refresh, now);
    await putSecret(d, tx, clinicId, kind, fresh);
    return fresh.access;
  });
}

// ---------------------------------------------------------------- connecting (OAuth with PKCE)
export async function startConnect(d: AppDeps, clinicId: string, p: Provider, userId: string): Promise<string> {
  const c = client(d, p);
  const state = newToken();
  const verifier = newToken() + newToken();
  await d.db.run(Scopes.company, async (tx) => {
    await tx`DELETE FROM clinic_oauth_states WHERE expires_at < ${new Date(d.now().getTime() - 86400_000)}`;
    await tx`
      INSERT INTO clinic_oauth_states (state_hash, clinic_id, provider, verifier_enc, created_by, expires_at)
      VALUES (${await tokenHash(state)}, ${clinicId}, ${p}, ${await encryptSecret(d.config.clinicSecretsKey, te.encode(verifier))},
              ${userId}, ${new Date(d.now().getTime() + StateTtlMs)})`;
  });
  const challenge = await pkceChallenge(verifier);
  return (p === "supabase" ? Supabase : Google).authorizeUrl(c, callbackUrl(d, p), state, challenge);
}

export interface CallbackResult {
  ok: boolean;
  code: string;
  clinicName: string | null;
}

/** The OAuth callback: checks the single-use state, exchanges the code, stores the grant; for Google, makes the folder. */
export async function finishConnect(d: AppDeps, p: Provider, q: { state: string; code: string; error: string }): Promise<CallbackResult> {
  if (!q.state || q.state.length > 100) return { ok: false, code: "LINK_INVALID", clinicName: null };
  const claimed = await d.db.run(Scopes.system, async (tx) => {
    const [row] = await tx<{ clinic_id: string; verifier_enc: Uint8Array; created_by: string | null; name: string }[]>`
      UPDATE clinic_oauth_states s SET used_at = ${d.now()}
      FROM clinics c
      WHERE s.state_hash = ${await tokenHash(q.state)} AND s.provider = ${p} AND s.used_at IS NULL AND s.expires_at > ${d.now()}
        AND c.id = s.clinic_id
      RETURNING s.clinic_id, s.verifier_enc, s.created_by, c.name`;
    return row ?? null;
  });
  if (!claimed) return { ok: false, code: "LINK_INVALID", clinicName: null };
  if (q.error) return { ok: false, code: q.error === "access_denied" ? "CANCELLED" : "PROVIDER_ERROR", clinicName: claimed.name };
  if (!q.code || q.code.length > 2048) return { ok: false, code: "PROVIDER_ERROR", clinicName: claimed.name };
  try {
    const c = client(d, p);
    const verifier = td.decode(await decryptSecret(d.config.clinicSecretsKey, claimed.verifier_enc));
    const now = d.now().getTime();
    const tokens = await (p === "supabase" ? Supabase : Google).exchange(http(d), c, callbackUrl(d, p), q.code, verifier, now);
    await d.db.run(Scopes.system, async (tx) => {
      await putSecret(d, tx, claimed.clinic_id, p === "supabase" ? "supabase_oauth" : "google_oauth", tokens);
      await tx`UPDATE clinics SET updated_at = now() WHERE id = ${claimed.clinic_id}`;
      await audit(tx, claimed.created_by, null, "clinic_connect", claimed.clinic_id, { provider: p });
    });
    if (p === "google") await ensureDriveFolder(d, claimed.clinic_id, claimed.name, tokens.access);
    return { ok: true, code: "CONNECTED", clinicName: claimed.name };
  } catch (e) {
    if (e instanceof ProviderError) return { ok: false, code: e.code, clinicName: claimed.name };
    throw e;
  }
}

/** Reuses the clinic's MEDLINK folder if it is still there, otherwise makes one; records the account and its usage. */
async function ensureDriveFolder(d: AppDeps, clinicId: string, clinicName: string, token: string) {
  const f = http(d);
  const [cur] = await d.db.run(Scopes.system, (tx) => tx<{ drive_folder_id: string | null }[]>`SELECT drive_folder_id FROM clinics WHERE id = ${clinicId}`);
  let folder = cur?.drive_folder_id ?? null;
  if (folder === null || !await Google.folderAlive(f, token, folder)) folder = await Google.createFolder(f, token, `MEDLINK - ${clinicName}`.slice(0, 120));
  const about = await Google.about(f, token);
  await d.db.run(Scopes.system, (tx) => tx`
    UPDATE clinics SET drive_folder_id = ${folder}, drive_email = ${about.email}, drive_used_bytes = ${about.used},
           drive_limit_bytes = ${about.limit}, updated_at = now()
    WHERE id = ${clinicId}`);
}

// ---------------------------------------------------------------- the clinic's Supabase project
export async function createProject(d: AppDeps, clinicId: string, organization: string, region: string): Promise<string> {
  const token = await accessToken(d, clinicId, "supabase");
  // The password is stored before the project exists: the Management API cannot read it back later.
  const dbPass = base64Url(randomBytes(30));
  await d.db.run(Scopes.company, (tx) => putSecret(d, tx, clinicId, "db_password", dbPass));
  const name = `medlink-${clinicId.slice(-10).toLowerCase()}`;
  const p = await Supabase.createProject(http(d), token, { name, organization, region, dbPass });
  await d.db.run(Scopes.company, (tx) => tx`
    UPDATE clinics SET supabase_org = ${organization}, supabase_ref = ${p.ref}, supabase_region = ${region},
           supabase_status = ${p.status}, last_error = NULL, updated_at = now()
    WHERE id = ${clinicId}`);
  return p.ref;
}

/** Applies the clinic schema migrations the clinic's database does not have yet. Returns the version it ends on. */
export async function migrateClinic(d: AppDeps, clinicId: string, ref: string, token: string): Promise<number> {
  const f = http(d);
  await Supabase.query(f, token, ref, BootstrapSql);
  const rows = await Supabase.query(f, token, ref, VersionSql);
  let version = Number(rows[0]?.version ?? NaN);
  if (!Number.isInteger(version) || version < 0) throw new ProviderError("SCHEMA_UNREADABLE");
  for (const m of ClinicMigrations.filter((m) => m.version > version)) {
    try {
      await Supabase.query(f, token, ref, migrationSql(m, clinicId));
    } catch (e) {
      if (e instanceof ProviderError && e.code === "SUPABASE_FAILED") throw new ProviderError("SCHEMA_FAILED");
      throw e;
    }
    version = m.version;
    await d.db.run(Scopes.system, async (tx) => {
      await tx`UPDATE clinics SET schema_version = ${version}, updated_at = now() WHERE id = ${clinicId}`;
      await audit(tx, null, null, "clinic_schema", clinicId, { version });
    });
  }
  return version;
}

/**
 * Checks one clinic and records what it found: the project's state (a paused project is restored), the schema
 * (missing migrations are applied, which also counts as activity), and the Drive folder and usage.
 * Returns the first error code, or null.
 */
export async function checkClinic(d: AppDeps, clinicId: string): Promise<string | null> {
  const [c] = await d.db.run(Scopes.system, (tx) => tx<ClinicRow[]>`${clinicSelect(tx)} WHERE c.id = ${clinicId}`);
  if (!c) return null;
  const f = http(d);
  const errors: string[] = [];
  const fields: Record<string, unknown> = {};
  const attempt = async (work: () => Promise<void>) => {
    try {
      await work();
    } catch (e) {
      if (!(e instanceof ProviderError)) throw e;
      errors.push(e.code);
    }
  };
  if (c.has_supabase && c.supabase_ref) {
    const ref = c.supabase_ref;
    await attempt(async () => {
      const token = await accessToken(d, clinicId, "supabase");
      let { status } = await Supabase.project(f, token, ref);
      if (status === "INACTIVE") {
        await Supabase.restore(f, token, ref);
        status = "RESTORING";
      }
      fields.supabase_status = status;
      if (status === "ACTIVE_HEALTHY") {
        fields.schema_version = await migrateClinic(d, clinicId, ref, token);
        // Where the clinic panel connects, then a real connection with the stored password.
        const host = await Supabase.poolerHost(f, token, ref);
        await d.db.run(Scopes.system, (tx) => tx`UPDATE clinics SET db_host = ${host} WHERE id = ${clinicId}`);
        try {
          await pingClinic(d, clinicId);
        } catch (e) {
          if (e instanceof ClinicUnavailable) throw new ProviderError(e.code);
          throw e;
        }
      } else if (["INIT_FAILED", "REMOVED", "RESTORE_FAILED", "PAUSE_FAILED"].includes(status)) errors.push("SUPABASE_" + status);
    });
  }
  if (c.has_google) {
    await attempt(async () => {
      const token = await accessToken(d, clinicId, "google");
      if (c.drive_folder_id === null || !await Google.folderAlive(f, token, c.drive_folder_id)) throw new ProviderError("DRIVE_FOLDER_MISSING");
      const about = await Google.about(f, token);
      Object.assign(fields, { drive_email: about.email, drive_used_bytes: about.used, drive_limit_bytes: about.limit });
      if (about.limit !== null && about.used !== null && about.used > about.limit * 0.9) errors.push("DRIVE_ALMOST_FULL");
    });
  }
  const lastError = errors[0] ?? null;
  await d.db.run(Scopes.system, (tx) => tx`
    UPDATE clinics SET
      supabase_status = coalesce(${(fields.supabase_status as string) ?? null}, supabase_status),
      drive_email = coalesce(${(fields.drive_email as string) ?? null}, drive_email),
      drive_used_bytes = coalesce(${(fields.drive_used_bytes as number) ?? null}::bigint, drive_used_bytes),
      drive_limit_bytes = coalesce(${(fields.drive_limit_bytes as number) ?? null}::bigint, drive_limit_bytes),
      checked_at = ${d.now()}, last_error = ${lastError}
    WHERE id = ${clinicId}`);
  return lastError;
}

// ---------------------------------------------------------------- the scheduler's part
export const ClinicsPerTick = 5;
export const CheckEveryMs = 24 * 3600_000;

/**
 * Every scheduler tick checks up to five clinics that were not checked in the last 24 hours (claimed first, so two
 * ticks never take the same clinic). The daily check keeps the free projects from pausing for inactivity and applies
 * schema updates. Clinics with a problem are reported to the owner once a day.
 */
export async function clinicsTick(d: AppDeps, alertEmail: string): Promise<number> {
  const now = d.now();
  const due = await d.db.run(Scopes.system, (tx) => tx<{ id: string }[]>`
    UPDATE clinics SET checked_at = ${now}
    WHERE id IN (
      SELECT id FROM clinics
      WHERE (supabase_ref IS NOT NULL OR drive_folder_id IS NOT NULL)
        AND (checked_at IS NULL OR checked_at < ${new Date(now.getTime() - CheckEveryMs)})
      ORDER BY checked_at NULLS FIRST LIMIT ${ClinicsPerTick}
      FOR UPDATE SKIP LOCKED)
    RETURNING id`);
  for (const c of due) {
    try {
      await checkClinic(d, c.id);
    } catch (e) {
      console.error(JSON.stringify({ level: "error", msg: "clinic check failed", clinic: c.id, error: (e as Error)?.name }));
    }
  }
  const failing = await d.db.run(Scopes.system, (tx) => tx<{ id: string; name: string; last_error: string }[]>`
    UPDATE clinics SET alerted_at = ${now}
    WHERE last_error IS NOT NULL AND (alerted_at IS NULL OR alerted_at < ${new Date(now.getTime() - 86400_000)})
    RETURNING id, name, last_error`);
  if (failing.length > 0) {
    const lines = failing.map((c) => `- ${c.name} (${c.id}): ${c.last_error}`).join("\n");
    if (!alertEmail) {
      console.warn(JSON.stringify({ level: "warn", msg: "clinic alert not emailed: ALERT_EMAIL is not set", clinics: failing.length }));
    } else {
      await d.email.send({
        kind: "ops_alert",
        to: alertEmail,
        subject: "MEDLINK: clinic servers need attention",
        textBody: `تنبيه من MEDLINK: عيادات تحتاج إلى متابعة (افتح لوحة الشركة › العيادات):\nMEDLINK alert: clinics that need attention (Company console › Clinics):\n\n${lines}`,
      });
    }
  }
  return due.length;
}
