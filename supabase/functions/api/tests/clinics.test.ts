// Clinic records, phase 1: registering a clinic and connecting its own Supabase account and Google Drive, against an
// in-memory imitation of the Supabase Management API and Google (OAuth with PKCE, token refresh and rotation,
// revocation, project states, SQL, Drive folders). No real accounts, no real network.
import { assert, assertEquals, assertMatch, assertStringIncludes } from "jsr:@std/assert@1.0.14";
import { ClinicMigrations, CurrentClinicSchema } from "../src/clinics/schema.ts";
import { clinicsTick, StateTtlMs } from "../src/clinics/service.ts";
import { FakeCloud } from "./fake_cloud.ts";
import { appSql, bookingHospital, type Client, ownerSql, secret, test, TestApi } from "./harness.ts";

/** The clinic's manager opens the link on their phone and approves; the browser lands on MEDLINK's callback. */
async function approve(api: TestApi, cloud: FakeCloud, owner: Client, clinicId: string, provider: "supabase" | "google") {
  const start = await owner.post(`/admin/clinics/${clinicId}/connect/${provider}`, {});
  assertEquals(start.status, 200, JSON.stringify(start.body));
  const a = cloud.approve(start.body.url);
  const cb = new URL(a.redirect);
  const page = await api.fetch(`${cb.pathname}?code=${encodeURIComponent(a.code)}&state=${encodeURIComponent(a.state)}`, { method: "GET" });
  return { start, a, page, html: await page.text() };
}

/** The test database is shared: other tests' clinics must not be picked up (or alerted) by this test's scheduler runs. */
async function only(clinicId: string) {
  await ownerSql`UPDATE clinics SET checked_at = '2100-01-01', last_error = NULL WHERE id <> ${clinicId}`;
}

async function setup(o: { now?: () => Date } = {}) {
  const cloud = new FakeCloud();
  const api = await TestApi.create({ http: cloud.fetch as typeof fetch, now: o.now });
  const { client: owner } = await api.companyUser("owner");
  const r = await owner.post("/admin/clinics", { name: "عيادة الاختبار", ownerName: "مدير تجريبي", phone: "+963 944 000 111", email: "clinic@example.invalid" });
  assertEquals(r.status, 201, JSON.stringify(r.body));
  return { cloud, api, owner, clinicId: r.body.clinic.id as string };
}

async function fullyConnected(o: { now?: () => Date } = {}) {
  const s = await setup(o);
  assertEquals((await approve(s.api, s.cloud, s.owner, s.clinicId, "supabase")).page.status, 200);
  const p = await s.owner.post(`/admin/clinics/${s.clinicId}/supabase/project`, { organization: "clinic-org" });
  assertEquals(p.status, 201, JSON.stringify(p.body));
  const ref = p.body.clinic.supabase.ref as string;
  s.cloud.projects.get(ref)!.status = "ACTIVE_HEALTHY";
  assertEquals((await approve(s.api, s.cloud, s.owner, s.clinicId, "google")).page.status, 200);
  return { ...s, ref };
}

