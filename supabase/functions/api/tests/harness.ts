// Test harness: one freshly migrated database per test process (on the PostgreSQL given by TEST_PG_URL), the real
// API in memory, and helpers that create accounts the real way. Every credential is random and made at runtime.
import postgres from "postgres";
import { assertEquals } from "jsr:@std/assert@1.0.14";
import { migrate } from "../../../scripts/migrate.ts";
import type { Config } from "../src/config.ts";
import { connect, Db } from "../src/db.ts";
import type { EmailMessage, EmailSender } from "../src/email.ts";
import type { AppDeps } from "../src/http.ts";
import type { ClinicConnector } from "../src/clinics/connection.ts";
import { buildApp } from "../src/main.ts";
import { base64Url, fromBase32, randomBytes, Totp, ulid } from "../src/security.ts";

export const secret = () => base64Url(randomBytes(36));

/** Every password and token the tests create, so the log test can look for them. */
export const secrets: string[] = [];

export class CapturingEmail implements EmailSender {
  sent: EmailMessage[] = [];
  send(m: EmailMessage): Promise<void> {
    this.sent.push(m);
    return Promise.resolve();
  }
  lastTo(to: string): EmailMessage {
    const m = this.sent.filter((x) => x.to.toLowerCase() === to.toLowerCase()).at(-1);
    if (!m) throw new Error("no email to " + to);
    return m;
  }
  static tokenFrom(m: EmailMessage): string {
    const url = m.textBody.split("\n").map((l) => l.trim()).filter((l) => l.startsWith("https://"));
    if (url.length !== 1) throw new Error("expected one link");
    return url[0].slice(url[0].indexOf("#t=") + 3);
  }
}

const baseUrl = Deno.env.get("TEST_PG_URL");
if (!baseUrl) throw new Error("set TEST_PG_URL to a PostgreSQL superuser connection string (a throw-away test server)");

async function createDatabase(): Promise<{ ownerUrl: string; appUrl: string }> {
  const dbName = "mlt_" + ulid().toLowerCase();
  const admin = postgres(baseUrl!, { max: 1, onnotice: () => {} });
  await admin.unsafe(`CREATE DATABASE ${dbName}`);
  await admin.end();
  const owner = new URL(baseUrl!);
  owner.pathname = "/" + dbName;
  const appPassword = secret();
  secrets.push(appPassword);
  await migrate(owner.toString(), appPassword);
  const app = new URL(owner.toString());
  app.username = "medlink_app";
  app.password = encodeURIComponent(appPassword);
  return { ownerUrl: owner.toString(), appUrl: app.toString() };
}

const urls = await createDatabase();
export const ownerSql = postgres(urls.ownerUrl, { max: 2, onnotice: () => {} });

async function key(info: string): Promise<Uint8Array> {
  const material = randomBytes(48);
  const k = await crypto.subtle.importKey("raw", material as BufferSource, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(), info: new TextEncoder().encode(info) }, k, 256));
}

export interface ApiOptions {
  authRate?: number;
  scanRate?: number;
  bookingRate?: number;
  now?: () => Date;
  /** false: the clinic OAuth apps are not set up. */
  oauth?: boolean;
  /** Outgoing HTTP for the clinic integrations (a fake). */
  http?: typeof fetch;
}

