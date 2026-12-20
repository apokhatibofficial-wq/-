// The clinic panel (clinic.<domain>), clinic records phase 2: patients, visits, prescriptions, medical history,
// allergies and medicines, the clinic's team and its print settings. Every record is read from and written to the
// clinic's OWN database (clinics/connection.ts); MEDLINK's database keeps only the staff accounts.
//
// Who may do what (owner can change it later): the manager does everything; a doctor works on patients and their
// medical records; reception registers and finds patients and sees their allergies, but not visits or prescriptions.
import type { Hono } from "hono";
import { anonymous, permission, route } from "../app.ts";
import { revokeUserSessions } from "../auth.ts";
import { audit, isUniqueViolation, Scopes, type Tx } from "../db.ts";
import { trySend } from "../email.ts";
import { body, type Ctx, deps, type Env, json, principal, requireJsonType } from "../http.ts";
import { has, type Principal, Roles } from "../permissions.ts";
import { ClinicUnavailable, onClinic } from "../clinics/connection.ts";
import { date, flag, instant, Invalid, isUuid, line, list, num, object, oneOf, phone, text } from "../clinics/fields.ts";
import { readRxToken, rxCodes } from "../clinics/rxcode.ts";
import { clinicActivity, RxWaitDays } from "../pharmacy/service.ts";
import { Ids } from "../security.ts";
import { foldSearch, patientSearchText, searchTerms } from "../clinics/text.ts";
import { type ClinicUserRow, inviteClinicUser, isEmail, listClinicUsers, sendUserLink } from "../users.ts";

type CTx = Tx;
const err = (c: Ctx, code: string, status: number, extra: Record<string, unknown> = {}) => json(c, { error: code, ...extra }, status);

const ClinicRoleList = [Roles.clinicManager, Roles.clinicDoctor, Roles.clinicReception] as const;

/** Runs a handler and turns the clinic-specific failures into answers the panel understands. */
async function guarded(c: Ctx, work: () => Promise<Response>): Promise<Response> {
  try {
    return await work();
  } catch (e) {
    if (e instanceof Invalid) return err(c, e.code === "INVALID" ? "INVALID" : e.code, 422, { field: e.field });
    if (e instanceof ClinicUnavailable) return err(c, e.code, 503);
    throw e;
  }
}

function clinicOf(c: Ctx): { p: Principal; clinicId: string } {
  const p = principal(c);
  if (p.scope !== "clinic" || !p.clinicId) throw new Error("clinic route without a clinic principal");
  return { p, clinicId: p.clinicId };
}

interface Actor {
  id: string;
  name: string;
  title: string | null;
}

/** The caller's name (from MEDLINK's accounts) copied into the clinic's staff list, so its records name their author. */
async function actor(c: Ctx, tx: CTx): Promise<Actor> {
  const { p, clinicId } = clinicOf(c);
  const [u] = await deps(c).db.run(Scopes.clinic(clinicId), (t) => t<{ display_name: string | null }[]>`
    SELECT display_name FROM users WHERE id = ${p.userId}`);
  const name = (u?.display_name ?? p.email).slice(0, 120);
  const role = p.roles.find((r) => (ClinicRoleList as readonly string[]).includes(r)) ?? Roles.clinicReception;
  const [s] = await tx<{ title: string | null }[]>`
    INSERT INTO medlink.staff (user_id, display_name, role) VALUES (${p.userId}, ${name}, ${role})
    ON CONFLICT (user_id) DO UPDATE SET display_name = excluded.display_name, role = excluded.role, active = true,
      updated_at = CASE WHEN medlink.staff.display_name IS DISTINCT FROM excluded.display_name OR medlink.staff.role IS DISTINCT FROM excluded.role
                        THEN now() ELSE medlink.staff.updated_at END
    RETURNING title`;
  return { id: p.userId, name, title: s?.title ?? null };
}

async function activity(tx: CTx, a: Actor, action: string, patientId: string | null, target: string | null = null) {
  await tx`INSERT INTO medlink.activity (actor_id, actor_name, action, patient_id, target)
           VALUES (${a.id}, ${a.name}, ${action}, ${patientId}, ${target})`;
}

// ---------------------------------------------------------------- patients
interface PatientRow {
  id: string;
  file_no: number;
  full_name: string;
  sex: string | null;
  birth_date: string | null;
  birth_date_estimated: boolean;
  phone: string | null;
  phone2: string | null;
  national_id: string | null;
  insurance_no: string | null;
  address: string | null;
  occupation: string | null;
  marital_status: string | null;
  blood_type: string | null;
  notes: string | null;
  created_at: Date;
  updated_at: Date;
  last_visit_at: Date | null;
  visit_count: number;
  allergy_count: number;
}

const patientSelect = (tx: CTx) => tx`
  SELECT p.id, p.file_no, p.full_name, p.sex, to_char(p.birth_date, 'YYYY-MM-DD') AS birth_date, p.birth_date_estimated,
         p.phone, p.phone2, p.national_id, p.insurance_no, p.address, p.occupation, p.marital_status, p.blood_type, p.notes,
         p.created_at, p.updated_at,
         (SELECT max(v.visit_at) FROM medlink.visits v WHERE v.patient_id = p.id) AS last_visit_at,
         (SELECT count(*) FROM medlink.visits v WHERE v.patient_id = p.id)::int AS visit_count,
         (SELECT count(*) FROM medlink.allergies a WHERE a.patient_id = p.id)::int AS allergy_count
  FROM medlink.patients p`;

const patientDto = (r: PatientRow) => ({
  id: r.id,
  fileNo: r.file_no,
  fullName: r.full_name,
  sex: r.sex,
  birthDate: r.birth_date,
  birthDateEstimated: r.birth_date_estimated,
  phone: r.phone,
  phone2: r.phone2,
  nationalId: r.national_id,
  insuranceNo: r.insurance_no,
  address: r.address,
  occupation: r.occupation,
  maritalStatus: r.marital_status,
  bloodType: r.blood_type,
  notes: r.notes,
  createdAt: r.created_at.toISOString(),
  updatedAt: r.updated_at.toISOString(),
  lastVisitAt: r.last_visit_at?.toISOString() ?? null,
  visitCount: r.visit_count,
  allergyCount: r.allergy_count,
});

const Sexes = ["male", "female"] as const;
const Marital = ["single", "married", "divorced", "widowed"] as const;
const BloodTypes = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;

function parsePatient(b: Record<string, unknown>, today: string) {
  const fullName = line(b, "fullName", 120, true)!;
  if (fullName.length < 2) throw new Invalid("fullName");
  let birthDate = date(b, "birthDate", "1900-01-01", today);
  let estimated = false;
  const age = num(b, "ageYears", 0, 120);
  if (birthDate === null && age !== null) {
    // Age only (common at the front desk): 1 January of the birth year, marked as an estimate.
    birthDate = `${Number(today.slice(0, 4)) - age}-01-01`;
    estimated = true;
  } else if (birthDate !== null) estimated = flag(b, "birthDateEstimated") ?? false;
  return {
    fullName,
    sex: oneOf(b, "sex", Sexes),
    birthDate,
    estimated,
    phone: phone(b, "phone"),
    phone2: phone(b, "phone2"),
    nationalId: line(b, "nationalId", 40),
    insuranceNo: line(b, "insuranceNo", 60),
    address: line(b, "address", 200),
    occupation: line(b, "occupation", 80),
    maritalStatus: oneOf(b, "maritalStatus", Marital),
    bloodType: oneOf(b, "bloodType", BloodTypes),
    notes: text(b, "notes", 2000),
  };
}

async function onePatient(tx: CTx, id: string): Promise<PatientRow | null> {
  if (!isUuid(id)) return null;
  const [r] = await tx<PatientRow[]>`${patientSelect(tx)} WHERE p.id = ${id} AND p.archived_at IS NULL`;
  return r ?? null;
}

// ---------------------------------------------------------------- the medical record
interface VisitRow {
  id: string;
  visit_at: Date;
  doctor_id: string | null;
  doctor_name: string | null;
  complaint: string | null;
  history: string | null;
  examination: string | null;
  diagnosis: string | null;
  plan: string | null;
  bp_sys: number | null;
  bp_dia: number | null;
  pulse: number | null;
  temp_c: string | null;
  weight_kg: string | null;
  height_cm: string | null;
  spo2: number | null;
  glucose: number | null;
  follow_up: string | null;
  updated_at: Date;
  created_at: Date;
}

const visitSelect = (tx: CTx) => tx`
  SELECT id, visit_at, doctor_id, doctor_name, complaint, history, examination, diagnosis, plan, bp_sys, bp_dia, pulse,
         temp_c::text, weight_kg::text, height_cm::text, spo2, glucose, to_char(follow_up, 'YYYY-MM-DD') AS follow_up,
         updated_at, created_at
  FROM medlink.visits`;