test("Clinics: register, connect the clinic's Supabase (PKCE), create its free project, apply the schema, connect its Drive", async () => {
  const { cloud, api, owner, clinicId } = await setup();
  assertMatch(clinicId, /^cln_[0-9A-Z]{26}$/);
  const list0 = await owner.get("/admin/clinics");
  assertEquals(list0.body.setup, { supabase: true, google: true });
  assertEquals(list0.body.defaultRegion, "eu-central-1");
  const c0 = list0.body.clinics.find((c: any) => c.id === clinicId);
  assertEquals(c0.phone, "+963944000111");
  assertEquals([c0.supabase.connected, c0.drive.connected, c0.ready], [false, false, false]);

  // 1. Supabase: the authorize link carries PKCE (S256), the company's client id and the API's callback.
  const sb = await approve(api, cloud, owner, clinicId, "supabase");
  const u = new URL(sb.start.body.url);
  assertEquals(u.origin + u.pathname, "https://api.supabase.com/v1/oauth/authorize");
  assertEquals(u.searchParams.get("code_challenge_method"), "S256");
  assertEquals(u.searchParams.get("client_id"), "test-supabase-client");
  assertEquals(u.searchParams.get("redirect_uri"), "https://api.medlink.website/public/oauth/supabase");
  assertEquals(sb.start.body.expiresInMinutes, 30);
  assertEquals(sb.page.status, 200);
  assertStringIncludes(sb.html, "تم الربط");
  assertStringIncludes(sb.html, "عيادة الاختبار");
  assertStringIncludes(sb.page.headers.get("content-security-policy")!, "default-src 'none'");
  // The link is single use.
  const again = await api.fetch(`/public/oauth/supabase?code=${sb.a.code}&state=${sb.a.state}`, { method: "GET" });
  assertEquals(again.status, 400);
  assertStringIncludes(await again.text(), "الرابط غير صالح");

  // 2. The clinic's organizations, then its project in Frankfurt (default).
  const orgs = await owner.get(`/admin/clinics/${clinicId}/supabase/organizations`);
  assertEquals(orgs.body.organizations, [{ slug: "clinic-org", name: "Clinic Org" }]);
  const p = await owner.post(`/admin/clinics/${clinicId}/supabase/project`, { organization: "clinic-org" });
  assertEquals(p.status, 201, JSON.stringify(p.body));
  const ref = p.body.clinic.supabase.ref;
  assertMatch(ref, /^[a-z]{20}$/);
  assertEquals(p.body.clinic.supabase.region, "eu-central-1");
  assertEquals(p.body.clinic.supabase.status, "COMING_UP");
  assertEquals(p.body.clinic.supabase.dashboardUrl, `https://supabase.com/dashboard/project/${ref}`);
  assertEquals((await owner.post(`/admin/clinics/${clinicId}/supabase/project`, { organization: "clinic-org" })).status, 409);

  // The database password and the grants are stored, encrypted: neither the password nor any token is readable.
  const blobs = await ownerSql<{ kind: string; blob: Uint8Array }[]>`SELECT kind, blob FROM clinic_secrets WHERE clinic_id = ${clinicId} ORDER BY kind`;
  assertEquals(blobs.map((b) => b.kind), ["db_password", "supabase_oauth"]);
  const all = new TextDecoder("latin1").decode(new Uint8Array(blobs.flatMap((b) => [...b.blob])));
  const dbPass = cloud.projects.get(ref)!.dbPass;
  assert(dbPass.length >= 40);
  for (const t of [dbPass, ...cloud.access, ...cloud.refresh]) assert(!all.includes(t), "a secret is stored in clear");

  // 3. While the project starts, a check changes nothing; once healthy, it applies the clinic schema.
  let chk = await owner.post(`/admin/clinics/${clinicId}/check`, {});
  assertEquals(chk.body.clinic.supabase.schemaVersion, 0);
  assertEquals(cloud.queries.length, 0);
  cloud.projects.get(ref)!.status = "ACTIVE_HEALTHY";
  chk = await owner.post(`/admin/clinics/${clinicId}/check`, {});
  assertEquals(chk.status, 200);
  assertEquals(chk.body.clinic.supabase.schemaVersion, CurrentClinicSchema);
  assertEquals(cloud.applied.get(ref), ClinicMigrations.map((m) => m.version));
  assert(cloud.queries.some((q) => q.includes(`VALUES ('clinic_id', '${clinicId}')`)));
  assert(cloud.queries.some((q) => q.includes("REVOKE ALL ON SCHEMA medlink FROM anon, authenticated")));
  // Running the check again applies nothing twice.
  const n = cloud.queries.length;
  await owner.post(`/admin/clinics/${clinicId}/check`, {});
  assertEquals(cloud.applied.get(ref)!.length, ClinicMigrations.length);
  assertEquals(cloud.queries.length, n + 2);
  assertEquals(chk.body.clinic.ready, false);

  // 4. Google Drive: drive.file only, offline access; a MEDLINK folder is made and the usage recorded.
  const g = await approve(api, cloud, owner, clinicId, "google");
  const gu = new URL(g.start.body.url);
  assertEquals(gu.searchParams.get("scope"), "https://www.googleapis.com/auth/drive.file");
  assertEquals(gu.searchParams.get("access_type"), "offline");
  assertEquals(gu.searchParams.get("redirect_uri"), "https://api.medlink.website/public/oauth/google");
  assertEquals(g.page.status, 200, g.html);
  assertEquals(cloud.folders.size, 1);
  const [[folderId, folder]] = [...cloud.folders];
  assertEquals(folder.name, "MEDLINK - عيادة الاختبار");
  const done = (await owner.get("/admin/clinics")).body.clinics.find((c: any) => c.id === clinicId);
  assertEquals(done.drive, {
    connected: true, folderId, folderUrl: `https://drive.google.com/drive/folders/${folderId}`,
    email: "clinic@example.invalid", usedBytes: 1048576, limitBytes: 16106127360,
  });
  assertEquals(done.ready, true);
  assertEquals(done.lastError, null);

  // Connecting Google again keeps the same folder.
  await approve(api, cloud, owner, clinicId, "google");
  assertEquals(cloud.folders.size, 1);

  const actions = (await ownerSql<{ action: string }[]>`SELECT action FROM audit_log WHERE target = ${clinicId} ORDER BY id`).map((r) => r.action);
  for (const a of ["clinic_create", "clinic_connect", "clinic_project_create", "clinic_schema"]) assert(actions.includes(a), a);
  // The audit trail never holds tokens.
  const meta = JSON.stringify(await ownerSql`SELECT meta_json FROM audit_log WHERE target = ${clinicId}`);
  for (const t of [...cloud.access, ...cloud.refresh, dbPass]) assert(!meta.includes(t));
});