export async function testConfig(o: ApiOptions = {}): Promise<Config> {
  const rate = o.authRate ?? 10_000;
  return {
    dbUrl: urls.appUrl,
    sessionSigningKey: await key("medlink/session-signing/v1"),
    totpEncryptionKey: await key("medlink/totp-at-rest/v1"),
    emailApiKey: "",
    emailFrom: "MEDLINK <no-reply@medlink.website>",
    adminWebUrl: "https://admin.medlink.website",
    hospitalWebUrl: "https://app.medlink.website",
    clinicWebUrl: "https://clinic.medlink.website",
    pharmacyWebUrl: "https://pharmacy.medlink.website",
    corsOrigins: ["https://admin.medlink.website", "https://app.medlink.website", "https://medlink.website", "https://clinic.medlink.website", "https://pharmacy.medlink.website"],
    cookieSecure: true,
    proxySecret: "",
    jobsSecret: secret(),
    authRatePerIp: rate,
    authRatePerNet24: rate,
    bookingRatePerIp: o.bookingRate ?? rate,
    bookingRatePerHospital: o.bookingRate ?? rate,
    scanRatePerIp: o.scanRate ?? 10_000,
    alertEmail: "",
    contactEmail: "info@test.invalid",
    apiPublicUrl: "https://api.medlink.website",
    supabaseOauth: o.oauth === false ? null : { clientId: "test-supabase-client", clientSecret: secret() },
    googleOauth: o.oauth === false ? null : { clientId: "test-google-client.apps.googleusercontent.com", clientSecret: secret() },
    clinicSecretsKey: await key("medlink/clinic-secrets/v1"),
  };
}

export const appSql = connect(urls.appUrl, 4);

/**
 * Each fake clinic project gets a real database on the test server (mlc_<ref>): the fake Management API runs the clinic
 * schema there, and the clinic panel connects there instead of the Supabase pooler.
 */
export function clinicDbUrl(ref: string): string {
  if (!/^[a-z]{20}$/.test(ref)) throw new Error("bad ref");
  const u = new URL(baseUrl!);
  u.pathname = "/mlc_" + ref;
  return u.toString();
}

const clinicPools = new Map<string, ReturnType<typeof connect>>();
export const testClinicConnector: ClinicConnector = (i) => {
  let sql = clinicPools.get(i.ref);
  if (!sql) {
    sql = connect(clinicDbUrl(i.ref), 3);
    clinicPools.set(i.ref, sql);
  }
  return sql;
};

export interface Res {
  status: number;
  body: any;
  headers: Headers;
}

/** A browser-like client: carries the session cookie and the CSRF header by hand. */
export class Client {
  /** Set to the clinic or pharmacy panel's origin to act as that site (its own session cookie). */
  origin: string | null = null;
  sessionToken: string | null = null;
  csrf: string | null = null;
  lastSetCookie: string | null = null;
  ip = "203.0.113.10";

  constructor(private readonly api: TestApi) {}

  async send(method: string, path: string, body?: unknown, opts: { csrf?: boolean; headers?: Record<string, string> } = {}): Promise<Res> {
    const headers = new Headers(opts.headers ?? {});
    if (body !== undefined) headers.set("content-type", "application/json");
    const cookie = this.origin === "https://clinic.medlink.website" ? "__Host-medlink_clinic"
      : this.origin === "https://pharmacy.medlink.website" ? "__Host-medlink_pharmacy" : "__Host-medlink_session";
    if (this.origin !== null && !headers.has("origin")) headers.set("origin", this.origin);
    if (this.sessionToken !== null) headers.set("cookie", cookie + "=" + this.sessionToken);
    if ((opts.csrf ?? true) && this.csrf !== null) headers.set("X-CSRF-Token", this.csrf);
    if (!headers.has("x-medlink-client-ip")) headers.set("x-medlink-client-ip", this.ip);
    const res = await this.api.fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const cookies = res.headers.getSetCookie();
    if (cookies.length > 0) {
      this.lastSetCookie = cookies.join("\n");
      for (const c of cookies) {
        const first = c.split(";")[0];
        if (first.startsWith(cookie + "=")) {
          const v = first.slice(cookie.length + 1);
          this.sessionToken = v.length === 0 ? null : v;
        }
      }
    }
    const text = await res.text();
    return { status: res.status, body: text.length === 0 ? null : JSON.parse(text), headers: res.headers };
  }

  get = (path: string) => this.send("GET", path);
  post = (path: string, body: unknown, csrf = true) => this.send("POST", path, body, { csrf });
  patch = (path: string, body: unknown) => this.send("PATCH", path, body);
  put = (path: string, body: unknown) => this.send("PUT", path, body);
  delete = (path: string) => this.send("DELETE", path);

