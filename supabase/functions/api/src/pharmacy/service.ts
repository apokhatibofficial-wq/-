// Electronic prescriptions (owner's decisions, 2026-12-15). A prescription stays in the clinic's own database; MEDLINK's
// database keeps only the routing row (rx_routes: which prescription number went to which pharmacy, and whether it
// was handed over). When a pharmacy opens its inbox, the prescriptions are read from the clinics' databases, one query
// per clinic. A clinic whose database cannot be reached shows its prescriptions as unavailable; the rest still load.
import type { AppDeps } from "../http.ts";
import { ClinicUnavailable, onClinic } from "../clinics/connection.ts";

export interface RxContent {
  patient: { fullName: string; birthDate: string | null; birthDateEstimated: boolean; sex: string | null };
  doctorName: string | null;
  doctorTitle: string | null;
  issuedAt: string;
  notes: string | null;
  voided: boolean;
  items: { position: number; drug: string; dose: string | null; frequency: string | null; duration: string | null; instructions: string | null }[];
}

interface Row {
  id: string;
  full_name: string;
  birth_date: string | null;
  birth_date_estimated: boolean;
  sex: string | null;
  doctor_name: string | null;
  doctor_title: string | null;
  issued_at: Date;
  notes: string | null;
  voided_at: Date | null;
  items: RxContent["items"];
}

/** The prescriptions of one clinic, by id. null when the clinic's database cannot be reached right now. */
export async function rxFromClinic(d: AppDeps, clinicId: string, rxIds: string[]): Promise<Map<string, RxContent> | null> {
  if (rxIds.length === 0) return new Map();
  try {
    const rows = await onClinic(d, clinicId, (tx) => tx<Row[]>`
      SELECT r.id, p.full_name, to_char(p.birth_date, 'YYYY-MM-DD') AS birth_date, p.birth_date_estimated, p.sex,
             r.doctor_name, r.doctor_title, r.issued_at, r.notes, r.voided_at,
             coalesce((SELECT json_agg(json_build_object('position', i.position, 'drug', i.drug, 'dose', i.dose, 'frequency', i.frequency,
                                                         'duration', i.duration, 'instructions', i.instructions) ORDER BY i.position)
                       FROM medlink.prescription_items i WHERE i.prescription_id = r.id), '[]'::json) AS items
      FROM medlink.prescriptions r JOIN medlink.patients p ON p.id = r.patient_id
      WHERE r.id = ANY(${rxIds}::uuid[])`);
    return new Map(rows.map((r) => [r.id, {
      patient: { fullName: r.full_name, birthDate: r.birth_date, birthDateEstimated: r.birth_date_estimated, sex: r.sex },
      doctorName: r.doctor_name,
      doctorTitle: r.doctor_title,
      issuedAt: r.issued_at.toISOString(),
      notes: r.notes,
      voided: r.voided_at !== null,
      items: r.items,
    }]));
  } catch (e) {
    if (e instanceof ClinicUnavailable) return null;
    throw e;
  }
}

/** Writes a line in the clinic's own activity log (who handed over which prescription). Best effort. */
export async function clinicActivity(d: AppDeps, clinicId: string, actorId: string, actorName: string, action: string, rxId: string): Promise<void> {
  try {
    await onClinic(d, clinicId, async (tx) => {
      const [r] = await tx<{ patient_id: string }[]>`SELECT patient_id FROM medlink.prescriptions WHERE id = ${rxId}`;
      if (!r) return;
      await tx`INSERT INTO medlink.activity (actor_id, actor_name, action, patient_id, target)
               VALUES (${actorId}, ${actorName.slice(0, 120)}, ${action}, ${r.patient_id}, ${rxId})`;
    });
  } catch (e) {
    if (!(e instanceof ClinicUnavailable)) throw e;
  }
}

/** How long a sent prescription waits at the pharmacy before it is no longer shown or dispensed. */
export const RxWaitDays = 30;