test("Clinics: cancelled, expired, wrong-provider and tampered links connect nothing", async () => {
  let now = Date.now();
  const { cloud, api, owner, clinicId } = await setup({ now: () => new Date(now) });
  const count = async () => (await ownerSql<{ n: number }[]>`SELECT count(*)::int AS n FROM clinic_secrets WHERE clinic_id = ${clinicId}`)[0].n;

  // The manager pressed "Cancel" on Supabase's page.
  let s = await owner.post(`/admin/clinics/${clinicId}/connect/supabase`, {});
  let a = cloud.approve(s.body.url);
  let r = await api.fetch(`/public/oauth/supabase?error=access_denied&state=${a.state}`, { method: "GET" });
  assertEquals(r.status, 400);
  assertStringIncludes(await r.text(), "أُلغيت الموافقة");

  // A Supabase state used on the Google callback.
  s = await owner.post(`/admin/clinics/${clinicId}/connect/supabase`, {});
  a = cloud.approve(s.body.url);
  r = await api.fetch(`/public/oauth/google?code=${a.code}&state=${a.state}`, { method: "GET" });
  assertEquals(r.status, 400);
  // ... is not burnt by that: the right callback still works.
  r = await api.fetch(`/public/oauth/supabase?code=${a.code}&state=${a.state}`, { method: "GET" });
  assertEquals(r.status, 200);
  assertEquals(await count(), 1);
  await ownerSql`DELETE FROM clinic_secrets WHERE clinic_id = ${clinicId}`;

  // Expired after 30 minutes.
  s = await owner.post(`/admin/clinics/${clinicId}/connect/supabase`, {});
  a = cloud.approve(s.body.url);
  now += StateTtlMs + 1000;
  r = await api.fetch(`/public/oauth/supabase?code=${a.code}&state=${a.state}`, { method: "GET" });
  assertEquals(r.status, 400);

  // A made-up state, a missing one, an overlong one.
  for (const q of ["code=x&state=" + secret(), "code=x", "code=x&state=" + "a".repeat(500)]) {
    assertEquals((await api.fetch(`/public/oauth/supabase?${q}`, { method: "GET" })).status, 400);
  }
  // A code whose PKCE verifier does not match (someone else's code with our state): refused by the provider.
  s = await owner.post(`/admin/clinics/${clinicId}/connect/supabase`, {});
  a = cloud.approve(s.body.url);
  const other = cloud.approve((await owner.post(`/admin/clinics/${clinicId}/connect/supabase`, {})).body.url);
  r = await api.fetch(`/public/oauth/supabase?code=${other.code}&state=${a.state}`, { method: "GET" });
  assertEquals(r.status, 400);
  assertStringIncludes(await r.text(), "SUPABASE_REVOKED");
  assertEquals(await count(), 0);

  // Google without the Drive permission, or without a lasting (refresh) grant.
  cloud.googleScope = "openid";
  let g = await approve(api, cloud, owner, clinicId, "google");
  assertEquals(g.page.status, 400);
  assertStringIncludes(g.html, "Google Drive");
  cloud.googleScope = "https://www.googleapis.com/auth/drive.file";
  cloud.googleRefreshOnExchange = false;
  g = await approve(api, cloud, owner, clinicId, "google");
  assertEquals(g.page.status, 400);
  assertStringIncludes(g.html, "إذنًا دائمًا");
  assertEquals(await count(), 0);
  assertEquals(cloud.folders.size, 0);
  // Some HTML in a clinic's name is shown as text.
  await owner.patch(`/admin/clinics/${clinicId}`, { name: "<script>alert(1)</script>" });
  cloud.googleRefreshOnExchange = true;
  g = await approve(api, cloud, owner, clinicId, "google");
  assert(!g.html.includes("<script>alert"));
  assertStringIncludes(g.html, "&#60;script&#62;");
});