  async login(email: string, password: string, totpSecretBase32: string | null, extra: Record<string, unknown> = {}): Promise<Res> {
    const code = totpSecretBase32 === null ? null : await totpNow(totpSecretBase32);
    const r = await this.post("/auth/login", { email, password, totp: code, ...extra }, false);
    if (r.status === 200 && typeof r.body?.csrf === "string") this.csrf = r.body.csrf;
    return r;
  }
}

export async function totpNow(secretBase32: string): Promise<string> {
  return await Totp.code(fromBase32(secretBase32), Math.floor(Date.now() / 1000 / 30));
}

export interface TestUser {
  id: string;
  email: string;
  password: string;
  totpSecret: string | null;
}

export const newEmail = (prefix: string) => `${prefix}-${crypto.randomUUID().replaceAll("-", "")}@test.invalid`;

/** A running API over the shared test database. */
export class TestApi {
  readonly email = new CapturingEmail();
  readonly deps: AppDeps;
  private readonly app: ReturnType<typeof buildApp>;

  private constructor(config: Config, now: () => Date, http?: typeof fetch) {
    this.deps = { config, db: new Db(appSql), email: this.email, now, http, clinicConnector: testClinicConnector };
    this.app = buildApp(this.deps);
  }

  static async create(o: ApiOptions = {}): Promise<TestApi> {
    return new TestApi(await testConfig(o), o.now ?? (() => new Date()), o.http);
  }

  fetch(path: string, init: RequestInit): Promise<Response> {
    return Promise.resolve(this.app.fetch(new Request("https://api.medlink.website" + path, init)));
  }

  anonymous(): Client {
    return new Client(this);
  }

  /** Completes a one-time link the way a person would: inspect, enrol TOTP, set a password. */
  async completeLink(token: string): Promise<{ password: string; totpSecret: string | null }> {
    secrets.push(token);
    const anon = this.anonymous();
    const inspect = await anon.post("/auth/link/inspect", { token }, false);
    assertEquals(inspect.status, 200);
    const s: string | null = inspect.body.totpRequired ? inspect.body.totpSecret : null;
    if (s) secrets.push(s);
    const password = secret();
    secrets.push(password);
    const done = await anon.post("/auth/link/complete", { token, password, totp: s ? await totpNow(s) : null }, false);
    assertEquals(done.status, 200, JSON.stringify(done.body));
    return { password, totpSecret: s };
  }

  /** The server rejects a TOTP code whose time step was already used; tests sign in several times per 30 s. */
  async allowNextTotp(email: string) {
    await ownerSql`UPDATE users SET totp_last_step = NULL WHERE email = ${email}`;
  }

  async signIn(u: TestUser): Promise<Client> {
    await this.allowNextTotp(u.email);
    const c = this.anonymous();
    const r = await c.login(u.email, u.password, u.totpSecret);
    assertEquals(r.status, 200, JSON.stringify(r.body));
    secrets.push(c.sessionToken!);
    return c;
  }

  /** A company user created like a colleague would be: a row with no password plus a setup link. */
  async companyUser(role: string): Promise<{ client: Client; user: TestUser }> {
    const email = newEmail(role);
    const id = "usr_" + ulid();
    await ownerSql`INSERT INTO users (id, scope, email) VALUES (${id}, 'company', ${email})`;
    await ownerSql`INSERT INTO user_roles (user_id, role) VALUES (${id}, ${role})`;
    const url = await ownerSql<{ url: string }[]>`SELECT medlink_issue_link(${id}, 'setup', 'https://admin.medlink.website') AS url`;
    const token = url[0].url.slice(url[0].url.indexOf("#t=") + 3);
    const { password, totpSecret } = await this.completeLink(token);
    const user = { id, email, password, totpSecret };
    return { client: await this.signIn(user), user };
  }
}

