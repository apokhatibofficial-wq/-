// Clinic panel, 2026-12-19: what the patient paid for each visit (Syrian pounds), the numbered receipt, the optional
// health or insurance number, and a clinic database brought up to date on first use after a release.
// Every name, number and amount below is made up.
import { assert, assertEquals } from "jsr:@std/assert@1.0.14";
import postgres from "postgres";
import { clinicDbUrl, ownerSql, test } from "./harness.ts";
import { invite, setup } from "./clinic_fixtures.ts";
import { ClinicMigrations, CurrentClinicSchema } from "../src/clinics/schema.ts";

test("Clinic panel: payments per visit — fee, paid and balance; reception records them without seeing the visit", async () => {
  const { api, manager } = await setup();
  const doctor = await invite(api, manager, "clinic_doctor", "د. سامر");
  const reception = await invite(api, manager, "clinic_reception", "الاستقبال");
  const r = reception.client, d = doctor.client;

  // The health or insurance number is optional, kept on the patient, and found by search.
  const created = await r.post("/clinic/patients", { fullName: "مريض الدفع", ageYears: 40, insuranceNo: "INS-55-0912" });
  assertEquals(created.status, 201, JSON.stringify(created.body));
  assertEquals(created.body.patient.insuranceNo, "INS-55-0912");
  const pid = created.body.patient.id;
  assertEquals((await r.get("/clinic/patients?q=INS-55-0912")).body.patients.map((p: any) => p.id), [pid]);
  assertEquals((await r.post("/clinic/patients", { fullName: "اسم آخر", insuranceNo: "x".repeat(61) })).body.field, "insuranceNo");
  const edited = await r.patch(`/clinic/patients/${pid}`, { fullName: "مريض الدفع", insuranceNo: null });
  assertEquals(edited.body.patient.insuranceNo, null);

  // A visit saved with its payment in one step.
  const v1 = await d.post(`/clinic/patients/${pid}/visits`, { complaint: "صداع", diagnosis: "تشخيص سري", payment: { fee: 50000, paid: 30000, note: "الباقي في المراجعة" } });
  assertEquals(v1.status, 201, JSON.stringify(v1.body));
  const v2 = await d.post(`/clinic/patients/${pid}/visits`, { complaint: "مراجعة" });
  assertEquals(v2.status, 201);
  // Wrong amounts are refused by field: paid above the fee, negative, not a number, missing fee.
  for (const [body, field] of [
    [{ fee: 1000, paid: 2000 }, "paid"], [{ fee: -1 }, "fee"], [{ fee: "abc" }, "fee"], [{ paid: 10 }, "fee"], [{ fee: 1e13 }, "fee"],
  ] as [Record<string, unknown>, string][]) {
    const res = await r.put(`/clinic/patients/${pid}/visits/${v2.body.visit.id}/payment`, body);
    assertEquals([res.status, res.body.field], [422, field], JSON.stringify(res.body));
  }
  assertEquals((await d.post(`/clinic/patients/${pid}/visits`, { payment: { fee: 100, paid: 200 } })).body.error, "PAID_OVER_FEE");

  // Reception records the second visit's payment and settles the first.
  let p = await r.put(`/clinic/patients/${pid}/visits/${v2.body.visit.id}/payment`, { fee: "25000", paid: 25000 });
  assertEquals(p.status, 200, JSON.stringify(p.body));
  p = await r.put(`/clinic/patients/${pid}/visits/${v1.body.visit.id}/payment`, { fee: 50000, paid: 50000, note: null });
  assertEquals(p.body.paymentTotals, { fee: 75000, paid: 75000, due: 0 });
  const first = p.body.payments.find((x: any) => x.visitId === v1.body.visit.id).payment;
  const second = p.body.payments.find((x: any) => x.visitId === v2.body.visit.id).payment;
  assertEquals([first.fee, first.paid, first.due, first.currency, first.updatedBy], [50000, 50000, 0, "SYP", "الاستقبال"]);
  assert(second.receiptNo > first.receiptNo, "receipt numbers follow the order payments were first recorded");
  assertEquals(first.receiptNo, (await d.get(`/clinic/patients/${pid}`)).body.payments.find((x: any) => x.visitId === v1.body.visit.id).payment.receiptNo, "a correction keeps the receipt number");

  // Reception's record: payments with the visit's date and doctor, never what was written in the visit.
  const rec = await r.get(`/clinic/patients/${pid}`);
  assertEquals(rec.body.visits, undefined);
  assertEquals(Object.keys(rec.body.payments[0]).sort(), ["doctorName", "payment", "visitAt", "visitId"]);
  assert(!JSON.stringify(rec.body).includes("تشخيص سري"));

  // Another patient's visit, or a made-up one, is not found.
  const other = (await r.post("/clinic/patients", { fullName: "مريض آخر" })).body.patient.id;
  assertEquals((await r.put(`/clinic/patients/${other}/visits/${v1.body.visit.id}/payment`, { fee: 1 })).status, 404);
  assertEquals((await r.put(`/clinic/patients/${pid}/visits/not-a-uuid/payment`, { fee: 1 })).status, 404);

  // Every payment and correction is in the activity log.
  const actions = (await manager.get("/clinic/activity")).body.activity.map((x: any) => x.action);
  assert(actions.includes("payment_add") && actions.includes("payment_edit"), JSON.stringify(actions));
});

test("Clinic panel: a clinic set up before a release gets the new schema on its first request", async () => {
  const { manager, clinicId, ref } = await setup();
  ClinicMigrations.push({ version: CurrentClinicSchema + 1, sql: "CREATE TABLE medlink.test_upgrade (id int);" });
  const db = postgres(clinicDbUrl(ref), { max: 1, onnotice: () => {} });
  try {
    const me = await manager.get("/clinic/me");
    assertEquals([me.status, me.body.clinic.ready], [200, true], JSON.stringify(me.body));
    const [c] = await ownerSql<{ schema_version: number }[]>`SELECT schema_version FROM clinics WHERE id = ${clinicId}`;
    assertEquals(c.schema_version, CurrentClinicSchema + 1);
    const [{ ok }] = await db<{ ok: boolean }[]>`SELECT to_regclass('medlink.test_upgrade') IS NOT NULL AS ok`;
    assert(ok);
  } finally {
    ClinicMigrations.pop();
    await db.end();
  }
});
