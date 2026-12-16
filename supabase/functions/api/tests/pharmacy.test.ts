// Electronic prescriptions (2026-12-15): the company opens a pharmacy and its pharmacist's account; the clinic picks the
// pharmacy; the doctor sends a prescription with the patient's consent; the pharmacy sees it (read from the clinic's own
// database), and hands it over only with the pickup code or the QR code. Every name and record below is made up.
import { assert, assertEquals } from "jsr:@std/assert@1.0.14";
import { CapturingEmail, type Client, newEmail, ownerSql, test, type TestApi } from "./harness.ts";
import { invite, setup } from "./clinic_fixtures.ts";

const Pharmacy = "https://pharmacy.medlink.website";

async function pharmacist(api: TestApi, owner: Client, pharmacyId: string, displayName = "ص. سارة") {
  const email = newEmail("pharm");
  const inv = await owner.post(`/admin/pharmacies/${pharmacyId}/accounts`, { email, displayName });
  assertEquals(inv.status, 201, JSON.stringify(inv.body));
  const mail = api.email.lastTo(email);
  assert(mail.textBody.includes(`${Pharmacy}/link#t=`), "the link opens the pharmacy panel");
  const { password, totpSecret } = await api.completeLink(CapturingEmail.tokenFrom(mail));
  assert(totpSecret !== null, "two-step sign-in is mandatory for pharmacy accounts");
  await api.allowNextTotp(email);
  const client = api.anonymous();
  client.origin = Pharmacy;
  const r = await client.login(email, password, totpSecret);
  assertEquals(r.status, 200, JSON.stringify(r.body));
  assertEquals(r.body.user.scope, "pharmacy");
  assert(client.lastSetCookie!.startsWith("__Host-medlink_pharmacy="), "the pharmacy panel has its own session cookie");
  return client;
}

async function openPharmacy(owner: Client, name: string) {
  const r = await owner.post("/admin/pharmacies", { name, city: "دمشق", address: "شارع تجريبي", phone: "011 222 3333" });
  assertEquals(r.status, 201, JSON.stringify(r.body));
  return r.body.pharmacy.id as string;
}

