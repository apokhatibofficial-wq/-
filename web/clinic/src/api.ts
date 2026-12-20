// The clinic panel's view of the API (supabase/functions/api/src/routes/clinic.ts).
import { api } from '@medlink/shared/api';

export type Sex = 'male' | 'female';
export type Patient = {
  id: string; fileNo: number; fullName: string; sex: Sex | null; birthDate: string | null; birthDateEstimated: boolean;
  phone: string | null; phone2: string | null; nationalId: string | null; insuranceNo: string | null; address: string | null; occupation: string | null;
  maritalStatus: 'single' | 'married' | 'divorced' | 'widowed' | null; bloodType: string | null; notes: string | null;
  createdAt: string; updatedAt: string; lastVisitAt: string | null; visitCount: number; allergyCount: number;
};
export type Allergy = { id: string; substance: string; reaction: string | null; severity: 'mild' | 'moderate' | 'severe' | 'unknown'; createdAt: string };
export type Condition = { id: string; kind: 'chronic' | 'past' | 'surgical' | 'family'; title: string; since: string | null; notes: string | null; active: boolean };
export type Medication = { id: string; name: string; dose: string | null; frequency: string | null; notes: string | null; active: boolean };
export type Vitals = { bpSys: number | null; bpDia: number | null; pulse: number | null; tempC: number | null; weightKg: number | null; heightCm: number | null; spo2: number | null; glucose: number | null };
export type Visit = {
  id: string; visitAt: string; doctorId: string | null; doctorName: string | null; complaint: string | null; history: string | null;
  examination: string | null; diagnosis: string | null; plan: string | null; vitals: Vitals; followUp: string | null; edited: boolean; updatedAt: string;
};
export type RxItem = { drug: string; dose: string | null; frequency: string | null; duration: string | null; instructions: string | null };
export type Prescription = {
  id: string; visitId: string | null; doctorName: string | null; doctorTitle: string | null; issuedAt: string; notes: string | null;
  voided: boolean; voidReason: string | null; items: RxItem[];
  /** What the paper prints: the QR code's token (medlink.website/rx/<token>) and the 4-digit pickup code. */
  qrToken: string; pickupCode: string;
  /** Its latest sending to a pharmacy (with the patient's consent), or null. */
  sent: RxSent | null;
};
export type RxSent = {
  pharmacyId: string; pharmacyName: string | null; status: 'sent' | 'dispensed' | 'partial' | 'cancelled' | 'expired';
  sentAt: string; dispensedAt: string | null; dispensedBy: string | null; dispensedItems: number[] | null;
};
export type ClinicPharmacy = { id: string; name: string; city: string | null; address: string | null; phone: string | null; linked: boolean };
export type RxSend = { pharmacyId: string; consent: true };
/** What was paid for one visit (Syrian pounds, whole amounts); due = fee - paid. */
export type Payment = { receiptNo: number; currency: 'SYP'; fee: number; paid: number; due: number; note: string | null; updatedAt: string; updatedBy: string | null };
/** Each visit with its payment (or null): only the date and doctor, so reception can take payment. */
export type VisitPayment = { visitId: string; visitAt: string; doctorName: string | null; payment: Payment | null };
export type PaymentTotals = { fee: number; paid: number; due: number };
export type PaymentInput = { fee: number; paid: number; note: string | null };
export type PatientRecord = {
  patient: Patient; allergies: Allergy[]; conditions?: Condition[]; medications?: Medication[]; visits?: Visit[]; prescriptions?: Prescription[];
  payments?: VisitPayment[]; paymentTotals?: PaymentTotals;
};
/** What the doctor may show in the prescription's patient table next to the insurance number (two, chosen in the settings). */
export const PrintFieldChoices = ['date', 'fileNo', 'phone', 'bloodType', 'diagnosis', 'weight', 'allergies'] as const;
export type PrintField = typeof PrintFieldChoices[number];
export type PrintSettings = {
  printName: string; printSpecialty: string | null; printPhone: string | null; printAddress: string | null; printFooter: string | null;
  printFields?: PrintField[];
  /** The clinic's logo (white, transparent PNG) in place of the cross on the letterhead. */
  printLogo?: string | null;
};
export const defaultPrint = (clinicName: string): PrintSettings =>
  ({ printName: clinicName, printSpecialty: null, printPhone: null, printAddress: null, printFooter: null, printFields: ['date', 'fileNo'], printLogo: null });
export type ClinicMe = {
  clinic: { id: string; name: string; ready: boolean; reason?: string };
  me: { id: string; email: string; displayName: string; roles: string[]; title: string | null; licenseNo: string | null };
  print: PrintSettings | null;
};
export type Overview = {
  counts: { patients: number; visitsToday: number; visitsWeek: number; newPatientsMonth: number };
  today: { visitId: string; patientId: string; fullName: string; fileNo: number; visitAt: string; doctorName: string | null }[];
  followUps: { patientId: string; fullName: string; fileNo: number; phone: string | null; followUp: string }[];
  recent: Patient[];
};
export type Member = {
  id: string; email: string; displayName: string; role: string; status: 'pending' | 'active' | 'disabled'; has2fa: boolean;
  title: string | null; licenseNo: string | null; createdAt: string; lastSeenAt: string | null;
};
export type ActivityEntry = { at: string; actor: string | null; action: string; patientId: string | null; patientName: string | null; fileNo: number | null; support: boolean };
export type DrugSuggestion = { drug: string; dose: string | null; frequency: string | null; duration: string | null; uses: number };

