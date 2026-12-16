// The pharmacy panel's view of the API (supabase/functions/api/src/routes/pharmacies.ts).
import { api } from '@medlink/shared/api';

export type RxItem = { position: number; drug: string; dose: string | null; frequency: string | null; duration: string | null; instructions: string | null };
export type Entry = {
  id: string;
  status: 'sent' | 'dispensed' | 'partial' | 'cancelled';
  sentAt: string; dispensedAt: string | null; dispensedBy: string | null; dispensedItems: number[] | null;
  codeLocked: boolean;
  clinic: { name: string };
  /** The clinic's server could not be reached just now: the prescription cannot be shown. */
  unavailable: boolean;
  rx: {
    patient: { fullName: string; birthDate: string | null; birthDateEstimated: boolean; sex: 'male' | 'female' | null };
    doctorName: string | null; doctorTitle: string | null; issuedAt: string; notes: string | null; voided: boolean; items: RxItem[];
  } | null;
};
export type PharmacyMe = { pharmacy: { id: string; name: string; city: string | null }; me: { id: string; email: string; displayName: string }; waitDays: number };

export const Ph = {
  me: () => api<PharmacyMe>('GET', '/pharmacy/me'),
  inbox: (view: 'waiting' | 'done') => api<{ entries: Entry[] }>('GET', `/pharmacy/inbox?view=${view}`),
  scan: (code: string) => api<{ entry: Entry; qrToken: string }>('POST', '/pharmacy/scan', { code }),
  dispense: (id: string, b: { items: number[]; pickupCode?: string; qrToken?: string }) => api<{ entry: Entry }>('POST', `/pharmacy/rx/${id}/dispense`, b),
};
