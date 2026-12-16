// Shared set-up for the clinic and pharmacy tests: a clinic whose own server is ready (fake Management API, real local
// PostgreSQL), its manager signed in on the clinic panel, and invited team members. Every name below is made up.
import { assert, assertEquals } from "jsr:@std/assert@1.0.14";
import { FakeCloud } from "./fake_cloud.ts";
import { CapturingEmail, type Client, newEmail, ownerSql, TestApi, type TestUser } from "./harness.ts";

export const Panel = "https://clinic.medlink.website";

export async function approve(api: TestApi, cloud: FakeCloud, owner: Client, clinicId: string, provider: "supabase" | "google") {
  const start = await owner.post(`/admin/clinics/${clinicId}/connect/${provider}`, {});
  assertEquals(start.status, 200, JSON.stringify(start.body));
  const a = cloud.approve(start.body.url);
  const page = await api.fetch(`${new URL(a.redirect).pathname}?code=${encodeURIComponent(a.code)}&state=${encodeURIComponent(a.state)}`, { method: "GET" });
  assertEquals(page.status, 200);
}

/** A clinic whose own server is ready: Supabase linked, project created and healthy, schema applied, Drive linked. */
export async function readyClinic(api: TestApi, cloud: FakeCloud, owner: Client, name = "عيادة الاختبار") {
  const r = await owner.post("/admin/clinics", { name });
  assertEquals(r.status, 201);
  const clinicId = r.body.clinic.id as string;
  await approve(api, cloud, owner, clinicId, "supabase");
  const p = await owner.post(`/admin/clinics/${clinicId}/supabase/project`, { organization: "clinic-org" });
  assertEquals(p.status, 201, JSON.stringify(p.body));
  const ref = p.body.clinic.supabase.ref as string;
  cloud.projects.get(ref)!.status = "ACTIVE_HEALTHY";
  await approve(api, cloud, owner, clinicId, "google");
  const chk = await owner.post(`/admin/clinics/${clinicId}/check`, {});
  assertEquals(chk.body.clinic.lastError, null, JSON.stringify(chk.body));
  assertEquals(chk.body.clinic.supabase.databaseLinked, true);
  assertEquals(chk.body.clinic.ready, true);
  return { clinicId, ref };
}

/** Accepts the invitation sent to this address and signs in on the clinic panel. */
export async function activate(api: TestApi, email: string): Promise<{ client: Client; user: TestUser }> {
  const mail = api.email.lastTo(email);
  const token = CapturingEmail.tokenFrom(mail);
  assert(mail.textBody.includes(`${Panel}/link#t=`), "the link opens the clinic panel");
  const { password, totpSecret } = await api.completeLink(token);
  assert(totpSecret !== null, "two-step sign-in is mandatory for clinic accounts");
  const [{ id }] = await ownerSql<{ id: string }[]>`SELECT id FROM users WHERE email = ${email}`;
  const user = { id, email, password, totpSecret };
  await api.allowNextTotp(email);
  const client = api.anonymous();
  client.origin = Panel;
  const r = await client.login(email, password, totpSecret);
  assertEquals(r.status, 200, JSON.stringify(r.body));
  assertEquals(r.body.user.scope, "clinic");
  assert(client.lastSetCookie!.startsWith("__Host-medlink_clinic="), "the panel has its own session cookie");
  return { client, user };
}

export async function setup() {
  const cloud = new FakeCloud();
  const api = await TestApi.create({ http: cloud.fetch as typeof fetch });
  const { client: owner } = await api.companyUser("owner");
  const clinic = await readyClinic(api, cloud, owner);
  const managerEmail = newEmail("cmanager");
  const inv = await owner.post(`/admin/clinics/${clinic.clinicId}/accounts`, { email: managerEmail, displayName: "د. مدير العيادة" });
  assertEquals(inv.status, 201, JSON.stringify(inv.body));
  const manager = await activate(api, managerEmail);
  return { cloud, api, owner, ...clinic, manager: manager.client, managerUser: manager.user };
}

export async function invite(api: TestApi, manager: Client, role: string, displayName: string, extra: Record<string, unknown> = {}) {
  const email = newEmail(role);
  const r = await manager.post("/clinic/team", { email, displayName, role, ...extra });
  assertEquals(r.status, 201, JSON.stringify(r.body));
  return { ...(await activate(api, email)), id: r.body.id as string };
}