const n = (v: string | null) => (v === null ? null : Number(v));
const visitDto = (v: VisitRow) => ({
  id: v.id,
  visitAt: v.visit_at.toISOString(),
  doctorId: v.doctor_id,
  doctorName: v.doctor_name,
  complaint: v.complaint,
  history: v.history,
  examination: v.examination,
  diagnosis: v.diagnosis,
  plan: v.plan,
  vitals: {
    bpSys: v.bp_sys, bpDia: v.bp_dia, pulse: v.pulse, tempC: n(v.temp_c), weightKg: n(v.weight_kg), heightCm: n(v.height_cm),
    spo2: v.spo2, glucose: v.glucose,
  },
  followUp: v.follow_up,
  edited: v.updated_at.getTime() - v.created_at.getTime() > 60_000,
  updatedAt: v.updated_at.toISOString(),
});

function parseVisit(b: Record<string, unknown>) {
  const v = object(b, "vitals") ?? {};
  const out = {
    visitAt: instant(b, "visitAt"),
    complaint: text(b, "complaint", 2000),
    history: text(b, "history", 4000),
    examination: text(b, "examination", 4000),
    diagnosis: text(b, "diagnosis", 1000),
    plan: text(b, "plan", 4000),
    bpSys: num(v, "bpSys", 40, 300),
    bpDia: num(v, "bpDia", 20, 200),
    pulse: num(v, "pulse", 20, 250),
    tempC: num(v, "tempC", 30, 45, 1),
    weightKg: num(v, "weightKg", 0.3, 400, 1),
    heightCm: num(v, "heightCm", 20, 250, 1),
    spo2: num(v, "spo2", 50, 100),
    glucose: num(v, "glucose", 10, 1000),
    followUp: date(b, "followUp", "2000-01-01", "2200-12-31"),
  };
  if ((out.bpSys === null) !== (out.bpDia === null)) throw new Invalid(out.bpSys === null ? "bpSys" : "bpDia");
  return out;
}

interface RxRow {
  id: string;
  visit_id: string | null;
  doctor_name: string | null;
  doctor_title: string | null;
  issued_at: Date;
  notes: string | null;
  voided_at: Date | null;
  void_reason: string | null;
  items: { drug: string; dose: string | null; frequency: string | null; duration: string | null; instructions: string | null }[];
}

const rxSelect = (tx: CTx) => tx`
  SELECT r.id, r.visit_id, r.doctor_name, r.doctor_title, r.issued_at, r.notes, r.voided_at, r.void_reason,
         coalesce((SELECT json_agg(json_build_object('drug', i.drug, 'dose', i.dose, 'frequency', i.frequency, 'duration', i.duration,
                                                     'instructions', i.instructions) ORDER BY i.position)
                   FROM medlink.prescription_items i WHERE i.prescription_id = r.id), '[]'::json) AS items
  FROM medlink.prescriptions r`;

const rxDto = (r: RxRow) => ({
  id: r.id,
  visitId: r.visit_id,
  doctorName: r.doctor_name,
  doctorTitle: r.doctor_title,
  issuedAt: r.issued_at.toISOString(),
  notes: r.notes,
  voided: r.voided_at !== null,
  voidReason: r.void_reason,
  items: r.items,
});

/** A prescription as the panel sees it, with the QR token and pickup code its paper prints, and where it was sent. */
async function rxOut(c: Ctx, clinicId: string, r: RxRow, sent: Map<string, SentDto> | null = null) {
  const codes = await rxCodes(deps(c).config, clinicId, r.id);
  const routes = sent ?? await sentFor(c, clinicId, [r.id]);
  return { ...rxDto(r), qrToken: codes.token, pickupCode: codes.pickupCode, sent: routes.get(r.id) ?? null };
}

// ---------------------------------------------------------------- sending to a pharmacy (2026-12-15)
interface SentDto {
  pharmacyId: string;
  pharmacyName: string | null;
  status: "sent" | "dispensed" | "partial" | "cancelled" | "expired";
  sentAt: string;
  dispensedAt: string | null;
  dispensedBy: string | null;
  dispensedItems: number[] | null;
}

/** The latest sending of each prescription (MEDLINK's database: the clinic's own rows only). */
async function sentFor(c: Ctx, clinicId: string, rxIds: string[]): Promise<Map<string, SentDto>> {
  if (rxIds.length === 0) return new Map();
  const d = deps(c);
  const rows = await d.db.run(Scopes.clinic(clinicId), (tx) => tx<{
    rx_id: string; pharmacy_id: string; name: string | null; status: SentDto["status"]; sent_at: Date; dispensed_at: Date | null;
    dispensed_by_name: string | null; dispensed_items: number[] | null;
  }[]>`
    SELECT DISTINCT ON (r.rx_id) r.rx_id::text AS rx_id, r.pharmacy_id, ph.name, r.status, r.sent_at, r.dispensed_at, r.dispensed_by_name, r.dispensed_items
    FROM rx_routes r LEFT JOIN pharmacies ph ON ph.id = r.pharmacy_id
    WHERE r.clinic_id = ${clinicId} AND r.rx_id = ANY(${rxIds}::uuid[])
    ORDER BY r.rx_id, r.sent_at DESC`);
  const cutoff = d.now().getTime() - RxWaitDays * 86_400_000;
  return new Map(rows.map((r) => [r.rx_id, {
    pharmacyId: r.pharmacy_id, pharmacyName: r.name,
    status: r.status === "sent" && r.sent_at.getTime() < cutoff ? "expired" : r.status,
    sentAt: r.sent_at.toISOString(), dispensedAt: r.dispensed_at?.toISOString() ?? null,
    dispensedBy: r.dispensed_by_name, dispensedItems: r.dispensed_items,
  }]));
}

/** "send": { pharmacyId, consent: true } — the doctor confirms the patient agreed to this pharmacy receiving it. */
function parseSend(b: Record<string, unknown>): { pharmacyId: string } | null {
  const s = object(b, "send");
  if (!s) return null;
  const pharmacyId = line(s, "pharmacyId", 40, true)!;
  if (!/^phm_[0-9A-Z]{26}$/.test(pharmacyId)) throw new Invalid("pharmacyId");
  if (flag(s, "consent") !== true) throw new Invalid("consent", "REQUIRED");
  return { pharmacyId };
}

/** The pharmacy must be one of the clinic's and still open. */
async function checkPharmacy(c: Ctx, clinicId: string, pharmacyId: string): Promise<void> {
  const [ok] = await deps(c).db.run(Scopes.clinic(clinicId), (tx) => tx`
    SELECT 1 FROM clinic_pharmacies cp JOIN pharmacies ph ON ph.id = cp.pharmacy_id
    WHERE cp.clinic_id = ${clinicId} AND cp.pharmacy_id = ${pharmacyId} AND ph.status = 'active'`);
  if (!ok) throw new Invalid("pharmacyId", "PHARMACY_NOT_LINKED");
}

/** Sends one (valid) prescription: cancels a waiting earlier sending, refuses one already handed over. */
async function sendRx(c: Ctx, clinicId: string, a: Actor, rxId: string, pharmacyId: string): Promise<string | null> {
  const d = deps(c);
  const r = await d.db.run(Scopes.clinic(clinicId), async (tx) => {
    const [ok] = await tx`
      SELECT 1 FROM clinic_pharmacies cp JOIN pharmacies ph ON ph.id = cp.pharmacy_id
      WHERE cp.clinic_id = ${clinicId} AND cp.pharmacy_id = ${pharmacyId} AND ph.status = 'active'`;
    if (!ok) return "PHARMACY_NOT_LINKED";
    const [done] = await tx`SELECT 1 FROM rx_routes WHERE clinic_id = ${clinicId} AND rx_id = ${rxId}::uuid AND status IN ('dispensed', 'partial')`;
    if (done) return "ALREADY_DISPENSED";
    await tx`UPDATE rx_routes SET status = 'cancelled', cancelled_at = now(), cancel_reason = 'resent'
             WHERE clinic_id = ${clinicId} AND rx_id = ${rxId}::uuid AND status = 'sent'`;
    const id = Ids.rxRoute();
    await tx`INSERT INTO rx_routes (id, clinic_id, rx_id, pharmacy_id, sent_by, consent_at)
             VALUES (${id}, ${clinicId}, ${rxId}::uuid, ${pharmacyId}, ${a.id}, now())`;
    await audit(tx, a.id, null, "rx_send", id, { pharmacy: pharmacyId });
    return null;
  });
  if (r === null) await clinicActivity(d, clinicId, a.id, a.name, "prescription_send", rxId);
  return r;
}