export type PatientInput = {
  fullName: string; sex: Sex | null; birthDate: string | null; ageYears: number | null; birthDateEstimated?: boolean;
  phone: string | null; phone2: string | null; nationalId: string | null; insuranceNo: string | null; address: string | null; occupation: string | null;
  maritalStatus: string | null; bloodType: string | null; notes: string | null; force?: boolean;
};
export type VisitInput = {
  complaint: string | null; history: string | null; examination: string | null; diagnosis: string | null; plan: string | null;
  vitals: Partial<Record<keyof Vitals, number | string | null>>; followUp: string | null;
  prescription?: { items: RxItem[]; notes: string | null; send?: RxSend } | null;
  payment?: PaymentInput | null;
};

export const C = {
  me: () => api<ClinicMe>('GET', '/clinic/me'),
  overview: () => api<Overview>('GET', `/clinic/overview?tz=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Damascus')}`),
  patients: (q: string, offset = 0) => api<{ patients: Patient[]; total: number; more: boolean }>('GET', `/clinic/patients?q=${encodeURIComponent(q)}&offset=${offset}`),
  createPatient: (b: PatientInput) => api<{ patient: Patient }>('POST', '/clinic/patients', b),
  updatePatient: (id: string, b: PatientInput) => api<{ patient: Patient }>('PATCH', `/clinic/patients/${id}`, b),
  record: (id: string) => api<PatientRecord>('GET', `/clinic/patients/${id}`),
  addHistory: (id: string, kind: 'allergies' | 'conditions' | 'medications', b: Record<string, unknown>) =>
    api<Partial<PatientRecord>>('POST', `/clinic/patients/${id}/${kind}`, b),
  editHistory: (id: string, kind: 'allergies' | 'conditions' | 'medications', item: string, b: Record<string, unknown>) =>
    api<Partial<PatientRecord>>('PATCH', `/clinic/patients/${id}/${kind}/${item}`, b),
  removeHistory: (id: string, kind: 'allergies' | 'conditions' | 'medications', item: string) =>
    api<Partial<PatientRecord>>('DELETE', `/clinic/patients/${id}/${kind}/${item}`, {}),
  createVisit: (id: string, b: VisitInput) => api<{ visit: Visit; prescription: Prescription | null; sendError?: string }>('POST', `/clinic/patients/${id}/visits`, b),
  updateVisit: (id: string, visit: string, b: VisitInput) => api<{ visit: Visit }>('PATCH', `/clinic/patients/${id}/visits/${visit}`, b),
  createRx: (id: string, b: { visitId: string | null; items: RxItem[]; notes: string | null; send?: RxSend }) => api<{ prescription: Prescription; sendError?: string }>('POST', `/clinic/patients/${id}/prescriptions`, b),
  sendRx: (id: string, rx: string, b: RxSend) => api<{ prescription: Prescription }>('POST', `/clinic/patients/${id}/prescriptions/${rx}/send`, b),
  pharmacies: () => api<{ pharmacies: ClinicPharmacy[] }>('GET', '/clinic/pharmacies'),
  linkPharmacy: (id: string, on: boolean) => api<void>(on ? 'PUT' : 'DELETE', `/clinic/pharmacies/${id}`, {}),
  voidRx: (id: string, rx: string, reason: string) => api<{ prescription: Prescription }>('POST', `/clinic/patients/${id}/prescriptions/${rx}/void`, { reason }),
  drugs: (q: string) => api<{ drugs: DrugSuggestion[] }>('GET', `/clinic/drugs?q=${encodeURIComponent(q)}`),
  settings: () => api<{ print: PrintSettings }>('GET', '/clinic/settings'),
  saveSettings: (b: PrintSettings) => api<{ print: PrintSettings }>('PUT', '/clinic/settings', b),
  profile: (b: { displayName: string; title: string | null; licenseNo: string | null }) => api<{ me: ClinicMe['me'] }>('PATCH', '/clinic/profile', b),
  team: () => api<{ team: Member[] }>('GET', '/clinic/team'),
  invite: (b: { email: string; displayName: string; role: string; title: string | null; licenseNo: string | null }) => api<{ id: string; emailSent: boolean }>('POST', '/clinic/team', b),
  editMember: (id: string, b: Record<string, unknown>) => api<{ member: Member }>('PATCH', `/clinic/team/${id}`, b),
  sendLink: (id: string) => api<{ emailSent: boolean }>('POST', `/clinic/team/${id}/link`, {}),
  activity: () => api<{ activity: ActivityEntry[] }>('GET', '/clinic/activity'),
  savePayment: (id: string, visit: string, b: PaymentInput) =>
    api<{ payments: VisitPayment[]; paymentTotals: PaymentTotals }>('PUT', `/clinic/patients/${id}/visits/${visit}/payment`, b),
  exportLog: (id: string) => api<void>('POST', `/clinic/patients/${id}/export`, {}),
};