test("Clinics: tokens are refreshed (and rotated) before they run out; a revoked grant is reported, then alerted once a day", async () => {
  let now = Date.now();
  const { cloud, api, owner, clinicId } = await fullyConnected({ now: () => new Date(now) });
  await owner.post(`/admin/clinics/${clinicId}/check`, {});
  assertEquals(cloud.refreshCalls, 0);
  const before = (await ownerSql<{ blob: Uint8Array }[]>`SELECT blob FROM clinic_secrets WHERE clinic_id = ${clinicId} AND kind = 'supabase_oauth'`)[0].blob;

  // Two hours later both access tokens have expired: they are refreshed, and Supabase's rotated refresh token kept.
  now += 2 * 3600_000;
  const r = await owner.post(`/admin/clinics/${clinicId}/check`, {});
  assertEquals(r.body.clinic.lastError, null);
  assertEquals(cloud.refreshCalls, 2);
  const after = (await ownerSql<{ blob: Uint8Array }[]>`SELECT blob FROM clinic_secrets WHERE clinic_id = ${clinicId} AND kind = 'supabase_oauth'`)[0].blob;
  assert(!before.every((b, i) => b === after[i]));
  now += 2 * 3600_000;
  assertEquals((await owner.post(`/admin/clinics/${clinicId}/check`, {})).body.clinic.lastError, null);
  assertEquals(cloud.refreshCalls, 4);

  // The clinic removed MEDLINK from its accounts.
  cloud.revoked = true;
  now += 2 * 3600_000;
  const bad = await owner.post(`/admin/clinics/${clinicId}/check`, {});
  assertEquals(bad.body.clinic.lastError, "SUPABASE_REVOKED");
  assertEquals(bad.body.clinic.ready, false);
  assertEquals((await owner.get(`/admin/clinics/${clinicId}/supabase/organizations`)).status, 502);

  // The scheduler's alert: once, then not again for a day.
  await only(clinicId);
  const alertTo = "alerts@test.invalid";
  await clinicsTick(api.deps, alertTo);
  await clinicsTick(api.deps, alertTo);
  const mails = api.email.sent.filter((m) => m.to === alertTo);
  assertEquals(mails.length, 1);
  assertStringIncludes(mails[0].textBody, "SUPABASE_REVOKED");
  assertStringIncludes(mails[0].textBody, clinicId);
  now += 25 * 3600_000;
  await clinicsTick(api.deps, alertTo);
  assertEquals(api.email.sent.filter((m) => m.to === alertTo).length, 2);
  // No token ever reaches an email.
  for (const m of api.email.sent) for (const t of [...cloud.access, ...cloud.refresh]) assert(!m.textBody.includes(t));
});