export interface HospitalSetup {
  hospitalId: string;
  slug: string;
  admin: TestUser;
  adminClient: Client;
}

export async function hospital(api: TestApi, owner: Client, slug?: string): Promise<HospitalSetup> {
  slug ??= "h-" + crypto.randomUUID().replaceAll("-", "").slice(0, 12);
  const adminEmail = newEmail("hadmin");
  const create = await owner.post("/admin/hospitals", { nameAr: "مستشفى الاختبار", nameEn: "Test Hospital", nameTr: "Test Hastanesi", adminEmail, slug });
  assertEquals(create.status, 201, JSON.stringify(create.body));
  const { password, totpSecret } = await api.completeLink(CapturingEmail.tokenFrom(api.email.lastTo(adminEmail)));
  const [{ id }] = await ownerSql<{ id: string }[]>`SELECT id FROM users WHERE email = ${adminEmail}`;
  const admin = { id, email: adminEmail, password, totpSecret };
  return { hospitalId: create.body.id, slug, admin, adminClient: await api.signIn(admin) };
}

export async function staff(api: TestApi, hospitalAdmin: Client, role: string, extra: Record<string, unknown> = {}): Promise<{ client: Client; user: TestUser }> {
  const email = newEmail(role);
  const r = await hospitalAdmin.post("/hospital/users", { email, role, ...extra });
  assertEquals(r.status, 201, JSON.stringify(r.body));
  const { password, totpSecret } = await api.completeLink(CapturingEmail.tokenFrom(api.email.lastTo(email)));
  const user = { id: r.body.id, email, password, totpSecret };
  return { client: await api.signIn(user), user };
}

/** Deno.test without the resource checks (the database pool stays open between tests). */
export function test(name: string, fn: () => Promise<void>) {
  Deno.test({ name, fn, sanitizeOps: false, sanitizeResources: false });
}

// ---------------------------------------------------------------- bookings
/** A hospital with one department open every day 00:00–24:00 in 30-minute slots. */
export interface BookingHospital extends HospitalSetup {
  departmentId: string;
}

export async function bookingHospital(api: TestApi, owner: Client, capacity = 1, slotMinutes = 30): Promise<BookingHospital> {
  const h = await hospital(api, owner);
  const dep = await h.adminClient.post("/hospital/departments", { nameAr: "الباطنية", nameEn: "Internal medicine" });
  assertEquals(dep.status, 201);
  const blocks = [0, 1, 2, 3, 4, 5, 6].map((w) => ({ weekday: w, start: "00:00", end: "24:00", slotMinutes, capacity }));
  assertEquals((await h.adminClient.put(`/hospital/departments/${dep.body.id}/schedules`, { blocks })).status, 200);
  return { ...h, departmentId: dep.body.id };
}

export async function availability(api: TestApi, h: BookingHospital): Promise<any> {
  const r = await api.anonymous().get(`/public/hospitals/${h.slug}/availability?departmentId=${h.departmentId}`);
  assertEquals(r.status, 200, JSON.stringify(r.body));
  return r.body;
}

/** The n-th bookable slot start (ISO) from the public availability. */
export async function slot(api: TestApi, h: BookingHospital, dayIndex = 1, slotIndex = 0): Promise<string> {
  return (await availability(api, h)).days[dayIndex].slots[slotIndex].start;
}

export function book(api: TestApi, h: BookingHospital, slotStart: string, o: { key?: string; answers?: unknown; formVersionId?: string; name?: string; phone?: string | null } = {}): Promise<Res> {
  return api.anonymous().send("POST", `/public/hospitals/${h.slug}/bookings`, {
    departmentId: h.departmentId,
    slotStart,
    patientName: o.name ?? "مريض اختبار",
    phone: o.phone ?? null,
    formVersionId: o.formVersionId ?? null,
    answers: o.answers ?? null,
  }, { headers: { "Idempotency-Key": o.key ?? crypto.randomUUID().replaceAll("-", "") } });
}
