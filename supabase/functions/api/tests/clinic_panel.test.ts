// Clinic records, phase 2: the clinic panel. A clinic set up through the fake Management API gets a real PostgreSQL
// database (its schema applied by the same migrations as production), and the panel reads and writes there.
// Every name, phone number and record below is made up.
import { assert, assertEquals, assertMatch } from "jsr:@std/assert@1.0.14";
import { FakeCloud } from "./fake_cloud.ts";
import { CapturingEmail, type Client, newEmail, ownerSql, test, TestApi, type TestUser } from "./harness.ts";
import { clinicDbUrl } from "./harness.ts";
import postgres from "postgres";

const Panel = "https://clinic.medlink.website";

async function approve(api: TestApi, cloud: FakeCloud, owner: Client, clinicId: string, provider: "supabase" | "google") {
  const start = await owner.post(`/admin/clinics/${clinicId}/connect/${provider}`, {});
  assertEquals(start.status, 200, JSON.stringify(start.body));
  const a = cloud.approve(start.body.url);
  const page = await api.fetch(`${new URL(a.redirect).pathname}?code=${encodeURIComponent(a.code)}&state=${encodeURIComponent(a.state)}`, { method: "GET" });
  assertEquals(page.status, 200);
}

/** A clinic whose own server is ready: Supabase linked, project created and healthy, schema applied, Drive linked. */
async function readyClinic(api: TestApi, cloud: FakeCloud, owner: Client, name = "عيادة الاختبار") {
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
async function activate(api: TestApi, email: string): Promise<{ client: Client; user: TestUser }> {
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

async function setup() {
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

async function invite(api: TestApi, manager: Client, role: string, displayName: string, extra: Record<string, unknown> = {}) {
  const email = newEmail(role);
  const r = await manager.post("/clinic/team", { email, displayName, role, ...extra });
  assertEquals(r.status, 201, JSON.stringify(r.body));
  return { ...(await activate(api, email)), id: r.body.id as string };
}

test("Clinic panel: the company invites the manager, who signs in with 2FA on the panel's own cookie and builds the team", async () => {
  const { api, owner, clinicId, manager } = await setup();
  // The company session and the clinic session live side by side in one browser.
  assertEquals((await owner.get("/admin/clinics")).status, 200);
  const me = await manager.get("/auth/me");
  assertEquals([me.body.user.scope, me.body.user.clinicId], ["clinic", clinicId]);
  assert(me.body.user.permissions.includes("ClinicTeamManage"));

  const info = await manager.get("/clinic/me");
  assertEquals(info.status, 200, JSON.stringify(info.body));
  assertEquals(info.body.clinic, { id: clinicId, name: "عيادة الاختبار", ready: true });
  assertEquals(info.body.me.displayName, "د. مدير العيادة");
  assertEquals(info.body.print.printName, "عيادة الاختبار");

  const accounts = await owner.get(`/admin/clinics/${clinicId}/accounts`);
  assertEquals(accounts.body.accounts.map((a: any) => [a.role, a.status, a.has2fa]), [["clinic_manager", "active", true]]);
  assertEquals(accounts.body.panelUrl, Panel);

  const doctor = await invite(api, manager, "clinic_doctor", "د. سامر الطبيب", { title: "اختصاصي أمراض داخلية", licenseNo: "12345" });
  const reception = await invite(api, manager, "clinic_reception", "موظفة الاستقبال");
  const team = await manager.get("/clinic/team");
  assertEquals(team.body.team.map((m: any) => m.role), ["clinic_manager", "clinic_doctor", "clinic_reception"]);
  assertEquals(team.body.team[1].title, "اختصاصي أمراض داخلية");

  // Only the manager manages the team and settings; nobody changes their own role or disables themselves.
  assertEquals((await doctor.client.get("/clinic/team")).status, 403);
  assertEquals((await reception.client.put("/clinic/settings", { printName: "x" })).status, 403);
  const self = (await manager.get("/auth/me")).body.user.id;
  assertEquals((await manager.patch(`/clinic/team/${self}`, { disabled: true })).body.error, "CANNOT_CHANGE_SELF");
  assertEquals((await manager.post("/clinic/team", { email: doctor.user.email, displayName: "مكرر", role: "clinic_doctor" })).body.error, "EMAIL_TAKEN");
  assertEquals((await manager.post("/clinic/team", { email: newEmail("x"), displayName: "س", role: "clinic_doctor" })).body.field, "displayName");
  assertEquals((await manager.post("/clinic/team", { email: newEmail("x"), displayName: "سامي", role: "owner" })).body.field, "role");

  // Disabling an account ends its sessions at once.
  assertEquals((await manager.patch(`/clinic/team/${reception.id}`, { disabled: true })).status, 200);
  assertEquals((await reception.client.get("/clinic/me")).status, 401);
  // Print settings.
  const s = await manager.put("/clinic/settings", { printName: "عيادة الشفاء", printSpecialty: "طب الأسرة", printPhone: "011 222 3333", printAddress: "دمشق - المزة", printFooter: "" });
  assertEquals(s.status, 200, JSON.stringify(s.body));
  assertEquals(s.body.print, { printName: "عيادة الشفاء", printSpecialty: "طب الأسرة", printPhone: "011 222 3333", printAddress: "دمشق - المزة", printFooter: null });
  assertEquals((await doctor.client.get("/clinic/settings")).body.print.printName, "عيادة الشفاء");
});

test("Clinic panel: patients — registration by age, duplicate warning, search in any Arabic spelling, by phone or file number", async () => {
  const { api, manager } = await setup();
  const reception = await invite(api, manager, "clinic_reception", "الاستقبال");
  const r = reception.client;

  const a = await r.post("/clinic/patients", { fullName: "أحمد  محمود الخطيب", sex: "male", ageYears: 40, phone: "٠٩٤٤ ١٢٣ ٤٥٦", bloodType: "O+" });
  assertEquals(a.status, 201, JSON.stringify(a.body));
  const p = a.body.patient;
  assertEquals(p.fullName, "أحمد محمود الخطيب");
  assertEquals(p.phone, "0944123456");
  assertEquals(p.birthDateEstimated, true);
  assertMatch(p.birthDate, /^\d{4}-01-01$/);
  assert(p.fileNo >= 1);

  // The same phone or the same name (spelled differently) asks before a second file is made.
  const dupe = await r.post("/clinic/patients", { fullName: "احمد محمود الخطيب", phone: "0999000111" });
  assertEquals(dupe.status, 409);
  assertEquals(dupe.body.error, "POSSIBLE_DUPLICATE");
  assertEquals(dupe.body.candidates.map((x: any) => x.id), [p.id]);
  assertEquals((await r.post("/clinic/patients", { fullName: "سعاد يوسف", phone: "0944123456" })).body.error, "POSSIBLE_DUPLICATE");
  const forced = await r.post("/clinic/patients", { fullName: "احمد محمود الخطيب", phone: "0999000111", force: true });
  assertEquals(forced.status, 201);
  const b = await r.post("/clinic/patients", { fullName: "فاطمة الزهراء علي", sex: "female", birthDate: "1990-05-17", phone: "+963 955 000 222" });
  assertEquals(b.status, 201);

  const search = async (q: string) => (await r.get(`/clinic/patients?q=${encodeURIComponent(q)}`)).body.patients.map((x: any) => x.fullName);
  assertEquals((await search("احمد الخطيب")).length, 2);
  assertEquals(await search("فاطمه"), ["فاطمة الزهراء علي"]);
  assertEquals(await search("فَاطِمَة"), ["فاطمة الزهراء علي"]);
  assertEquals(await search("٠٩٤٤١٢٣"), ["أحمد محمود الخطيب"]);
  assertEquals(await search("955000"), ["فاطمة الزهراء علي"]);
  assertEquals((await search(String(p.fileNo)))[0], "أحمد محمود الخطيب");
  assertEquals(await search("لا يوجد"), []);
  const all = await r.get("/clinic/patients");
  assertEquals(all.body.total, 3);

  // Input checks name the field.
  for (const [body, field] of [
    [{ fullName: "" }, "fullName"], [{ fullName: "اسم", phone: "12" }, "phone"], [{ fullName: "اسم", sex: "x" }, "sex"],
    [{ fullName: "اسم", birthDate: "2999-01-01" }, "birthDate"], [{ fullName: "اسم", bloodType: "C+" }, "bloodType"],
    [{ fullName: "اسم", notes: "x".repeat(2001) }, "notes"],
  ] as [Record<string, unknown>, string][]) {
    const res = await r.post("/clinic/patients", body);
    assertEquals([res.status, res.body.field], [422, field], JSON.stringify(res.body));
  }

  const edit = await r.patch(`/clinic/patients/${b.body.patient.id}`, { fullName: "فاطمة الزهراء علي حسن", sex: "female", birthDate: "1990-05-17", phone: "0955000222", maritalStatus: "married" });
  assertEquals(edit.status, 200, JSON.stringify(edit.body));
  assertEquals(edit.body.patient.maritalStatus, "married");
  assertEquals(await search("حسن"), ["فاطمة الزهراء علي حسن"]);
  assertEquals((await r.get("/clinic/patients/00000000-0000-0000-0000-000000000000")).status, 404);
  assertEquals((await r.get("/clinic/patients/not-a-uuid")).status, 404);
});

test("Clinic panel: the medical record — allergies, history, medicines, visits with prescriptions; who may see and change what", async () => {
  const { api, manager, ref } = await setup();
  const doctor = await invite(api, manager, "clinic_doctor", "د. سامر", { title: "اختصاصي داخلية" });
  const doctor2 = await invite(api, manager, "clinic_doctor", "د. ليلى");
  const reception = await invite(api, manager, "clinic_reception", "الاستقبال");
  const pid = (await reception.client.post("/clinic/patients", { fullName: "مريض تجريبي", sex: "male", ageYears: 55 })).body.patient.id;
  const d = doctor.client;

  // Reception sees allergies (safety) but not the medical record, and cannot write it.
  assertEquals((await reception.client.post(`/clinic/patients/${pid}/allergies`, { substance: "بنسلين" })).status, 403);
  assertEquals((await reception.client.post(`/clinic/patients/${pid}/visits`, { complaint: "x" })).status, 403);

  let h = await d.post(`/clinic/patients/${pid}/allergies`, { substance: "البنسلين", reaction: "طفح جلدي وضيق نفس", severity: "severe" });
  assertEquals(h.status, 201, JSON.stringify(h.body));
  await d.post(`/clinic/patients/${pid}/allergies`, { substance: "الغبار", severity: "mild" });
  h = await d.post(`/clinic/patients/${pid}/conditions`, { kind: "chronic", title: "ارتفاع ضغط الدم", since: "2015" });
  assertEquals(h.status, 201);
  const cond = h.body.conditions[0].id;
  assertEquals((await d.post(`/clinic/patients/${pid}/conditions`, { kind: "other", title: "x" })).body.field, "kind");
  h = await d.post(`/clinic/patients/${pid}/medications`, { name: "أملوديبين", dose: "5 ملغ", frequency: "مرة يوميًا" });
  assertEquals(h.status, 201);
  const med = h.body.medications[0].id;
  assertEquals((await d.patch(`/clinic/patients/${pid}/medications/${med}`, { name: "أملوديبين", dose: "10 ملغ", frequency: "مرة يوميًا", active: false })).body.medications[0].dose, "10 ملغ");
  assertEquals((await d.patch(`/clinic/patients/${pid}/conditions/${cond}`, { kind: "chronic", title: "ارتفاع ضغط الدم الأساسي", since: "2015" })).status, 200);

  const visit = await d.post(`/clinic/patients/${pid}/visits`, {
    complaint: "صداع منذ ثلاثة أيام", examination: "الضغط مرتفع", diagnosis: "ارتفاع ضغط غير مضبوط", plan: "تعديل الجرعة ومراجعة بعد أسبوع",
    vitals: { bpSys: 160, bpDia: 100, pulse: 88, tempC: "37.2", weightKg: 82.5, spo2: 98 },
    followUp: "2099-01-08",
    prescription: { items: [{ drug: "Amlodipine 10mg", dose: "حبة", frequency: "مرة يوميًا صباحًا", duration: "شهر" }, { drug: "Paracetamol 500mg", frequency: "عند اللزوم", instructions: "لا تتجاوز 4 حبات يوميًا" }] },
  });
  assertEquals(visit.status, 201, JSON.stringify(visit.body));
  assertEquals(visit.body.visit.vitals, { bpSys: 160, bpDia: 100, pulse: 88, tempC: 37.2, weightKg: 82.5, heightCm: null, spo2: 98, glucose: null });
  assertEquals(visit.body.visit.doctorName, "د. سامر");
  assertEquals(visit.body.prescription.doctorTitle, "اختصاصي داخلية");
  assertEquals(visit.body.prescription.items.map((i: any) => i.drug), ["Amlodipine 10mg", "Paracetamol 500mg"]);
  const vid = visit.body.visit.id, rxid = visit.body.prescription.id;

  // The paper's QR code and pickup code: the same every time for one prescription, different for another.
  const qr = visit.body.prescription.qrToken as string;
  assertMatch(qr, /^[0-9A-Z]{26}-[0-9a-f]{32}-[0-9a-f]{16}$/);
  assertMatch(visit.body.prescription.pickupCode, /^[0-9]{4}$/);
  assert(!qr.includes("مريض"), "no patient data in the QR code");
  // Anyone holding the paper can check it: the clinic, the doctor, the date and how many medicines, nothing about the patient.
  const pub = api.anonymous();
  let chk = await pub.get(`/public/rx/${qr}`);
  assertEquals(chk.status, 200, JSON.stringify(chk.body));
  assertEquals([chk.body.status, chk.body.items, chk.body.doctorName, chk.body.doctorTitle], ["valid", 2, "د. سامر", "اختصاصي داخلية"]);
  assertEquals(Object.keys(chk.body).sort(), ["clinic", "doctorName", "doctorTitle", "issuedAt", "items", "status"]);
  assert(!JSON.stringify(chk.body).includes("مريض تجريبي") && !JSON.stringify(chk.body).includes("Amlodipine"));
  // An altered or made-up code is refused, whichever part is changed.
  const flip = (s: string, i: number) => s.slice(0, i) + (s[i] === "0" ? "1" : "0") + s.slice(i + 1);
  for (const bad of [flip(qr, qr.length - 1), flip(qr, 40), flip(qr, 3), "x", qr.toLowerCase()]) {
    assertEquals((await pub.get(`/public/rx/${encodeURIComponent(bad)}`)).status, 404, bad);
  }

  // Bad vitals and half a blood pressure are refused, by field.
  assertEquals((await d.post(`/clinic/patients/${pid}/visits`, { vitals: { bpSys: 120 } })).body.field, "bpDia");
  assertEquals((await d.post(`/clinic/patients/${pid}/visits`, { vitals: { tempC: 50 } })).body.field, "tempC");
  assertEquals((await d.post(`/clinic/patients/${pid}/prescriptions`, { items: [] })).body.field, "items");

  // The whole record for a doctor; reception gets the patient and allergies only (severe first).
  const rec = await d.get(`/clinic/patients/${pid}`);
  assertEquals(rec.status, 200);
  assertEquals(rec.body.allergies.map((x: any) => x.severity), ["severe", "mild"]);
  assertEquals(rec.body.visits.length, 1);
  assertEquals(rec.body.prescriptions.length, 1);
  assertEquals(rec.body.medications[0].active, false);
  assertEquals(rec.body.patient.allergyCount, 2);
  const rrec = await reception.client.get(`/clinic/patients/${pid}`);
  assertEquals(Object.keys(rrec.body).sort(), ["allergies", "patient"]);

  // Only the author (or the manager) corrects a visit or voids a prescription; changes are marked.
  const fix = { complaint: "صداع منذ ثلاثة أيام", diagnosis: "ارتفاع ضغط الدم", vitals: { bpSys: 158, bpDia: 98 } };
  assertEquals((await doctor2.client.patch(`/clinic/patients/${pid}/visits/${vid}`, fix)).body.error, "NOT_AUTHOR");
  assertEquals((await d.patch(`/clinic/patients/${pid}/visits/${vid}`, fix)).body.visit.diagnosis, "ارتفاع ضغط الدم");
  assertEquals((await manager.patch(`/clinic/patients/${pid}/visits/${vid}`, fix)).status, 200);
  assertEquals((await doctor2.client.post(`/clinic/patients/${pid}/prescriptions/${rxid}/void`, { reason: "خطأ" })).body.error, "NOT_AUTHOR");
  const v = await d.post(`/clinic/patients/${pid}/prescriptions/${rxid}/void`, { reason: "جرعة خاطئة" });
  assertEquals([v.status, v.body.prescription.voided], [200, true]);
  assertEquals((await d.post(`/clinic/patients/${pid}/prescriptions/${rxid}/void`, { reason: "مرة ثانية" })).body.error, "ALREADY_VOIDED");
  chk = await pub.get(`/public/rx/${qr}`);
  assertEquals([chk.status, chk.body.status], [200, "voided"]);

  // A prescription on its own, then the drug suggestions learn from it (voided ones are left out).
  const rx2 = await d.post(`/clinic/patients/${pid}/prescriptions`, { visitId: vid, items: [{ drug: "Amlodipine 5mg", dose: "حبة", frequency: "مرة يوميًا" }] });
  assertEquals(rx2.status, 201, JSON.stringify(rx2.body));
  assert(rx2.body.prescription.qrToken !== qr);
  assertEquals((await d.get(`/clinic/patients/${pid}`)).body.prescriptions.find((x: any) => x.id === rxid).qrToken, qr);
  assertEquals((await d.post(`/clinic/patients/${pid}/prescriptions`, { visitId: "00000000-0000-0000-0000-000000000000", items: [{ drug: "x" }] })).body.field, "visitId");
  const drugs = await d.get("/clinic/drugs?q=amlo");
  assertEquals(drugs.body.drugs.map((x: any) => x.drug), ["Amlodipine 5mg"]);
  assertEquals((await reception.client.get("/clinic/drugs")).status, 403);

  // Removing an allergy.
  const allergy = rec.body.allergies[1].id;
  assertEquals((await d.send("DELETE", `/clinic/patients/${pid}/allergies/${allergy}`, {})).body.allergies.length, 1);

  // The home screen and the activity log (who opened which file).
  const ov = await d.get("/clinic/overview?tz=Asia/Damascus");
  assertEquals(ov.status, 200, JSON.stringify(ov.body));
  assertEquals(ov.body.counts.patients, 1);
  assertEquals(ov.body.counts.visitsToday, 1);
  assertEquals(ov.body.today[0].fullName, "مريض تجريبي");
  const act = await manager.get("/clinic/activity");
  const actions = act.body.activity.map((x: any) => x.action);
  for (const a of ["patient_create", "patient_open", "visit_create", "visit_edit", "prescription_create", "prescription_void", "allergies_add", "allergies_remove"]) {
    assert(actions.includes(a), a);
  }
  assert(act.body.activity.some((x: any) => x.action === "patient_open" && x.actor === "الاستقبال"));

  // Everything is in the clinic's own database; MEDLINK's database has no patient data.
  const clinicDb = postgres(clinicDbUrl(ref), { max: 1, onnotice: () => {} });
  try {
    const [{ n }] = await clinicDb<{ n: number }[]>`SELECT count(*)::int AS n FROM medlink.visits`;
    assertEquals(n, 1);
    const [{ staff }] = await clinicDb<{ staff: number }[]>`SELECT count(*)::int AS staff FROM medlink.staff`;
    assert(staff >= 3);
  } finally {
    await clinicDb.end();
  }
  const leaked = await ownerSql`SELECT 1 FROM audit_log WHERE meta_json::text LIKE '%مريض تجريبي%' OR meta_json::text LIKE '%البنسلين%'`;
  assertEquals(leaked.length, 0);
});

test("Clinic panel: clinics are isolated from each other and from the hospital and company consoles", async () => {
  const { api, cloud, owner, manager, clinicId } = await setup();
  const pid = (await manager.post("/clinic/patients", { fullName: "مريضة العيادة الأولى" })).body.patient.id;

  // A second clinic, in another Supabase project.
  const other = await readyClinic(api, cloud, owner, "العيادة الثانية");
  const email = newEmail("cmanager2");
  assertEquals((await owner.post(`/admin/clinics/${other.clinicId}/accounts`, { email, displayName: "مدير ثان" })).status, 201);
  const m2 = (await activate(api, email)).client;
  assertEquals((await m2.get(`/clinic/patients/${pid}`)).status, 404);
  assertEquals((await m2.get("/clinic/patients")).body.total, 0);
  assertEquals((await m2.get("/clinic/team")).body.team.length, 1);
  assertEquals((await m2.post(`/admin/clinics/${clinicId}/accounts/${(await manager.get("/auth/me")).body.user.id}/link`, {})).status, 403);

  // The clinic scope cannot read other clinics' accounts, even with a direct query.
  const rows = await ownerSql.begin(async (tx) => {
    await tx`SET LOCAL ROLE medlink_app`;
    await tx`SELECT set_config('app.scope', 'clinic', true), set_config('app.clinic_id', ${other.clinicId}, true)`;
    return await tx<{ clinic_id: string }[]>`SELECT clinic_id FROM users`;
  });
  assert(rows.length >= 1 && rows.every((r) => r.clinic_id === other.clinicId));

  // Clinic accounts reach no company or hospital endpoint; company and hospital accounts reach no clinic endpoint.
  for (const path of ["/admin/clinics", "/admin/hospitals", "/admin/team", "/hospital/me", "/hospital/bookings"]) {
    assertEquals((await manager.get(path)).status, 403, path);
  }
  assertEquals((await owner.get("/clinic/patients")).status, 403);
  assertEquals((await owner.get("/clinic/me")).status, 403);
  assertEquals((await api.anonymous().get("/clinic/me")).status, 401);
  // Signing out of the panel clears the panel's cookie only.
  const out = await manager.post("/auth/logout", {});
  assertEquals(out.status, 200);
  assert(manager.lastSetCookie!.startsWith("__Host-medlink_clinic=;"), manager.lastSetCookie!);
  assertEquals((await owner.get("/admin/clinics")).status, 200);
});

test("Clinic panel: a clinic whose server is not ready answers clearly; the company can resend the manager's link", async () => {
  const cloud = new FakeCloud();
  const api = await TestApi.create({ http: cloud.fetch as typeof fetch });
  const { client: owner } = await api.companyUser("owner");
  const r = await owner.post("/admin/clinics", { name: "عيادة بلا خادم" });
  const clinicId = r.body.clinic.id;
  const email = newEmail("cmanager");
  assertEquals((await owner.post(`/admin/clinics/${clinicId}/accounts`, { email: "bad", displayName: "مدير" })).body.error, "EMAIL_INVALID");
  assertEquals((await owner.post(`/admin/clinics/${clinicId}/accounts`, { email, displayName: "م" })).body.error, "NAME_REQUIRED");
  assertEquals((await owner.post(`/admin/clinics/${clinicId}/accounts`, { email, displayName: "مدير العيادة" })).status, 201);
  const first = CapturingEmail.tokenFrom(api.email.lastTo(email));
  const accounts = (await owner.get(`/admin/clinics/${clinicId}/accounts`)).body.accounts;
  assertEquals(accounts[0].status, "pending");
  const resend = await owner.post(`/admin/clinics/${clinicId}/accounts/${accounts[0].id}/link`, {});
  assertEquals([resend.status, resend.body.emailSent], [200, true]);
  const second = CapturingEmail.tokenFrom(api.email.lastTo(email));
  assert(first !== second);
  // The first link no longer works.
  assertEquals((await api.anonymous().post("/auth/link/inspect", { token: first }, false)).status, 410);

  const m = (await activate(api, email)).client;
  const me = await m.get("/clinic/me");
  assertEquals(me.status, 200);
  assertEquals(me.body.clinic.ready, false);
  assertEquals(me.body.clinic.reason, "CLINIC_NOT_READY");
  assertEquals((await m.get("/clinic/patients")).status, 503);
  assertEquals((await m.get("/clinic/patients")).body.error, "CLINIC_NOT_READY");
  // A clinic that has accounts cannot be removed by mistake.
  const del = await owner.send("DELETE", `/admin/clinics/${clinicId}`, {});
  assertEquals([del.status, del.body.error], [409, "CLINIC_HAS_ACCOUNTS"]);
});
