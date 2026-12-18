// Sending a prescription to one of the clinic's pharmacies, always after asking the patient (owner's decision, 2026-12-15),
// and what became of it there.
import { useEffect, useState } from 'react';
import { ApiError } from '@medlink/shared/api';
import { C, type ClinicPharmacy, type Prescription, type RxSend } from './api';
import { usePanel } from './App';
import { Icon } from './icons';
import { Sheet, failure } from './ui';
import { dateShort, time } from './format';
import type { CText } from './text';

/** The pharmacies this clinic works with (null while loading; [] if the doctor may not send). */
export function useLinkedPharmacies(): ClinicPharmacy[] | null {
  const { can } = usePanel();
  const [list, setList] = useState<ClinicPharmacy[] | null>(can.chart ? null : []);
  useEffect(() => {
    if (!can.chart) return;
    C.pharmacies().then(r => setList(r.pharmacies.filter(p => p.linked))).catch(() => setList([]));
  }, [can.chart]);
  return list;
}

export type SendChoice = { pharmacyId: string; consent: boolean };

/** The refusal of a sending as a sentence. */
export function sendFailure(t: CText, e: unknown): string {
  if (e instanceof ApiError) {
    if (t.ph.errors[e.code]) return t.ph.errors[e.code];
    if ((e.detail as { field?: string } | undefined)?.field === 'consent') return t.ph.errors.consent;
  }
  return failure(t, e).text;
}

export const sendBody = (c: SendChoice): RxSend | undefined => (c.pharmacyId && c.consent ? { pharmacyId: c.pharmacyId, consent: true } : undefined);

/** Pharmacy choice and the patient's consent. Nothing is sent unless both are given. */
export function SendPicker({ list, value, onChange, allowNone = true, exclude }: {
  list: ClinicPharmacy[] | null; value: SendChoice; onChange: (c: SendChoice) => void; allowNone?: boolean; exclude?: string;
}) {
  const { t, go } = usePanel();
  if (list === null) return <div className="cl-skel" style={{ height: 42 }} />;
  const options = list.filter(p => p.id !== exclude);
  if (options.length === 0) {
    return (
      <div className="cl-alert cl-alert-blue" style={{ fontSize: 13.5 }}>
        <Icon name="pill" size={16} />{t.ph.noneLinked}
        <button type="button" className="cl-link" style={{ marginInlineStart: 'auto' }} onClick={() => go({ page: 'settings' })}>{t.ph.toSettings}</button>
      </div>
    );
  }
  return (
    <div className="cl-send">
      <div className="cl-send-opts" role="radiogroup" aria-label={t.ph.section}>
        {allowNone && (
          <label className="cl-send-opt" data-on={value.pharmacyId === '' || undefined}>
            <input type="radio" name="rx-pharmacy" checked={value.pharmacyId === ''} onChange={() => onChange({ pharmacyId: '', consent: false })} />
            <span><b>{t.ph.none}</b></span>
          </label>
        )}
        {options.map(p => (
          <label key={p.id} className="cl-send-opt" data-on={value.pharmacyId === p.id || undefined}>
            <input type="radio" name="rx-pharmacy" checked={value.pharmacyId === p.id} onChange={() => onChange({ pharmacyId: p.id, consent: false })} />
            <span><b>{p.name}</b>{(p.city || p.address) && <small>{[p.city, p.address].filter(Boolean).join(' · ')}</small>}</span>
          </label>
        ))}
      </div>
      {value.pharmacyId !== '' && (
        <label className="cl-consent" data-on={value.consent || undefined}>
          <input type="checkbox" checked={value.consent} onChange={e => onChange({ ...value, consent: e.target.checked })} />
          <span><b>{t.ph.consent}</b><small>{t.ph.consentNote}</small></span>
        </label>
      )}
    </div>
  );
}

/** Sending a prescription that is already written (or sending it elsewhere). */
export function SendSheet({ patientId, rx, onClose, onSent }: { patientId: string; rx: Prescription; onClose: () => void; onSent: (p: Prescription) => void }) {
  const { t, busy: busyScreen } = usePanel();
  const list = useLinkedPharmacies();
  const waitingAt = rx.sent?.status === 'sent' ? rx.sent.pharmacyId : undefined;
  const [v, setV] = useState<SendChoice>({ pharmacyId: '', consent: false });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function send() {
    const b = sendBody(v);
    if (!b) { setErr(t.ph.errors.consent); return; }
    setBusy(true); setErr(null);
    try { onSent((await busyScreen(t.ux.busySend, () => C.sendRx(patientId, rx.id, b))).prescription); } catch (e) { setErr(sendFailure(t, e)); } finally { setBusy(false); }
  }
  return (
    <Sheet small title={t.ph.sendTitle} sub={rx.items.map(i => i.drug).join(' · ')} onClose={onClose}
      foot={<>
        {err && <span className="grow" style={{ color: 'var(--cl-red)' }}>{err}</span>}
        <button className="cl-btn cl-btn-ghost" onClick={onClose}>{t.cancel}</button>
        <button className="cl-btn cl-btn-primary" disabled={busy || !sendBody(v)} onClick={send}><Icon name="check" />{t.ph.sendBtn}</button>
      </>}>
      <SendPicker list={list} value={v} onChange={setV} allowNone={false} exclude={waitingAt} />
    </Sheet>
  );
}

/** One line under the prescription: where it was sent and what the pharmacy did with it. */
export function SentLine({ rx }: { rx: Prescription }) {
  const { t, l } = usePanel();
  const s = rx.sent;
  if (!s) return null;
  const tone = s.status === 'dispensed' ? 'green' : s.status === 'partial' ? 'amber' : s.status === 'sent' ? 'blue' : 'grey';
  const missing = s.status === 'partial' && s.dispensedItems ? rx.items.filter((_, i) => !s.dispensedItems!.includes(i + 1)).map(i => i.drug) : [];
  return (
    <div className="cl-sent" data-tone={tone}>
      <Icon name={s.status === 'dispensed' || s.status === 'partial' ? 'check' : 'pill'} size={16} />
      <div>
        <span><b>{s.pharmacyName ?? '—'}</b> · {t.ph.status[s.status]}</span>
        <small>
          {s.dispensedAt ? `${dateShort(s.dispensedAt, l)} ${time(s.dispensedAt, l)}${s.dispensedBy ? ` · ${t.ph.by} ${s.dispensedBy}` : ''}` : `${dateShort(s.sentAt, l)} ${time(s.sentAt, l)}`}
          {missing.length > 0 && <> · {t.ph.notGiven}: <bdi>{missing.join('، ')}</bdi></>}
        </small>
      </div>
    </div>
  );
}