test("Clinics: the daily check restores a paused project, applies new schema versions, and spots a deleted Drive folder", async () => {
  let now = Date.now();
  const { cloud, api, owner, clinicId, ref } = await fullyConnected({ now: () => new Date(now) });
  await owner.post(`/admin/clinics/${clinicId}/check`, {});

  // Supabase paused the free project after a quiet week: the next daily check asks for it back.
  cloud.projects.get(ref)!.status = "INACTIVE";
  await only(clinicId);
  now += 25 * 3600_000;
  assertEquals(await clinicsTick(api.deps, ""), 1);
  assertEquals(cloud.projects.get(ref)!.status, "RESTORING");
  // Checked once a day, not on every tick.
  const calls = cloud.bodies.length;
  assertEquals(await clinicsTick(api.deps, ""), 0);
  assertEquals(cloud.bodies.length, calls);
  // Back to the real time, where the console session is still valid.
  now = Date.now();
  let row = (await owner.get("/admin/clinics")).body.clinics.find((c: any) => c.id === clinicId);
  assertEquals(row.supabase.status, "RESTORING");
  assertEquals(row.lastError, null);

  // A failed migration is reported and leaves the version where it was.
  cloud.projects.get(ref)!.status = "ACTIVE_HEALTHY";
  ClinicMigrations.push({ version: CurrentClinicSchema + 1, sql: "CREATE TABLE medlink.test_only (id int);" });
  try {
    cloud.failQuery = true;
    let r = await owner.post(`/admin/clinics/${clinicId}/check`, {});
    assertEquals(r.body.clinic.lastError, "SCHEMA_FAILED");
    assertEquals(r.body.clinic.supabase.schemaVersion, CurrentClinicSchema);
    cloud.failQuery = false;
    r = await owner.post(`/admin/clinics/${clinicId}/check`, {});
    assertEquals(r.body.clinic.lastError, null);
    assertEquals(r.body.clinic.supabase.schemaVersion, CurrentClinicSchema + 1);
  } finally {
    ClinicMigrations.pop();
  }

  // Someone deleted the MEDLINK folder in Drive: reported, not silently replaced.
  for (const f of cloud.folders.values()) f.trashed = true;
  row = (await owner.post(`/admin/clinics/${clinicId}/check`, {})).body.clinic;
  assertEquals(row.lastError, "DRIVE_FOLDER_MISSING");
  assertEquals(cloud.folders.size, 1);
  // Reconnecting Drive makes a new folder.
  await approve(api, cloud, owner, clinicId, "google");
  assertEquals(cloud.folders.size, 2);
  assertEquals((await owner.post(`/admin/clinics/${clinicId}/check`, {})).body.clinic.lastError, null);
  // An almost full Drive is reported.
  cloud.usage = String(Math.floor(Number(cloud.limit) * 0.95));
  assertEquals((await owner.post(`/admin/clinics/${clinicId}/check`, {})).body.clinic.lastError, "DRIVE_ALMOST_FULL");
});

test("Clinics: input checks, removal rules, the free-plan project limit, and the not-set-up state", async () => {
  const { cloud, api, owner, clinicId } = await setup();
  for (const [b, code] of [
    [{ name: "  " }, "NAME_REQUIRED"],
    [{ name: "x".repeat(121) }, "NAME_REQUIRED"],
    [{ name: "عيادة", phone: "12ab" }, "PHONE_INVALID"],
    [{ name: "عيادة", email: "not-an-email" }, "EMAIL_INVALID"],
  ] as const) {
    const r = await owner.post("/admin/clinics", b);
    assertEquals([r.status, r.body.error], [422, code]);
  }
  assertEquals((await owner.patch("/admin/clinics/cln_00000000000000000000000000", { name: "x" })).status, 404);
  assertEquals((await owner.post(`/admin/clinics/${clinicId}/supabase/project`, { organization: "clinic-org" })).body.error, "SUPABASE_NOT_CONNECTED");
  await approve(api, cloud, owner, clinicId, "supabase");
  assertEquals((await owner.post(`/admin/clinics/${clinicId}/supabase/project`, { organization: "bad org!" })).body.error, "ORGANIZATION_INVALID");
  assertEquals((await owner.post(`/admin/clinics/${clinicId}/supabase/project`, { organization: "clinic-org", region: "mars-1" })).body.error, "REGION_INVALID");
  // An organization MEDLINK cannot see (Supabase answers 403).
  assertEquals((await owner.post(`/admin/clinics/${clinicId}/supabase/project`, { organization: "someone-else" })).body.error, "SUPABASE_FORBIDDEN");

  // The clinic's Supabase account already has its two free projects.
  cloud.projects.set("a".repeat(20), { status: "ACTIVE_HEALTHY", name: "x", org: "clinic-org", region: "eu-central-1", dbPass: "x" });
  cloud.projects.set("b".repeat(20), { status: "ACTIVE_HEALTHY", name: "y", org: "clinic-org", region: "eu-central-1", dbPass: "y" });
  const full = await owner.post(`/admin/clinics/${clinicId}/supabase/project`, { organization: "clinic-org", region: "eu-west-1" });
  assertEquals([full.status, full.body.error], [502, "SUPABASE_PLAN_LIMIT"]);
  cloud.projects.clear();
  // A refusal Supabase explains: its message reaches the owner (cleaned of control characters), and its
  // free-plan wording counts as the plan limit whatever the status.
  cloud.createRefusal = { status: 400, message: "Invalid\u0007 project   name" };
  const refused = await owner.post(`/admin/clinics/${clinicId}/supabase/project`, { organization: "clinic-org", region: "eu-west-1" });
  assertEquals([refused.status, refused.body.error, refused.body.detail], [502, "SUPABASE_FAILED", "Invalid project name"]);
  cloud.createRefusal = { status: 400, message: "The following organization members have reached their maximum limits for the number of active free projects" };
  assertEquals((await owner.post(`/admin/clinics/${clinicId}/supabase/project`, { organization: "clinic-org", region: "eu-west-1" })).body.error, "SUPABASE_PLAN_LIMIT");
  const ok = await owner.post(`/admin/clinics/${clinicId}/supabase/project`, { organization: "clinic-org", region: "eu-west-1" });
  assertEquals(ok.status, 201);
  assertEquals(ok.body.clinic.supabase.region, "eu-west-1");

  // A clinic with a server cannot be removed; one without can.
  assertEquals((await owner.send("DELETE", `/admin/clinics/${clinicId}`, {})).status, 409);
  const spare = (await owner.post("/admin/clinics", { name: "عيادة فارغة" })).body.clinic.id;
  await owner.post(`/admin/clinics/${spare}/connect/supabase`, {});
  assertEquals((await owner.send("DELETE", `/admin/clinics/${spare}`, {})).status, 204);
  assertEquals((await ownerSql`SELECT 1 FROM clinic_oauth_states WHERE clinic_id = ${spare}`).length, 0);
  assertEquals((await owner.send("DELETE", `/admin/clinics/${spare}`, {})).status, 404);

  // Without the OAuth apps configured, the console is told, and nothing is started.
  const bare = await TestApi.create({ oauth: false });
  const { client: o2 } = await bare.companyUser("owner");
  const id2 = (await o2.post("/admin/clinics", { name: "عيادة" })).body.clinic.id;
  assertEquals((await o2.get("/admin/clinics")).body.setup, { supabase: false, google: false });
  const r = await o2.post(`/admin/clinics/${id2}/connect/google`, {});
  assertEquals([r.status, r.body.error], [503, "NOT_CONFIGURED"]);
});

