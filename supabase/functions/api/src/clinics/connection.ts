// The clinic panel's way into a clinic's own database: postgres.js through the project's Supavisor pooler
// (transaction mode, port 6543) as postgres.<ref>, with the password MEDLINK generated when it created the project.
// The Management API is only used for set-up and schema updates; everyday reads and writes go straight to the database.
import postgres from "postgres";
import { Scopes, type Sql } from "../db.ts";
import type { AppDeps } from "../http.ts";
import { CurrentClinicSchema } from "./schema.ts";
import { readSecret } from "./service.ts";

export interface ClinicDbInfo {
  clinicId: string;
  ref: string;
  host: string;
  password: string;
}

export type ClinicConnector = (info: ClinicDbInfo) => Sql;

/** Production connector. Tests pass their own (AppDeps.clinicConnector) to a local database. */
export const poolerConnector: ClinicConnector = (i) =>
  postgres({
    host: i.host,
    port: 6543,
    database: "postgres",
    username: `postgres.${i.ref}`,
    password: i.password,
    ssl: "require",
    prepare: false,
    max: 3,
    idle_timeout: 20,
    connect_timeout: 10,
    types: { int8: { to: 20, from: [20], serialize: (x: unknown) => String(x), parse: (x: string) => Number(x) } } as any,
    onnotice: () => {},
  });

export class ClinicUnavailable extends Error {
  constructor(readonly code: "CLINIC_NOT_READY" | "CLINIC_DB_UNREACHABLE") {
    super(code);
    this.name = "ClinicUnavailable";
  }
}

const pools = new Map<string, { key: string; sql: Sql }>();

/** Where the clinic's database is, from the registry (system scope: infrastructure, not the caller's data). */
async function info(d: AppDeps, clinicId: string, requireSchema: boolean): Promise<ClinicDbInfo> {
  return await d.db.run(Scopes.system, async (tx) => {
    const [c] = await tx<{ supabase_ref: string | null; db_host: string | null; schema_version: number }[]>`
      SELECT supabase_ref, db_host, schema_version FROM clinics WHERE id = ${clinicId}`;
    if (!c || !c.supabase_ref || !c.db_host || (requireSchema && c.schema_version < CurrentClinicSchema)) throw new ClinicUnavailable("CLINIC_NOT_READY");
    const password = await readSecret<string>(d, tx, clinicId, "db_password", false);
    if (!password) throw new ClinicUnavailable("CLINIC_NOT_READY");
    return { clinicId, ref: c.supabase_ref, host: c.db_host, password };
  });
}

/** A pooled connection to the clinic's database, reused for as long as its address and password stay the same. */
export async function clinicSql(d: AppDeps, clinicId: string, requireSchema = true): Promise<Sql> {
  const i = await info(d, clinicId, requireSchema);
  const key = `${i.ref}@${i.host}#${i.password}`;
  const cur = pools.get(clinicId);
  if (cur && cur.key === key) return cur.sql;
  if (cur) cur.sql.end({ timeout: 5 }).catch(() => {});
  const sql = (d.clinicConnector ?? poolerConnector)(i);
  pools.set(clinicId, { key, sql });
  return sql;
}

/** Runs work in one transaction on the clinic's database. Connection failures become CLINIC_DB_UNREACHABLE. */
export async function onClinic<T>(d: AppDeps, clinicId: string, work: (tx: postgres.TransactionSql<Record<string, unknown>>) => Promise<T>): Promise<T> {
  const sql = await clinicSql(d, clinicId);
  try {
    return await sql.begin(work) as T;
  } catch (e) {
    if (isConnectionError(e)) {
      console.warn(JSON.stringify({ level: "warn", msg: "clinic database unreachable", clinic: clinicId, code: (e as { code?: string })?.code ?? null }));
      pools.delete(clinicId);
      throw new ClinicUnavailable("CLINIC_DB_UNREACHABLE");
    }
    throw e;
  }
}

function isConnectionError(e: unknown): boolean {
  const code = (e as { code?: unknown })?.code;
  if (typeof code === "string") {
    // postgres.js connection codes, socket errors, and PostgreSQL's connection/auth classes (08, 28, 57P0x).
    if (/^(CONNECT_TIMEOUT|CONNECTION_|ECONN|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|EHOSTUNREACH)/.test(code)) return true;
    if (/^(08|28|57P0)/.test(code)) return true;
    // Supavisor reports an unknown tenant or a refused user with XX000 and a message, before any query runs.
  }
  const name = (e as Error)?.name ?? "";
  return name === "ConnectionRefused" || name === "TimedOut" || name === "NotFound" || name === "Interrupted";
}

/** "Check now": can MEDLINK reach the database with what it stored? */
export async function pingClinic(d: AppDeps, clinicId: string): Promise<void> {
  const sql = await clinicSql(d, clinicId, false);
  try {
    await sql`SELECT 1`;
  } catch (e) {
    console.warn(JSON.stringify({ level: "warn", msg: "clinic database ping failed", clinic: clinicId, code: (e as { code?: string })?.code ?? null, error: (e as Error)?.name }));
    pools.delete(clinicId);
    throw new ClinicUnavailable("CLINIC_DB_UNREACHABLE");
  }
}