function parseRx(b: Record<string, unknown>) {
  const items = list(b, "items", 30).map((it, i) => ({
    drug: line(it, "drug", 160, true) ?? (() => { throw new Invalid(`items.${i}.drug`, "REQUIRED"); })(),
    dose: line(it, "dose", 80),
    frequency: line(it, "frequency", 120),
    duration: line(it, "duration", 80),
    instructions: line(it, "instructions", 300),
  }));
  if (items.length === 0) throw new Invalid("items", "REQUIRED");
  return { items, notes: text(b, "notes", 1000) };
}

async function insertRx(tx: CTx, a: Actor, patientId: string, visitId: string | null, rx: ReturnType<typeof parseRx>): Promise<string> {
  const [r] = await tx<{ id: string }[]>`
    INSERT INTO medlink.prescriptions (patient_id, visit_id, doctor_id, doctor_name, doctor_title, notes)
    VALUES (${patientId}, ${visitId}, ${a.id}, ${a.name}, ${a.title}, ${rx.notes}) RETURNING id`;
  let pos = 1;
  for (const it of rx.items) {
    await tx`INSERT INTO medlink.prescription_items (prescription_id, position, drug, dose, frequency, duration, instructions)
             VALUES (${r.id}, ${pos++}, ${it.drug}, ${it.dose}, ${it.frequency}, ${it.duration}, ${it.instructions})`;
  }
  return r.id;
}

// History lists: allergies, conditions, medicines. One description each; the same endpoints for all three.
interface HistoryKind {
  table: "allergies" | "conditions" | "medications";
  path: string;
  parse: (b: Record<string, unknown>) => Record<string, unknown>;
  columns: string[];
}

const Severities = ["mild", "moderate", "severe", "unknown"] as const;
const ConditionKinds = ["chronic", "past", "surgical", "family"] as const;

const History: HistoryKind[] = [
  {
    table: "allergies",
    path: "allergies",
    columns: ["substance", "reaction", "severity"],
    parse: (b) => ({ substance: line(b, "substance", 120, true), reaction: line(b, "reaction", 200), severity: oneOf(b, "severity", Severities) ?? "unknown" }),
  },
  {
    table: "conditions",
    path: "conditions",
    columns: ["kind", "title", "since", "notes", "active"],
    parse: (b) => ({
      kind: oneOf(b, "kind", ConditionKinds, true), title: line(b, "title", 160, true), since: line(b, "since", 40),
      notes: text(b, "notes", 500), active: flag(b, "active") ?? true,
    }),
  },
  {
    table: "medications",
    path: "medications",
    columns: ["name", "dose", "frequency", "notes", "active"],
    parse: (b) => ({ name: line(b, "name", 120, true), dose: line(b, "dose", 80), frequency: line(b, "frequency", 120), notes: line(b, "notes", 200), active: flag(b, "active") ?? true }),
  },
];

async function historyOf(tx: CTx, patientId: string, clinical: boolean) {
  const allergies = await tx<{ id: string; substance: string; reaction: string | null; severity: string; created_at: Date }[]>`
    SELECT id, substance, reaction, severity, created_at FROM medlink.allergies WHERE patient_id = ${patientId}
    ORDER BY CASE severity WHEN 'severe' THEN 0 WHEN 'moderate' THEN 1 WHEN 'unknown' THEN 2 ELSE 3 END, created_at`;
  const out: Record<string, unknown> = {
    allergies: allergies.map((a) => ({ id: a.id, substance: a.substance, reaction: a.reaction, severity: a.severity, createdAt: a.created_at.toISOString() })),
  };
  if (!clinical) return out;
  const conditions = await tx<{ id: string; kind: string; title: string; since: string | null; notes: string | null; active: boolean }[]>`
    SELECT id, kind, title, since, notes, active FROM medlink.conditions WHERE patient_id = ${patientId} ORDER BY active DESC, created_at`;
  const meds = await tx<{ id: string; name: string; dose: string | null; frequency: string | null; notes: string | null; active: boolean }[]>`
    SELECT id, name, dose, frequency, notes, active FROM medlink.medications WHERE patient_id = ${patientId} ORDER BY active DESC, created_at`;
  out.conditions = conditions;
  out.medications = meds;
  return out;
}

// ---------------------------------------------------------------- payments (2026-12-19)
// What the patient paid for each visit, in Syrian pounds (whole amounts). Reception records payments too, so the
// list carries only the visit's date and doctor, never its medical content.
interface PaymentRow {
  visit_id: string;
  visit_at: Date;
  doctor_name: string | null;
  receipt_no: number | null;
  fee: string | null;
  paid: string | null;
  note: string | null;
  updated_at: Date | null;
  updated_by_name: string | null;
}

const MaxAmount = 1_000_000_000_000;

function parsePayment(b: Record<string, unknown>) {
  const fee = num(b, "fee", 0, MaxAmount);
  if (fee === null) throw new Invalid("fee", "REQUIRED");
  const paid = num(b, "paid", 0, MaxAmount) ?? 0;
  if (paid > fee) throw new Invalid("paid", "PAID_OVER_FEE");
  return { fee, paid, note: line(b, "note", 200) };
}

async function paymentsOf(tx: CTx, patientId: string) {
  const rows = await tx<PaymentRow[]>`
    SELECT v.id AS visit_id, v.visit_at, v.doctor_name, vp.receipt_no, vp.fee::text, vp.paid::text, vp.note, vp.updated_at, vp.updated_by_name
    FROM medlink.visits v LEFT JOIN medlink.visit_payments vp ON vp.visit_id = v.id
    WHERE v.patient_id = ${patientId} ORDER BY v.visit_at DESC LIMIT 200`;
  const payments = rows.map((r) => ({
    visitId: r.visit_id,
    visitAt: r.visit_at.toISOString(),
    doctorName: r.doctor_name,
    payment: r.receipt_no === null ? null : {
      receiptNo: r.receipt_no, currency: "SYP", fee: Number(r.fee), paid: Number(r.paid), due: Number(r.fee) - Number(r.paid),
      note: r.note, updatedAt: r.updated_at!.toISOString(), updatedBy: r.updated_by_name,
    },
  }));
  const totals = payments.reduce((t, p) => p.payment ? { fee: t.fee + p.payment.fee, paid: t.paid + p.payment.paid, due: t.due + p.payment.due } : t,
    { fee: 0, paid: 0, due: 0 });
  return { payments, paymentTotals: totals };
}

async function savePayment(tx: CTx, a: Actor, patientId: string, visitId: string, v: ReturnType<typeof parsePayment>): Promise<"payment_add" | "payment_edit"> {
  const [r] = await tx<{ inserted: boolean }[]>`
    INSERT INTO medlink.visit_payments (visit_id, patient_id, fee, paid, note, created_by, updated_by, updated_by_name)
    VALUES (${visitId}, ${patientId}, ${v.fee}, ${v.paid}, ${v.note}, ${a.id}, ${a.id}, ${a.name})
    ON CONFLICT (visit_id) DO UPDATE SET fee = excluded.fee, paid = excluded.paid, note = excluded.note,
      updated_at = now(), updated_by = excluded.updated_by, updated_by_name = excluded.updated_by_name
    RETURNING (xmax = 0) AS inserted`;
  const action = r.inserted ? "payment_add" : "payment_edit";
  await activity(tx, a, action, patientId, visitId);
  return action;
}

// ---------------------------------------------------------------- settings (what prescriptions show)
const PrintKeys = { printName: "print_name", printSpecialty: "print_specialty", printPhone: "print_phone", printAddress: "print_address", printFooter: "print_footer" } as const;

/** What the doctor may show in the patient box next to the insurance number (two of these, chosen once in the settings). */
export const PrintFieldChoices = ["date", "fileNo", "phone", "bloodType", "diagnosis", "weight", "allergies"] as const;
type PrintField = typeof PrintFieldChoices[number];
const DefaultPrintFields: PrintField[] = ["date", "fileNo"];

function printFieldsOf(v: string | undefined): PrintField[] {
  if (v === undefined) return DefaultPrintFields;
  return v.split(",").filter((x): x is PrintField => (PrintFieldChoices as readonly string[]).includes(x)).slice(0, 2);
}

async function printSettings(tx: CTx, clinicName: string) {
  const rows = await tx<{ key: string; value: string }[]>`SELECT key, value FROM medlink.meta WHERE key LIKE 'print\\_%'`;
  const m = new Map(rows.map((r) => [r.key, r.value]));
  return {
    printName: m.get("print_name") ?? clinicName,
    printSpecialty: m.get("print_specialty") ?? null,
    printPhone: m.get("print_phone") ?? null,
    printAddress: m.get("print_address") ?? null,
    printFooter: m.get("print_footer") ?? null,
    printFields: printFieldsOf(m.get("print_fields")),
    printLogo: m.get("print_logo") ?? null,
  };
}