test("Clinics: only the owner manages clinics; hospitals see nothing, through the API or the database", async () => {
  const { api, owner, clinicId } = await setup();
  const support = (await api.companyUser("support")).client;
  const viewer = (await api.companyUser("viewer")).client;
  for (const c of [support, viewer]) {
    assertEquals((await c.get("/admin/clinics")).status, 200);
    assertEquals((await c.post("/admin/clinics", { name: "x" })).status, 403);
    assertEquals((await c.post(`/admin/clinics/${clinicId}/connect/supabase`, {})).status, 403);
    assertEquals((await c.post(`/admin/clinics/${clinicId}/check`, {})).status, 403);
  }
  const h = await bookingHospital(api, owner);
  assertEquals((await h.adminClient.get("/admin/clinics")).status, 403);
  await appSql.begin(async (tx) => {
    await tx`SELECT set_config('app.scope', 'hospital', true), set_config('app.hospital_id', ${h.hospitalId}, true)`;
    assertEquals((await tx`SELECT 1 FROM clinics`).length, 0);
    assertEquals((await tx`SELECT 1 FROM clinic_secrets`).length, 0);
    assertEquals((await tx`SELECT 1 FROM clinic_oauth_states`).length, 0);
  });
  await appSql.begin(async (tx) => {
    assertEquals((await tx`SELECT 1 FROM clinics`).length, 0);
  });
});

test("Clinics: grants encrypted with another key (TOTP_ENC_KEY replaced) are reported as unreadable, not as a crash", async () => {
  const { owner, clinicId } = await fullyConnected();
  // Flip a byte of the ciphertext: AES-GCM refuses it, as it would refuse a blob made with an old key.
  await ownerSql`UPDATE clinic_secrets SET blob = overlay(blob placing '\\xff'::bytea from 40 for 1) WHERE clinic_id = ${clinicId}`;
  const r = await owner.post(`/admin/clinics/${clinicId}/check`, {});
  assertEquals(r.status, 200);
  assertEquals(r.body.clinic.lastError, "SECRET_UNREADABLE");
  assertEquals((await owner.get(`/admin/clinics/${clinicId}/supabase/organizations`)).body.error, "SECRET_UNREADABLE");
});
