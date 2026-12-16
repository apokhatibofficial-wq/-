// The server-side permission matrix (Company Console › Roles). The UI only mirrors it.
// "◐" (partial) in the design for Support on the audit log means: hospital-related entries only,
// not company-internal ones (sign-ins of company users).

export const Roles = {
  owner: "owner",
  support: "support",
  viewer: "viewer",
  hospAdmin: "hosp_admin",
  reception: "reception",
  scanner: "scanner",
  doctor: "doctor",
  clinicManager: "clinic_manager",
  clinicDoctor: "clinic_doctor",
  clinicReception: "clinic_reception",
  pharmacist: "pharmacist",
} as const;

export const CompanyRoles: readonly string[] = [Roles.owner, Roles.support, Roles.viewer];
export const HospitalRoles: readonly string[] = [Roles.hospAdmin, Roles.reception, Roles.scanner, Roles.doctor];
/** Clinic panel accounts (clinic records, phase 2). */
export const ClinicRoles: readonly string[] = [Roles.clinicManager, Roles.clinicDoctor, Roles.clinicReception];
/** Pharmacy panel accounts (electronic prescriptions, 2026-12-15). */
export const PharmacyRoles: readonly string[] = [Roles.pharmacist];

/** TOTP is mandatory for company users, hospital admins and every clinic and pharmacy account (patients' records). */
export function requiresTotp(roles: readonly string[]): boolean {
  return roles.some((r) => CompanyRoles.includes(r) || r === Roles.hospAdmin || ClinicRoles.includes(r) || PharmacyRoles.includes(r));
}

/**
 * In the order of the .NET enum: the first eight are company permissions, the rest hospital permissions.
 * DoctorProfilesManage (doctor pages, 2026-11-08) and ClinicsManage (clinic records, 2026-12-09) exist only in this API;
 * they are listed last but are company permissions.
 */
export const Permissions = [
  "HospitalsCreateEdit",
  "HospitalsSuspend",
  "RecoverAdminAccess",
  "ViewReports",
  "ViewAuditFull",
  "ViewAuditHospitalOnly",
  "PlatformSettings",
  "ManageTeam",
  "HospitalRead",
  "FormEditPublish",
  "HospitalSettings",
  "BookingsView",
  "CheckIn",
  "AttendanceCorrect",
  "HospitalUsersManage",
  /** Doctor: today's list for their own department(s), without phone numbers (owner's decision). */
  "BookingsViewOwnDepartment",
  /** Doctor profile pages (medlink.website/dr/...): create, edit, publish, delete. Owner only. */
  "DoctorProfilesManage",
  /** Clinic records (2026-12-09): register clinics and connect their own Supabase project and Google Drive. Owner only. */
  "ClinicsManage",
  // Clinic panel (2026-12-12). Held only by clinic accounts.
  /** Find and open patients, and see their allergies (always shown for safety). */
  "ClinicPatientsRead",
  /** Register patients and edit their details. */
  "ClinicPatientsWrite",
  /** Visits, diagnoses, prescriptions, medical history and medicines. */
  "ClinicClinicalRead",
  "ClinicClinicalWrite",
  /** The clinic's staff accounts. */
  "ClinicTeamManage",
  /** What the clinic prints on prescriptions. */
  "ClinicSettings",
  /** Electronic prescriptions (2026-12-15): open pharmacies and their accounts. Owner only (company). */
  "PharmaciesManage",
  /** Pharmacy panel: the prescriptions sent to the pharmacy, and handing them over. Held only by pharmacy accounts. */
  "PharmacyDispense",
] as const;

export type Permission = typeof Permissions[number];

const Map: Record<string, Permission[]> = {
  owner: ["HospitalsCreateEdit", "HospitalsSuspend", "RecoverAdminAccess", "ViewReports", "ViewAuditFull", "ViewAuditHospitalOnly", "PlatformSettings", "ManageTeam", "DoctorProfilesManage", "ClinicsManage", "PharmaciesManage"],
  support: ["RecoverAdminAccess", "ViewReports", "ViewAuditHospitalOnly"],
  viewer: ["ViewReports"],
  hosp_admin: ["HospitalRead", "FormEditPublish", "HospitalSettings", "BookingsView", "CheckIn", "AttendanceCorrect", "HospitalUsersManage"],
  reception: ["HospitalRead", "BookingsView", "CheckIn", "AttendanceCorrect"],
  scanner: ["HospitalRead", "CheckIn"],
  doctor: ["HospitalRead", "BookingsViewOwnDepartment"],
  clinic_manager: ["ClinicPatientsRead", "ClinicPatientsWrite", "ClinicClinicalRead", "ClinicClinicalWrite", "ClinicTeamManage", "ClinicSettings"],
  clinic_doctor: ["ClinicPatientsRead", "ClinicPatientsWrite", "ClinicClinicalRead", "ClinicClinicalWrite"],
  clinic_reception: ["ClinicPatientsRead", "ClinicPatientsWrite"],
  pharmacist: ["PharmacyDispense"],
};

/** Permissions that only company users can hold. */
export function isCompanyPermission(p: Permission): boolean {
  return Permissions.indexOf(p) <= Permissions.indexOf("ManageTeam") || p === "DoctorProfilesManage" || p === "ClinicsManage" || p === "PharmaciesManage";
}

/** Permissions that only clinic accounts can hold. */
export function isClinicPermission(p: Permission): boolean {
  return p.startsWith("Clinic") && p !== "ClinicsManage";
}

/** The account scope a permission belongs to. */
export function permissionScope(p: Permission): Principal["scope"] {
  return isCompanyPermission(p) ? "company" : isClinicPermission(p) ? "clinic" : p === "PharmacyDispense" ? "pharmacy" : "hospital";
}

export function has(roles: readonly string[], p: Permission): boolean {
  return roles.some((r) => (Map[r] ?? []).includes(p));
}

/** Distinct, in the order the .NET API listed them (role by role). */
export function permissionsFor(roles: readonly string[]): Permission[] {
  const out: Permission[] = [];
  for (const r of roles) for (const p of Map[r] ?? []) if (!out.includes(p)) out.push(p);
  return out;
}

/** The authenticated caller, built only from the server-side session row. */
export interface Principal {
  sessionId: string;
  userId: string;
  email: string;
  scope: "company" | "hospital" | "clinic" | "pharmacy";
  hospitalId: string | null;
  clinicId: string | null;
  pharmacyId: string | null;
  roles: string[];
  client: "web" | "windows";
  viaCookie: boolean;
}

export const isCompany = (p: Principal) => p.scope === "company";