/** The clinic's own logo, printed in white on the prescription's letterhead: a small transparent PNG (the panel whitens it). */
const MaxLogoBytes = 64 * 1024;
const PngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
function printLogoInput(b: Record<string, unknown>): string | null | undefined {
  const v = b.printLogo;
  if (v === undefined) return undefined;
  if (v === null) return null;
  const prefix = "data:image/png;base64,";
  if (typeof v !== "string" || !v.startsWith(prefix)) throw new Invalid("printLogo");
  const data = v.slice(prefix.length);
  if (data.length === 0 || data.length > Math.ceil(MaxLogoBytes / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) throw new Invalid("printLogo");
  let bytes: Uint8Array;
  try {
    bytes = Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0));
  } catch {
    throw new Invalid("printLogo");
  }
  // A PNG whose first chunk is IHDR with an alpha channel (colour type 4 or 6): the background must be transparent.
  const ihdr = bytes.length > 33 && PngSignature.every((x, i) => bytes[i] === x) &&
    String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]) === "IHDR";
  if (!ihdr || bytes.length > MaxLogoBytes || (bytes[25] !== 6 && bytes[25] !== 4)) throw new Invalid("printLogo");
  return v;
}

/** printFields: up to two distinct choices; absent keeps what is saved. */
function printFieldsInput(b: Record<string, unknown>): string | undefined {
  const v = b.printFields;
  if (v === undefined) return undefined;
  if (!Array.isArray(v) || v.some((x) => typeof x !== "string")) throw new Invalid("printFields");
  if (v.length > 2 || new Set(v).size !== v.length || v.some((x) => !(PrintFieldChoices as readonly string[]).includes(x))) throw new Invalid("printFields");
  return v.join(",");
}

async function clinicName(c: Ctx, clinicId: string): Promise<string> {
  const [r] = await deps(c).db.run(Scopes.clinic(clinicId), (tx) => tx<{ name: string }[]>`SELECT name FROM clinics WHERE id = ${clinicId}`);
  return r?.name ?? "";
}

// ---------------------------------------------------------------- team
interface StaffRow {
  user_id: string;
  title: string | null;
  license_no: string | null;
}

function teamDto(u: ClinicUserRow, s: StaffRow | undefined) {
  return {
    id: u.id, email: u.email, displayName: u.display_name, role: u.role, status: u.status, has2fa: u.has2fa,
    title: s?.title ?? null, licenseNo: s?.license_no ?? null,
    createdAt: u.created_at.toISOString(), lastSeenAt: u.last_seen_at?.toISOString() ?? null,
  };
}

const todayIso = (d: Date) => d.toISOString().slice(0, 10);