test("Pharmacies: the company opens one; the clinic picks it; the doctor sends with consent; the pharmacy hands over with the code", async () => {
  const { api, owner, manager } = await setup();
  const doctor = await invite(api, manager, "clinic_doctor", "د. سامر", { title: "اختصاصي داخلية" });
  const d = doctor.client;
  const pid = (await d.post("/clinic/patients", { fullName: "مريض تجريبي", sex: "male", ageYears: 40 })).body.patient.id;

  // Only the owner opens pharmacies; a bad phone is refused.
  assertEquals((await owner.post("/admin/pharmacies", { name: "x", phone: "abc" })).body.error, "PHONE_INVALID");
  const ph = await openPharmacy(owner, "صيدلية الشفاء");
  const other = await openPharmacy(owner, "صيدلية النور");
  assertEquals((await owner.get("/admin/pharmacies")).body.pharmacies.length >= 2, true);
  const p1 = await pharmacist(api, owner, ph);
  const p2 = await pharmacist(api, owner, other, "ص. خالد");
  const me = await p1.get("/pharmacy/me");
  assertEquals([me.body.pharmacy.name, me.body.me.displayName], ["صيدلية الشفاء", "ص. سارة"]);

  // A pharmacy account reaches nothing of the clinic or the company, and a clinic nothing of the pharmacy.
  assertEquals((await p1.get("/clinic/me")).status, 403);
  assertEquals((await p1.get("/admin/pharmacies")).status, 403);
  assertEquals((await d.get("/pharmacy/inbox")).status, 403);

  // Sending needs a pharmacy the clinic picked, and the patient's consent.
  const items = [{ drug: "Amoxicillin 500mg", dose: "كبسولة", frequency: "3 مرات يوميًا", duration: "7 أيام" }, { drug: "Paracetamol 500mg" }];
  let r = await d.post(`/clinic/patients/${pid}/prescriptions`, { items, send: { pharmacyId: ph, consent: true } });
  assertEquals([r.status, r.body.error], [422, "PHARMACY_NOT_LINKED"]);
  const dir = await d.get("/clinic/pharmacies");
  assertEquals(dir.body.pharmacies.filter((x: any) => x.id === ph)[0].linked, false);
  assertEquals((await d.put(`/clinic/pharmacies/${ph}`, {})).status, 204);
  assertEquals((await d.get("/clinic/pharmacies")).body.pharmacies.filter((x: any) => x.id === ph)[0].linked, true);
  r = await d.post(`/clinic/patients/${pid}/prescriptions`, { items, send: { pharmacyId: ph } });
  assertEquals([r.status, r.body.field], [422, "consent"]);
  r = await d.post(`/clinic/patients/${pid}/prescriptions`, { items, notes: "بعد الطعام", send: { pharmacyId: ph, consent: true } });
  assertEquals(r.status, 201, JSON.stringify(r.body));
  const rx = r.body.prescription;
  assertEquals([rx.sent.pharmacyName, rx.sent.status], ["صيدلية الشفاء", "sent"]);

  // It appears at that pharmacy at once, with the patient and the medicines read from the clinic's database; not at the other.
  let inbox = await p1.get("/pharmacy/inbox");
  assertEquals(inbox.status, 200, JSON.stringify(inbox.body));
  assertEquals(inbox.body.entries.length, 1);
  const e = inbox.body.entries[0];
  assertEquals([e.rx.patient.fullName, e.rx.doctorName, e.rx.items.length, e.rx.notes, e.unavailable], ["مريض تجريبي", "د. سامر", 2, "بعد الطعام", false]);
  assert(!JSON.stringify(e).includes("pickupCode") && !JSON.stringify(e).includes(rx.qrToken), "the pharmacy is not shown the codes");
  assertEquals((await p2.get("/pharmacy/inbox")).body.entries.length, 0);
  assertEquals((await p2.post(`/pharmacy/rx/${e.id}/dispense`, { pickupCode: rx.pickupCode, items: [1, 2] })).status, 404);

  // Handing over needs the patient's pickup code: wrong codes are counted, five lock it to the QR code.
  const wrong = rx.pickupCode === "1111" ? "2222" : "1111";
  r = await p1.post(`/pharmacy/rx/${e.id}/dispense`, { pickupCode: wrong, items: [1, 2] });
  assertEquals([r.status, r.body.error, r.body.attemptsLeft], [422, "WRONG_CODE", 4]);
  assertEquals((await p1.post(`/pharmacy/rx/${e.id}/dispense`, { items: [1, 2] })).body.error, "CODE_REQUIRED");
  assertEquals((await p1.post(`/pharmacy/rx/${e.id}/dispense`, { pickupCode: rx.pickupCode, items: [3] })).body.error, "ITEMS_INVALID");
  // Part of it: the doctor sees what was handed over, and who.
  r = await p1.post(`/pharmacy/rx/${e.id}/dispense`, { pickupCode: rx.pickupCode, items: [1] });
  assertEquals(r.status, 200, JSON.stringify(r.body));
  assertEquals([r.body.entry.status, r.body.entry.dispensedItems, r.body.entry.dispensedBy], ["partial", [1], "ص. سارة"]);
  assertEquals((await p1.post(`/pharmacy/rx/${e.id}/dispense`, { pickupCode: rx.pickupCode, items: [2] })).body.error, "ALREADY_DISPENSED");
  const rec = await d.get(`/clinic/patients/${pid}`);
  const sent = rec.body.prescriptions.find((x: any) => x.id === rx.id).sent;
  assertEquals([sent.status, sent.dispensedItems, sent.dispensedBy], ["partial", [1], "ص. سارة"]);
  assertEquals((await p1.get("/pharmacy/inbox")).body.entries.length, 0);
  assertEquals((await p1.get("/pharmacy/inbox?view=done")).body.entries[0].status, "partial");
  // Once handed over it cannot be sent again.
  assertEquals((await d.post(`/clinic/patients/${pid}/prescriptions/${rx.id}/send`, { pharmacyId: ph, consent: true })).body.error, "ALREADY_DISPENSED");
  // The clinic's own activity log names the pharmacist.
  const act = await manager.get("/clinic/activity");
  assert(JSON.stringify(act.body).includes("prescription_partial"), JSON.stringify(act.body).slice(0, 400));

  // A second prescription with a visit, opened by scanning its QR code (a scanner types the whole address).
  r = await d.post(`/clinic/patients/${pid}/visits`, { complaint: "سعال", prescription: { items: [{ drug: "Salbutamol" }], send: { pharmacyId: ph, consent: true } } });
  assertEquals(r.status, 201, JSON.stringify(r.body));
  const rx2 = r.body.prescription;
  assertEquals(rx2.sent.status, "sent");
  const s = await p1.post("/pharmacy/scan", { code: `https://medlink.website/rx/${rx2.qrToken}` });
  assertEquals([s.status, s.body.entry.rx.items[0].drug], [200, "Salbutamol"]);
  assertEquals((await p2.post("/pharmacy/scan", { code: rx2.qrToken })).status, 404);
  assertEquals((await p1.post("/pharmacy/scan", { code: rx2.qrToken.slice(0, -1) + (rx2.qrToken.endsWith("0") ? "1" : "0") })).status, 404);
  // Five wrong codes lock the pickup code; the QR code still works.
  for (let i = 0; i < 5; i++) await p1.post(`/pharmacy/rx/${s.body.entry.id}/dispense`, { pickupCode: rx2.pickupCode === "1111" ? "2222" : "1111", items: [1] });
  assertEquals((await p1.post(`/pharmacy/rx/${s.body.entry.id}/dispense`, { pickupCode: rx2.pickupCode, items: [1] })).body.error, "CODE_LOCKED");
  r = await p1.post(`/pharmacy/rx/${s.body.entry.id}/dispense`, { qrToken: rx2.qrToken, items: [1] });
  assertEquals([r.status, r.body.entry.status], [200, "dispensed"]);

  // A third, sent then voided by the doctor: it leaves the pharmacy's list. Sent elsewhere: the earlier sending is cancelled.
  assertEquals((await d.put(`/clinic/pharmacies/${other}`, {})).status, 204);
  const rx3 = (await d.post(`/clinic/patients/${pid}/prescriptions`, { items: [{ drug: "Ibuprofen 400mg" }], send: { pharmacyId: ph, consent: true } })).body.prescription;
  r = await d.post(`/clinic/patients/${pid}/prescriptions/${rx3.id}/send`, { pharmacyId: other, consent: true });
  assertEquals([r.status, r.body.prescription.sent.pharmacyName], [200, "صيدلية النور"]);
  assertEquals((await p1.get("/pharmacy/inbox")).body.entries.length, 0);
  assertEquals((await p2.get("/pharmacy/inbox")).body.entries.length, 1);
  assertEquals((await d.post(`/clinic/patients/${pid}/prescriptions/${rx3.id}/void`, { reason: "خطأ" })).status, 200);
  assertEquals((await p2.get("/pharmacy/inbox")).body.entries.length, 0);

  // Suspending a pharmacy signs its pharmacist out and removes it from the clinics' lists.
  const sus = await owner.patch(`/admin/pharmacies/${other}`, { name: "صيدلية النور", status: "suspended" });
  assertEquals([sus.status, sus.body.pharmacy.status], [200, "suspended"]);
  assertEquals((await p2.get("/pharmacy/me")).status, 401);
  assert(!(await d.get("/clinic/pharmacies")).body.pharmacies.some((x: any) => x.id === other));

  // MEDLINK's database holds the routing only: no patient name and no medicine.
  const rows = await ownerSql`SELECT * FROM rx_routes`;
  assert(rows.length >= 3);
  const dump = JSON.stringify(rows);
  assert(!dump.includes("مريض تجريبي") && !dump.includes("Amoxicillin") && !dump.includes("Salbutamol"));
});