export function clinicPanelRoutes(app: Hono<Env>) {
  // Who am I, which clinic, and is its server ready. Answers even while the clinic's database is not reachable.
  route(app, "GET", "/clinic/me", permission("ClinicPatientsRead"), (c) =>
    guarded(c, async () => {
      const { p, clinicId } = clinicOf(c);
      const d = deps(c);
      const [row] = await d.db.run(Scopes.clinic(clinicId), (tx) => tx<{ name: string; display_name: string | null }[]>`
        SELECT c.name, u.display_name FROM clinics c JOIN users u ON u.id = ${p.userId} WHERE c.id = ${clinicId}`);
      const base = { id: clinicId, name: row?.name ?? "" };
      const me = { id: p.userId, email: p.email, displayName: row?.display_name ?? p.email, roles: p.roles };
      try {
        return await onClinic(d, clinicId, async (tx) => {
          const [s] = await tx<StaffRow[]>`SELECT user_id, title, license_no FROM medlink.staff WHERE user_id = ${p.userId}`;
          return json(c, {
            clinic: { ...base, ready: true },
            me: { ...me, title: s?.title ?? null, licenseNo: s?.license_no ?? null },
            print: await printSettings(tx, base.name),
          });
        });
      } catch (e) {
        if (!(e instanceof ClinicUnavailable)) throw e;
        return json(c, { clinic: { ...base, ready: false, reason: e.code }, me: { ...me, title: null, licenseNo: null }, print: null });
      }
    }));

  // The home screen: counts, today's visits, follow-ups due, recently seen patients.
  route(app, "GET", "/clinic/overview", permission("ClinicPatientsRead"), (c) =>
    guarded(c, async () => {
      const { clinicId } = clinicOf(c);
      const d = deps(c);
      const now = d.now();
      const tz = c.req.query("tz") ?? "Asia/Damascus";
      const zone = /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(tz) ? tz : "Asia/Damascus";
      return await onClinic(d, clinicId, async (tx) => {
        await tx`SELECT set_config('timezone', ${zone}, true)`;
        const [k] = await tx<{ patients: number; today: number; week: number; new_month: number }[]>`
          SELECT (SELECT count(*) FROM medlink.patients WHERE archived_at IS NULL)::int AS patients,
                 (SELECT count(*) FROM medlink.visits WHERE visit_at >= date_trunc('day', ${now}::timestamptz))::int AS today,
                 (SELECT count(*) FROM medlink.visits WHERE visit_at >= ${now}::timestamptz - interval '7 days')::int AS week,
                 (SELECT count(*) FROM medlink.patients WHERE created_at >= date_trunc('month', ${now}::timestamptz))::int AS new_month`;
        const today = await tx<{ id: string; patient_id: string; full_name: string; file_no: number; visit_at: Date; doctor_name: string | null }[]>`
          SELECT v.id, v.patient_id, p.full_name, p.file_no, v.visit_at, v.doctor_name
          FROM medlink.visits v JOIN medlink.patients p ON p.id = v.patient_id
          WHERE v.visit_at >= date_trunc('day', ${now}::timestamptz) ORDER BY v.visit_at DESC LIMIT 30`;
        const follow = await tx<{ patient_id: string; full_name: string; file_no: number; phone: string | null; follow_up: string }[]>`
          SELECT DISTINCT ON (v.patient_id) v.patient_id, p.full_name, p.file_no, p.phone, to_char(v.follow_up, 'YYYY-MM-DD') AS follow_up
          FROM medlink.visits v JOIN medlink.patients p ON p.id = v.patient_id
          WHERE v.follow_up BETWEEN (${now}::timestamptz)::date AND (${now}::timestamptz)::date + 7 AND p.archived_at IS NULL
            AND NOT EXISTS (SELECT 1 FROM medlink.visits w WHERE w.patient_id = v.patient_id AND w.visit_at > v.visit_at)
          ORDER BY v.patient_id, v.follow_up`;
        const recent = await tx<PatientRow[]>`${patientSelect(tx)} WHERE p.archived_at IS NULL ORDER BY p.updated_at DESC LIMIT 8`;
        return json(c, {
          counts: { patients: k.patients, visitsToday: k.today, visitsWeek: k.week, newPatientsMonth: k.new_month },
          today: today.map((v) => ({ visitId: v.id, patientId: v.patient_id, fullName: v.full_name, fileNo: v.file_no, visitAt: v.visit_at.toISOString(), doctorName: v.doctor_name })),
          followUps: follow.sort((a, b) => a.follow_up.localeCompare(b.follow_up))
            .map((f) => ({ patientId: f.patient_id, fullName: f.full_name, fileNo: f.file_no, phone: f.phone, followUp: f.follow_up })),
          recent: recent.map(patientDto),
        });
      });
    }));

  // Search: any spelling of the name, a phone number, or the file number.
  route(app, "GET", "/clinic/patients", permission("ClinicPatientsRead"), (c) =>
    guarded(c, async () => {
      const { clinicId } = clinicOf(c);
      const q = (c.req.query("q") ?? "").slice(0, 120);
      const offset = Math.min(Math.max(Number.parseInt(c.req.query("offset") ?? "0", 10) || 0, 0), 100_000);
      const terms = searchTerms(q);
      return await onClinic(deps(c), clinicId, async (tx) => {
        const file = terms.length === 1 && /^[0-9]{1,9}$/.test(terms[0]) ? Number(terms[0]) : null;
        let where = tx`p.archived_at IS NULL`;
        for (const t of terms) {
          where = /^[0-9]{1,9}$/.test(t)
            ? tx`${where} AND (p.search_text LIKE ${"%" + t + "%"} OR p.file_no = ${Number(t)})`
            : tx`${where} AND p.search_text LIKE ${"%" + t + "%"}`;
        }
        const order = file !== null
          ? tx`(p.file_no = ${file}) DESC, p.updated_at DESC`
          : terms.length > 0 ? tx`(p.search_text LIKE ${terms[0] + "%"}) DESC, p.updated_at DESC` : tx`p.updated_at DESC`;
        const rows = await tx<PatientRow[]>`${patientSelect(tx)} WHERE ${where} ORDER BY ${order} LIMIT 31 OFFSET ${offset}`;
        const [{ total }] = await tx<{ total: number }[]>`SELECT count(*)::int AS total FROM medlink.patients p WHERE ${where}`;
        return json(c, { patients: rows.slice(0, 30).map(patientDto), total, more: rows.length > 30 });
      });
    }));

  route(app, "POST", "/clinic/patients", permission("ClinicPatientsWrite"), (c) =>
    guarded(c, async () => {
      const { clinicId } = clinicOf(c);
      const d = deps(c);
      const b = await body(c);
      const v = parsePatient(b, todayIso(d.now()));
      const force = flag(b, "force") ?? false;
      return await onClinic(d, clinicId, async (tx) => {
        const a = await actor(c, tx);
        if (!force) {
          // Same phone number, or the same name spelled any way: ask before making a second file.
          const folded = foldSearch(v.fullName);
          const dupes = await tx<PatientRow[]>`
            ${patientSelect(tx)} WHERE p.archived_at IS NULL AND (
              (${v.phone}::text IS NOT NULL AND (p.phone = ${v.phone} OR p.phone2 = ${v.phone}))
              OR p.search_text = ${folded} OR p.search_text LIKE ${folded + " %"})
            ORDER BY p.updated_at DESC LIMIT 5`;
          if (dupes.length > 0) return err(c, "POSSIBLE_DUPLICATE", 409, { candidates: dupes.map(patientDto) });
        }
        const [r] = await tx<{ id: string }[]>`
          INSERT INTO medlink.patients (full_name, sex, birth_date, birth_date_estimated, phone, phone2, national_id, insurance_no, address, occupation,
                                        marital_status, blood_type, notes, search_text, created_by)
          VALUES (${v.fullName}, ${v.sex}, ${v.birthDate}, ${v.estimated}, ${v.phone}, ${v.phone2}, ${v.nationalId}, ${v.insuranceNo}, ${v.address}, ${v.occupation},
                  ${v.maritalStatus}, ${v.bloodType}, ${v.notes}, ${patientSearchText(v)}, ${a.id})
          RETURNING id`;
        await activity(tx, a, "patient_create", r.id);
        return json(c, { patient: patientDto((await onePatient(tx, r.id))!) }, 201);
      });
    }));

  // The whole record. Opening it is written to the clinic's activity log.
  route(app, "GET", "/clinic/patients/:id", permission("ClinicPatientsRead"), (c) =>
    guarded(c, async () => {
      const { p, clinicId } = clinicOf(c);
      const clinical = has(p.roles, "ClinicClinicalRead");
      return await onClinic(deps(c), clinicId, async (tx) => {
        const pt = await onePatient(tx, c.req.param("id")!);
        if (!pt) return err(c, "NOT_FOUND", 404);
        const a = await actor(c, tx);
        await activity(tx, a, "patient_open", pt.id);
        const out: Record<string, unknown> = { patient: patientDto(pt), ...(await historyOf(tx, pt.id, clinical)), ...(await paymentsOf(tx, pt.id)) };
        if (clinical) {
          out.visits = (await tx<VisitRow[]>`${visitSelect(tx)} WHERE patient_id = ${pt.id} ORDER BY visit_at DESC LIMIT 200`).map(visitDto);
          const rxs = await tx<RxRow[]>`${rxSelect(tx)} WHERE r.patient_id = ${pt.id} ORDER BY r.issued_at DESC LIMIT 200`;
          const sent = await sentFor(c, clinicId, rxs.map((r) => r.id));
          out.prescriptions = await Promise.all(rxs.map((r) => rxOut(c, clinicId, r, sent)));
        }
        return json(c, out);
      });
    }));

  // The doctor downloaded the whole file as a PDF (made in the browser from the record above): written to the activity log.
  route(app, "POST", "/clinic/patients/:id/export", permission("ClinicClinicalRead"), (c) =>
    guarded(c, async () => {
      const { clinicId } = clinicOf(c);
      return await onClinic(deps(c), clinicId, async (tx) => {
        const pt = await onePatient(tx, c.req.param("id")!);
        if (!pt) return err(c, "NOT_FOUND", 404);
        await activity(tx, await actor(c, tx), "patient_export", pt.id);
        return c.body(null, 204);
      });
    }));

  route(app, "PATCH", "/clinic/patients/:id", permission("ClinicPatientsWrite"), (c) =>
    guarded(c, async () => {
      const { clinicId } = clinicOf(c);
      const d = deps(c);
      const v = parsePatient(await body(c), todayIso(d.now()));
      return await onClinic(d, clinicId, async (tx) => {
        const pt = await onePatient(tx, c.req.param("id")!);
        if (!pt) return err(c, "NOT_FOUND", 404);
        const a = await actor(c, tx);
        await tx`
          UPDATE medlink.patients SET full_name = ${v.fullName}, sex = ${v.sex}, birth_date = ${v.birthDate}, birth_date_estimated = ${v.estimated},
                 phone = ${v.phone}, phone2 = ${v.phone2}, national_id = ${v.nationalId}, insurance_no = ${v.insuranceNo}, address = ${v.address}, occupation = ${v.occupation},
                 marital_status = ${v.maritalStatus}, blood_type = ${v.bloodType}, notes = ${v.notes},
                 search_text = ${patientSearchText(v)}, updated_at = now()
          WHERE id = ${pt.id}`;
        await activity(tx, a, "patient_edit", pt.id);
        return json(c, { patient: patientDto((await onePatient(tx, pt.id))!) });
      });
    }));

  // Allergies, medical history and regular medicines: add, change, remove.
  for (const k of History) {
    route(app, "POST", `/clinic/patients/:id/${k.path}`, permission("ClinicClinicalWrite"), (c) =>
      guarded(c, async () => {
        const { clinicId } = clinicOf(c);
        const v = k.parse(await body(c));
        return await onClinic(deps(c), clinicId, async (tx) => {
          const pt = await onePatient(tx, c.req.param("id")!);
          if (!pt) return err(c, "NOT_FOUND", 404);
          const a = await actor(c, tx);
          const row = { patient_id: pt.id, created_by: a.id, ...v };
          const [r] = await tx<{ id: string }[]>`INSERT INTO ${tx("medlink." + k.table)} ${tx(row)} RETURNING id`;
          await tx`UPDATE medlink.patients SET updated_at = now() WHERE id = ${pt.id}`;
          await activity(tx, a, `${k.table}_add`, pt.id, r.id);
          return json(c, { id: r.id, ...(await historyOf(tx, pt.id, true)) }, 201);
        });
      }));
    route(app, "PATCH", `/clinic/patients/:id/${k.path}/:item`, permission("ClinicClinicalWrite"), (c) =>
      guarded(c, async () => {
        const { clinicId } = clinicOf(c);
        const v = k.parse(await body(c));
        const item = c.req.param("item")!;
        return await onClinic(deps(c), clinicId, async (tx) => {
          const pt = await onePatient(tx, c.req.param("id")!);
          if (!pt || !isUuid(item)) return err(c, "NOT_FOUND", 404);
          const a = await actor(c, tx);
          const set = k.table === "allergies" ? v : { ...v, updated_at: new Date() };
          const r = await tx`UPDATE ${tx("medlink." + k.table)} SET ${tx(set)} WHERE id = ${item} AND patient_id = ${pt.id}`;
          if (r.count === 0) return err(c, "NOT_FOUND", 404);
          await activity(tx, a, `${k.table}_edit`, pt.id, item);
          return json(c, await historyOf(tx, pt.id, true));
        });
      }));
    route(app, "DELETE", `/clinic/patients/:id/${k.path}/:item`, permission("ClinicClinicalWrite"), (c) =>
      guarded(c, async () => {
        requireJsonType(c);
        const { clinicId } = clinicOf(c);
        const item = c.req.param("item")!;
        return await onClinic(deps(c), clinicId, async (tx) => {
          const pt = await onePatient(tx, c.req.param("id")!);
          if (!pt || !isUuid(item)) return err(c, "NOT_FOUND", 404);
          const a = await actor(c, tx);
          const r = await tx`DELETE FROM ${tx("medlink." + k.table)} WHERE id = ${item} AND patient_id = ${pt.id}`;
          if (r.count === 0) return err(c, "NOT_FOUND", 404);
          await activity(tx, a, `${k.table}_remove`, pt.id, item);
          return json(c, await historyOf(tx, pt.id, true));
        });
      }));
  }

  // A visit, optionally with its prescription, in one step.
  route(app, "POST", "/clinic/patients/:id/visits", permission("ClinicClinicalWrite"), (c) =>
    guarded(c, async () => {
      const { clinicId } = clinicOf(c);
      const d = deps(c);
      const b = await body(c);
      const v = parseVisit(b);
      const rxBody = object(b, "prescription");
      const rx = rxBody ? parseRx(rxBody) : null;
      const send = rxBody ? parseSend(rxBody) : null;
      const payBody = object(b, "payment");
      const pay = payBody ? parsePayment(payBody) : null;
      if (v.visitAt !== null && v.visitAt.getTime() > d.now().getTime() + 5 * 60_000) throw new Invalid("visitAt");
      if (send) await checkPharmacy(c, clinicId, send.pharmacyId);
      const out = await onClinic(d, clinicId, async (tx) => {
        const pt = await onePatient(tx, c.req.param("id")!);
        if (!pt) return null;
        const a = await actor(c, tx);
        const [r] = await tx<{ id: string }[]>`
          INSERT INTO medlink.visits (patient_id, visit_at, doctor_id, doctor_name, complaint, history, examination, diagnosis, plan,
                                      bp_sys, bp_dia, pulse, temp_c, weight_kg, height_cm, spo2, glucose, follow_up, created_by, updated_by)
          VALUES (${pt.id}, ${v.visitAt ?? d.now()}, ${a.id}, ${a.name}, ${v.complaint}, ${v.history}, ${v.examination}, ${v.diagnosis}, ${v.plan},
                  ${v.bpSys}, ${v.bpDia}, ${v.pulse}, ${v.tempC}, ${v.weightKg}, ${v.heightCm}, ${v.spo2}, ${v.glucose}, ${v.followUp}, ${a.id}, ${a.id})
          RETURNING id`;
        let rxId: string | null = null;
        if (rx) rxId = await insertRx(tx, a, pt.id, r.id, rx);
        await tx`UPDATE medlink.patients SET updated_at = now() WHERE id = ${pt.id}`;
        await activity(tx, a, "visit_create", pt.id, r.id);
        if (pay) await savePayment(tx, a, pt.id, r.id, pay);
        if (rxId) await activity(tx, a, "prescription_create", pt.id, rxId);
        const [visit] = await tx<VisitRow[]>`${visitSelect(tx)} WHERE id = ${r.id}`;
        const prescription = rxId ? (await tx<RxRow[]>`${rxSelect(tx)} WHERE r.id = ${rxId}`)[0] : null;
        return { visit, prescription, a };
      });
      if (!out) return err(c, "NOT_FOUND", 404);
      const sendError = send && out.prescription ? await sendRx(c, clinicId, out.a, out.prescription.id, send.pharmacyId) : null;
      return json(c, {
        visit: visitDto(out.visit),
        prescription: out.prescription ? await rxOut(c, clinicId, out.prescription) : null,
        ...(sendError ? { sendError } : {}),
      }, 201);
    }));

  // Corrections: by the doctor who wrote the visit, or the manager. Every change is in the activity log.
  route(app, "PATCH", "/clinic/patients/:id/visits/:visit", permission("ClinicClinicalWrite"), (c) =>
    guarded(c, async () => {
      const { p, clinicId } = clinicOf(c);
      const v = parseVisit(await body(c));
      const visitId = c.req.param("visit")!;
      return await onClinic(deps(c), clinicId, async (tx) => {
        const pt = await onePatient(tx, c.req.param("id")!);
        if (!pt || !isUuid(visitId)) return err(c, "NOT_FOUND", 404);
        const [cur] = await tx<{ doctor_id: string | null }[]>`SELECT doctor_id FROM medlink.visits WHERE id = ${visitId} AND patient_id = ${pt.id} FOR UPDATE`;
        if (!cur) return err(c, "NOT_FOUND", 404);
        if (cur.doctor_id !== p.userId && !p.roles.includes(Roles.clinicManager)) return err(c, "NOT_AUTHOR", 403);
        const a = await actor(c, tx);
        await tx`
          UPDATE medlink.visits SET complaint = ${v.complaint}, history = ${v.history}, examination = ${v.examination}, diagnosis = ${v.diagnosis},
                 plan = ${v.plan}, bp_sys = ${v.bpSys}, bp_dia = ${v.bpDia}, pulse = ${v.pulse}, temp_c = ${v.tempC}, weight_kg = ${v.weightKg},
                 height_cm = ${v.heightCm}, spo2 = ${v.spo2}, glucose = ${v.glucose}, follow_up = ${v.followUp},
                 updated_at = now(), updated_by = ${a.id}
          WHERE id = ${visitId}`;
        await activity(tx, a, "visit_edit", pt.id, visitId);
        const [visit] = await tx<VisitRow[]>`${visitSelect(tx)} WHERE id = ${visitId}`;
        return json(c, { visit: visitDto(visit) });
      });
    }));

  // What the patient paid for a visit: recorded or corrected by the doctor, the manager or reception.
  route(app, "PUT", "/clinic/patients/:id/visits/:visit/payment", permission("ClinicPatientsWrite"), (c) =>
    guarded(c, async () => {
      const { clinicId } = clinicOf(c);
      const v = parsePayment(await body(c));
      const visitId = c.req.param("visit")!;
      return await onClinic(deps(c), clinicId, async (tx) => {
        const pt = await onePatient(tx, c.req.param("id")!);
        if (!pt || !isUuid(visitId)) return err(c, "NOT_FOUND", 404);
        const [visit] = await tx`SELECT 1 FROM medlink.visits WHERE id = ${visitId} AND patient_id = ${pt.id} FOR UPDATE`;
        if (!visit) return err(c, "NOT_FOUND", 404);
        await savePayment(tx, await actor(c, tx), pt.id, visitId, v);
        return json(c, await paymentsOf(tx, pt.id));
      });
    }));

  route(app, "POST", "/clinic/patients/:id/prescriptions", permission("ClinicClinicalWrite"), (c) =>
    guarded(c, async () => {
      const { clinicId } = clinicOf(c);
      const b = await body(c);
      const rx = parseRx(b);
      const send = parseSend(b);
      const visitId = line(b, "visitId", 36);
      if (send) await checkPharmacy(c, clinicId, send.pharmacyId);
      const out = await onClinic(deps(c), clinicId, async (tx) => {
        const pt = await onePatient(tx, c.req.param("id")!);
        if (!pt) return null;
        if (visitId !== null) {
          const [v] = isUuid(visitId) ? await tx`SELECT 1 FROM medlink.visits WHERE id = ${visitId} AND patient_id = ${pt.id}` : [];
          if (!v) throw new Invalid("visitId");
        }
        const a = await actor(c, tx);
        const id = await insertRx(tx, a, pt.id, visitId, rx);
        await tx`UPDATE medlink.patients SET updated_at = now() WHERE id = ${pt.id}`;
        await activity(tx, a, "prescription_create", pt.id, id);
        const [r] = await tx<RxRow[]>`${rxSelect(tx)} WHERE r.id = ${id}`;
        return { r, a };
      });
      if (!out) return err(c, "NOT_FOUND", 404);
      const sendError = send ? await sendRx(c, clinicId, out.a, out.r.id, send.pharmacyId) : null;
      return json(c, { prescription: await rxOut(c, clinicId, out.r), ...(sendError ? { sendError } : {}) }, 201);
    }));

  // Sending an existing prescription (or sending it elsewhere): the doctor confirms the patient agreed.
  route(app, "POST", "/clinic/patients/:id/prescriptions/:rx/send", permission("ClinicClinicalWrite"), (c) =>
    guarded(c, async () => {
      const { clinicId } = clinicOf(c);
      const send = parseSend({ send: await body(c) })!;
      const rxId = c.req.param("rx")!;
      await checkPharmacy(c, clinicId, send.pharmacyId);
      const out = await onClinic(deps(c), clinicId, async (tx) => {
        const pt = await onePatient(tx, c.req.param("id")!);
        if (!pt || !isUuid(rxId)) return "NOT_FOUND";
        const [r] = await tx<RxRow[]>`${rxSelect(tx)} WHERE r.id = ${rxId} AND r.patient_id = ${pt.id}`;
        if (!r) return "NOT_FOUND";
        if (r.voided_at !== null) return "ALREADY_VOIDED";
        return { r, a: await actor(c, tx) };
      });
      if (out === "NOT_FOUND") return err(c, out, 404);
      if (out === "ALREADY_VOIDED") return err(c, out, 409);
      const e = await sendRx(c, clinicId, out.a, rxId, send.pharmacyId);
      if (e) return err(c, e, 409);
      return json(c, { prescription: await rxOut(c, clinicId, out.r) });
    }));

  // The pharmacies this clinic works with, and the directory of open pharmacies to choose from.
  route(app, "GET", "/clinic/pharmacies", permission("ClinicClinicalWrite"), (c) =>
    guarded(c, async () => {
      const { clinicId } = clinicOf(c);
      const rows = await deps(c).db.run(Scopes.clinic(clinicId), (tx) => tx<{ id: string; name: string; city: string | null; address: string | null; phone: string | null; linked: boolean }[]>`
        SELECT ph.id, ph.name, ph.city, ph.address, ph.phone,
               EXISTS (SELECT 1 FROM clinic_pharmacies cp WHERE cp.clinic_id = ${clinicId} AND cp.pharmacy_id = ph.id) AS linked
        FROM pharmacies ph WHERE ph.status = 'active' ORDER BY ph.city NULLS LAST, ph.name`);
      return json(c, { pharmacies: rows });
    }));

  route(app, "PUT", "/clinic/pharmacies/:pharmacy", permission("ClinicClinicalWrite"), (c) =>
    guarded(c, async () => {
      requireJsonType(c);
      const { p, clinicId } = clinicOf(c);
      const id = c.req.param("pharmacy")!;
      const ok = await deps(c).db.run(Scopes.clinic(clinicId), async (tx) => {
        const [ph] = await tx`SELECT 1 FROM pharmacies WHERE id = ${id} AND status = 'active'`;
        if (!ph) return false;
        const r = await tx`INSERT INTO clinic_pharmacies (clinic_id, pharmacy_id, added_by) VALUES (${clinicId}, ${id}, ${p.userId}) ON CONFLICT DO NOTHING`;
        if (r.count > 0) await audit(tx, p.userId, null, "clinic_pharmacy_add", id, { clinic: clinicId });
        return true;
      });
      return ok ? c.body(null, 204) : err(c, "NOT_FOUND", 404);
    }));

  // Removing a pharmacy from the list; prescriptions already sent there stay there.
  route(app, "DELETE", "/clinic/pharmacies/:pharmacy", permission("ClinicClinicalWrite"), (c) =>
    guarded(c, async () => {
      requireJsonType(c);
      const { p, clinicId } = clinicOf(c);
      const id = c.req.param("pharmacy")!;
      await deps(c).db.run(Scopes.clinic(clinicId), async (tx) => {
        const r = await tx`DELETE FROM clinic_pharmacies WHERE clinic_id = ${clinicId} AND pharmacy_id = ${id}`;
        if (r.count > 0) await audit(tx, p.userId, null, "clinic_pharmacy_remove", id, { clinic: clinicId });
      });
      return c.body(null, 204);
    }));

  route(app, "POST", "/clinic/patients/:id/prescriptions/:rx/void", permission("ClinicClinicalWrite"), (c) =>
    guarded(c, async () => {
      const { p, clinicId } = clinicOf(c);
      const reason = line(await body(c), "reason", 300, true);
      const rxId = c.req.param("rx")!;
      return await onClinic(deps(c), clinicId, async (tx) => {
        const pt = await onePatient(tx, c.req.param("id")!);
        if (!pt || !isUuid(rxId)) return err(c, "NOT_FOUND", 404);
        const [cur] = await tx<{ doctor_id: string | null; voided_at: Date | null }[]>`
          SELECT doctor_id, voided_at FROM medlink.prescriptions WHERE id = ${rxId} AND patient_id = ${pt.id} FOR UPDATE`;
        if (!cur) return err(c, "NOT_FOUND", 404);
        if (cur.voided_at !== null) return err(c, "ALREADY_VOIDED", 409);
        if (cur.doctor_id !== p.userId && !p.roles.includes(Roles.clinicManager)) return err(c, "NOT_AUTHOR", 403);
        const a = await actor(c, tx);
        await tx`UPDATE medlink.prescriptions SET voided_at = now(), voided_by = ${a.id}, void_reason = ${reason} WHERE id = ${rxId}`;
        await activity(tx, a, "prescription_void", pt.id, rxId);
        await deps(c).db.run(Scopes.clinic(clinicId), (t) => t`
          UPDATE rx_routes SET status = 'cancelled', cancelled_at = now(), cancel_reason = 'voided'
          WHERE clinic_id = ${clinicId} AND rx_id = ${rxId}::uuid AND status = 'sent'`);
        const [r] = await tx<RxRow[]>`${rxSelect(tx)} WHERE r.id = ${rxId}`;
        return json(c, { prescription: await rxOut(c, clinicId, r) });
      });
    }));

  // Suggestions while writing a prescription: the drugs this clinic has prescribed, with their most usual dosing.
  route(app, "GET", "/clinic/drugs", permission("ClinicClinicalWrite"), (c) =>
    guarded(c, async () => {
      const { clinicId } = clinicOf(c);
      const q = (c.req.query("q") ?? "").trim().toLowerCase().slice(0, 60);
      return await onClinic(deps(c), clinicId, async (tx) => {
        const rows = await tx<{ drug: string; dose: string | null; frequency: string | null; duration: string | null; uses: number }[]>`
          SELECT DISTINCT ON (lower(i.drug)) i.drug, i.dose, i.frequency, i.duration,
                 (count(*) OVER (PARTITION BY lower(i.drug)))::int AS uses
          FROM medlink.prescription_items i JOIN medlink.prescriptions r ON r.id = i.prescription_id
          WHERE r.voided_at IS NULL AND (${q} = '' OR lower(i.drug) LIKE ${"%" + q.replace(/[\\%_]/g, (m) => "\\" + m) + "%"})
          ORDER BY lower(i.drug), r.issued_at DESC`;
        rows.sort((a, b) => b.uses - a.uses || a.drug.localeCompare(b.drug));
        return json(c, { drugs: rows.slice(0, 12) });
      });
    }));

  // What prescriptions print: the clinic's name, specialty, phone, address and a footer line.
  route(app, "GET", "/clinic/settings", permission("ClinicPatientsRead"), (c) =>
    guarded(c, async () => {
      const { clinicId } = clinicOf(c);
      const name = await clinicName(c, clinicId);
      return await onClinic(deps(c), clinicId, async (tx) => json(c, { print: await printSettings(tx, name) }));
    }));

  route(app, "PUT", "/clinic/settings", permission("ClinicSettings"), (c) =>
    guarded(c, async () => {
      const { clinicId } = clinicOf(c);
      const b = await body(c);
      const v = {
        printName: line(b, "printName", 120, true),
        printSpecialty: line(b, "printSpecialty", 160),
        printPhone: line(b, "printPhone", 60),
        printAddress: line(b, "printAddress", 200),
        printFooter: line(b, "printFooter", 300),
      };
      const fields = printFieldsInput(b);
      const logo = printLogoInput(b);
      const name = await clinicName(c, clinicId);
      return await onClinic(deps(c), clinicId, async (tx) => {
        const a = await actor(c, tx);
        for (const [field, key] of Object.entries(PrintKeys)) {
          const value = v[field as keyof typeof v];
          if (value === null) await tx`DELETE FROM medlink.meta WHERE key = ${key}`;
          else await tx`INSERT INTO medlink.meta (key, value) VALUES (${key}, ${value})
                        ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = now()`;
        }
        if (logo === null) await tx`DELETE FROM medlink.meta WHERE key = 'print_logo'`;
        else if (logo !== undefined) {
          await tx`INSERT INTO medlink.meta (key, value) VALUES ('print_logo', ${logo})
                   ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = now()`;
        }
        if (fields !== undefined) {
          await tx`INSERT INTO medlink.meta (key, value) VALUES ('print_fields', ${fields})
                   ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = now()`;
        }
        await activity(tx, a, "settings_edit", null);
        return json(c, { print: await printSettings(tx, name) });
      });
    }));

  // The caller's own name, title and licence number (printed on their prescriptions).
  route(app, "PATCH", "/clinic/profile", permission("ClinicPatientsRead"), (c) =>
    guarded(c, async () => {
      const { p, clinicId } = clinicOf(c);
      const b = await body(c);
      const displayName = line(b, "displayName", 120, true)!;
      if (displayName.length < 2) throw new Invalid("displayName");
      const title = line(b, "title", 120), licenseNo = line(b, "licenseNo", 60);
      const d = deps(c);
      await d.db.run(Scopes.clinic(clinicId), (tx) => tx`UPDATE users SET display_name = ${displayName}, updated_at = now() WHERE id = ${p.userId}`);
      return await onClinic(d, clinicId, async (tx) => {
        const a = await actor(c, tx);
        await tx`UPDATE medlink.staff SET title = ${title}, license_no = ${licenseNo}, updated_at = now() WHERE user_id = ${a.id}`;
        return json(c, { me: { id: p.userId, email: p.email, displayName, roles: p.roles, title, licenseNo } });
      });
    }));

  // ---------------------------------------------------------------- the clinic's team (manager)
  route(app, "GET", "/clinic/team", permission("ClinicTeamManage"), (c) =>
    guarded(c, async () => {
      const { clinicId } = clinicOf(c);
      const d = deps(c);
      const users = await d.db.run(Scopes.clinic(clinicId), (tx) => listClinicUsers(tx, clinicId));
      const staff = await onClinic(d, clinicId, (tx) => tx<StaffRow[]>`SELECT user_id, title, license_no FROM medlink.staff`);
      const by = new Map(staff.map((s) => [s.user_id, s]));
      return json(c, { team: users.map((u) => teamDto(u, by.get(u.id))) });
    }));

  route(app, "POST", "/clinic/team", permission("ClinicTeamManage"), (c) =>
    guarded(c, async () => {
      const { p, clinicId } = clinicOf(c);
      const d = deps(c);
      if (!d.config.clinicWebUrl) return err(c, "NOT_CONFIGURED", 503);
      const b = await body(c);
      const email = line(b, "email", 254, true)!;
      if (!isEmail(email)) throw new Invalid("email");
      const displayName = line(b, "displayName", 120, true)!;
      if (displayName.length < 2) throw new Invalid("displayName");
      const role = oneOf(b, "role", ClinicRoleList, true)!;
      const title = line(b, "title", 120), licenseNo = line(b, "licenseNo", 60);
      let created;
      try {
        created = await d.db.run(Scopes.clinic(clinicId), (tx) => inviteClinicUser(d, tx, clinicId, email, displayName, role, p.userId));
      } catch (e) {
        if (isUniqueViolation(e)) return err(c, "EMAIL_TAKEN", 409);
        throw e;
      }
      if (created.error !== null) return err(c, created.error, 409);
      const userId = created.userId;
      await onClinic(d, clinicId, async (tx) => {
        const a = await actor(c, tx);
        await tx`INSERT INTO medlink.staff (user_id, display_name, role, title, license_no) VALUES (${userId}, ${displayName}, ${role}, ${title}, ${licenseNo})
                 ON CONFLICT (user_id) DO UPDATE SET display_name = excluded.display_name, role = excluded.role, title = excluded.title, license_no = excluded.license_no`;
        await activity(tx, a, "team_invite", null, userId);
      });
      return json(c, { id: userId, emailSent: await trySend(d.email, created.mail) }, 201);
    }));

  route(app, "PATCH", "/clinic/team/:id", permission("ClinicTeamManage"), (c) =>
    guarded(c, async () => {
      const { p, clinicId } = clinicOf(c);
      const d = deps(c);
      const id = c.req.param("id")!;
      const b = await body(c);
      const displayName = line(b, "displayName", 120);
      if (displayName !== null && displayName.length < 2) throw new Invalid("displayName");
      const role = oneOf(b, "role", ClinicRoleList);
      const disabled = flag(b, "disabled");
      const title = line(b, "title", 120), licenseNo = line(b, "licenseNo", 60);
      if (id === p.userId && (role !== null || disabled !== null)) return err(c, "CANNOT_CHANGE_SELF", 409);
      const r = await d.db.run(Scopes.clinic(clinicId), async (tx) => {
        const [u] = await tx<{ id: string; status: string; role: string | null; display_name: string | null }[]>`
          SELECT u.id, u.status, u.display_name, (SELECT role FROM user_roles r WHERE r.user_id = u.id LIMIT 1) AS role
          FROM users u WHERE u.id = ${id} AND u.clinic_id = ${clinicId} FOR UPDATE`;
        if (!u) return null;
        if (displayName !== null) await tx`UPDATE users SET display_name = ${displayName}, updated_at = now() WHERE id = ${id}`;
        if (role !== null && role !== u.role) {
          await tx`DELETE FROM user_roles WHERE user_id = ${id}`;
          await tx`INSERT INTO user_roles (user_id, role) VALUES (${id}, ${role})`;
          await revokeUserSessions(tx, id, "role_changed");
          await audit(tx, p.userId, null, "clinic_user_role", id, { clinic: clinicId, from: u.role, to: role });
        }
        if (disabled !== null && disabled !== (u.status === "disabled")) {
          await tx`UPDATE users SET updated_at = now(), status = CASE WHEN ${disabled}::boolean THEN 'disabled'
                     WHEN password_hash IS NOT NULL THEN 'active' ELSE 'pending' END WHERE id = ${id}`;
          if (disabled) await revokeUserSessions(tx, id, "user_disabled");
          await audit(tx, p.userId, null, disabled ? "clinic_user_disable" : "clinic_user_enable", id, { clinic: clinicId });
        }
        return { role: role ?? u.role ?? Roles.clinicReception, name: displayName ?? u.display_name ?? "" };
      });
      if (r === null) return err(c, "NOT_FOUND", 404);
      await onClinic(d, clinicId, async (tx) => {
        const a = await actor(c, tx);
        await tx`INSERT INTO medlink.staff (user_id, display_name, role, title, license_no, active)
                 VALUES (${id}, ${r.name.length >= 2 ? r.name : "—"}, ${r.role}, ${title}, ${licenseNo}, ${disabled !== true})
                 ON CONFLICT (user_id) DO UPDATE SET display_name = excluded.display_name, role = excluded.role,
                   title = excluded.title, license_no = excluded.license_no, active = excluded.active, updated_at = now()`;
        await activity(tx, a, "team_edit", null, id);
      });
      const users = await d.db.run(Scopes.clinic(clinicId), (tx) => listClinicUsers(tx, clinicId));
      const u = users.find((x) => x.id === id)!;
      return json(c, { member: teamDto(u, { user_id: id, title, license_no: licenseNo }) });
    }));

  // A new activation link (not signed in yet) or a password-reset link.
  route(app, "POST", "/clinic/team/:id/link", permission("ClinicTeamManage"), (c) =>
    guarded(c, async () => {
      requireJsonType(c);
      const { p, clinicId } = clinicOf(c);
      const d = deps(c);
      const id = c.req.param("id")!;
      if (id === p.userId) return err(c, "CANNOT_CHANGE_SELF", 409);
      const mail = await d.db.run(Scopes.clinic(clinicId), async (tx) => {
        const [u] = await tx<{ id: string; email: string; status: string }[]>`
          SELECT id, email::text AS email, status FROM users WHERE id = ${id} AND clinic_id = ${clinicId} FOR UPDATE`;
        if (!u || u.status === "disabled") return null;
        return await sendUserLink(d, tx, { ...u, roles: [], department_ids: [], has2fa: false, created_at: new Date(), last_seen_at: null }, null, p);
      });
      if (mail === null) return err(c, "NOT_FOUND", 404);
      return json(c, { status: "ok", emailSent: await trySend(d.email, mail) });
    }));

  // Who opened or changed what, newest first (manager).
  route(app, "GET", "/clinic/activity", permission("ClinicTeamManage"), (c) =>
    guarded(c, async () => {
      const { clinicId } = clinicOf(c);
      return await onClinic(deps(c), clinicId, async (tx) => {
        const rows = await tx<{ at: Date; actor_name: string | null; action: string; patient_id: string | null; full_name: string | null; file_no: number | null; support: boolean }[]>`
          SELECT a.at, a.actor_name, a.action, a.patient_id, p.full_name, p.file_no, a.support
          FROM medlink.activity a LEFT JOIN medlink.patients p ON p.id = a.patient_id
          ORDER BY a.at DESC LIMIT 200`;
        return json(c, {
          activity: rows.map((r) => ({
            at: r.at.toISOString(), actor: r.actor_name, action: r.action, patientId: r.patient_id, patientName: r.full_name, fileNo: r.file_no, support: r.support,
          })),
        });
      });
    }));
}

/**
 * The page the prescription's QR code opens (medlink.website/rx/<token>), for anyone holding the paper: is it genuine,
 * and is it still valid. It answers with the clinic, the doctor, the date and how many medicines, never the patient or
 * the medicines. A token that is not signed by MEDLINK is refused before any clinic database is asked.
 */
export function clinicRxPublicRoutes(app: Hono<Env>) {
  route(app, "GET", "/public/rx/:token", anonymous, (c) =>
    guarded(c, async () => {
      c.header("Cache-Control", "no-store");
      const t = await readRxToken(deps(c).config, c.req.param("token")!);
      if (!t) return err(c, "NOT_FOUND", 404);
      const [reg] = await deps(c).db.run(Scopes.system, (tx) => tx<{ name: string }[]>`SELECT name FROM clinics WHERE id = ${t.clinicId}`);
      if (!reg) return err(c, "NOT_FOUND", 404);
      return await onClinic(deps(c), t.clinicId, async (tx) => {
        const [r] = await tx<{ doctor_name: string | null; doctor_title: string | null; issued_at: Date; voided_at: Date | null; items: number }[]>`
          SELECT r.doctor_name, r.doctor_title, r.issued_at, r.voided_at,
                 (SELECT count(*)::int FROM medlink.prescription_items i WHERE i.prescription_id = r.id) AS items
          FROM medlink.prescriptions r WHERE r.id = ${t.rxId}`;
        if (!r) return err(c, "NOT_FOUND", 404);
        const print = await printSettings(tx, reg.name);
        return json(c, {
          status: r.voided_at === null ? "valid" : "voided",
          clinic: { name: print.printName, specialty: print.printSpecialty },
          doctorName: r.doctor_name,
          doctorTitle: r.doctor_title,
          issuedAt: r.issued_at.toISOString(),
          items: r.items,
        });
      });
    }));
}
