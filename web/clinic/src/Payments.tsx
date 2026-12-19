// What the patient paid for each visit (Syrian pounds, whole amounts): the visit fee, what was paid, the balance, and a
// numbered receipt printed like a prescription. Reception takes payments too, so nothing here shows a visit's
// medical content: only its date and doctor.
import { useState } from 'react';
import { C, type Patient, type PaymentInput, type PaymentTotals, type VisitPayment } from './api';
import { usePanel } from './App';
import { Icon } from './icons';
import { Empty, Field, Sheet, failure } from './ui';
import { dateLong, money, parseAmount, time } from './format';
import type { ReceiptData } from './Paper';

export type PayDraft = { fee: string; paid: string; note: string };
export const emptyPay = (): PayDraft => ({ fee: '', paid: '', note: '' });
const shown = (n: number | null | undefined) => (n == null ? '' : n.toLocaleString('en'));

/** The draft as the API takes it; null when nothing was entered; a field name when an amount is wrong. */
export function payInput(d: PayDraft): PaymentInput | null | { bad: 'fee' | 'paid' | 'overFee' } {
  const fee = parseAmount(d.fee), paid = parseAmount(d.paid);
  if (fee === null && paid === null && !d.note.trim()) return null;
  if (fee === null || Number.isNaN(fee)) return { bad: 'fee' };
  if (paid !== null && Number.isNaN(paid)) return { bad: 'paid' };
  if ((paid ?? 0) > fee) return { bad: 'overFee' };
  return { fee, paid: paid ?? 0, note: d.note.trim() || null };
}

/** Fee, paid (one tap for "paid in full"), the balance as it will be, and a short note. */
export function PaymentFields({ value, onChange, error }: { value: PayDraft; onChange: (d: PayDraft) => void; error?: string | null }) {
  const { t, l } = usePanel();
  const fee = parseAmount(value.fee), paid = parseAmount(value.paid);
  const ok = fee !== null && !Number.isNaN(fee) && (paid === null || !Number.isNaN(paid));
  const due = ok ? fee! - (paid ?? 0) : null;
  const money$ = (k: 'fee' | 'paid') => (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const n = parseAmount(raw);
    onChange({ ...value, [k]: n !== null && !Number.isNaN(n) ? shown(n) : raw });
  };
  return (
    <>
      <div className="cl-pay-in">
        <Field label={t.pay.fee}>
          <span className="cl-money"><input className="cl-input cl-num" inputMode="numeric" value={value.fee} onChange={money$('fee')} placeholder="0" aria-label={t.pay.fee} /><i>{t.pay.currency}</i></span>
        </Field>
        <Field label={t.pay.paid}>
          <span className="cl-money"><input className="cl-input cl-num" inputMode="numeric" value={value.paid} onChange={money$('paid')} placeholder="0" aria-label={t.pay.paid} /><i>{t.pay.currency}</i></span>
        </Field>
      </div>
      <div className="cl-chips">
        <button type="button" className="cl-chip" disabled={!ok} aria-pressed={ok && paid === fee} onClick={() => onChange({ ...value, paid: value.fee })}>{t.pay.full}</button>
        <button type="button" className="cl-chip" disabled={!ok} aria-pressed={ok && (paid ?? 0) === 0 && value.paid !== ''} onClick={() => onChange({ ...value, paid: '0' })}>{t.pay.none}</button>
      </div>
      {due !== null && (
        <div className="cl-pay-due" data-due={due > 0}>
          <span>{due < 0 ? t.pay.overFee : due > 0 ? t.pay.due : t.pay.settled}</span>
          {due >= 0 && <b className="cl-amt">{money(due, l)}</b>}
        </div>
      )}
      <Field label={t.pay.note} hint={t.f.optional}><input className="cl-input" value={value.note} onChange={e => onChange({ ...value, note: e.target.value })} maxLength={200} placeholder={t.pay.notePh} /></Field>
      {error && <span className="cl-field-err">{error}</span>}
    </>
  );
}

export function payError(t: ReturnType<typeof usePanel>['t'], bad: 'fee' | 'paid' | 'overFee'): string {
  return bad === 'fee' ? t.pay.feeRequired : bad === 'overFee' ? t.pay.overFee : t.errors.invalid;
}

/** Recording or correcting one visit's payment, from the payments list. */
export function PaymentSheet({ patient, row, onClose, onSaved }: {
  patient: Patient; row: VisitPayment; onClose: () => void;
  onSaved: (r: { payments: VisitPayment[]; paymentTotals: PaymentTotals }, print: boolean) => void;
}) {
  const { t, l, busy: busyScreen } = usePanel();
  const p = row.payment;
  const [d, setD] = useState<PayDraft>(p ? { fee: shown(p.fee), paid: shown(p.paid), note: p.note ?? '' } : emptyPay());
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function save(print: boolean) {
    const v = payInput(d);
    if (v === null) { setErr(t.pay.feeRequired); return; }
    if ('bad' in v) { setErr(payError(t, v.bad)); return; }
    setBusy(true); setErr(null);
    try {
      onSaved(await busyScreen(t.ux.busySave, () => C.savePayment(patient.id, row.visitId, v)), print);
    } catch (e) { setErr(failure(t, e).text); } finally { setBusy(false); }
  }
  return (
    <Sheet small title={p ? t.pay.edit : t.pay.record} sub={`${patient.fullName} · ${t.pay.visitOf(dateLong(row.visitAt, l))}`} onClose={onClose}
      foot={<>
        <button className="cl-btn cl-btn-ghost" onClick={onClose}>{t.cancel}</button>
        <button className="cl-btn cl-btn-ghost" disabled={busy} onClick={() => save(true)}><Icon name="print" />{t.pay.print}</button>
        <button className="cl-btn cl-btn-primary" disabled={busy} onClick={() => save(false)}><Icon name="check" />{t.save}</button>
      </>}>
      <section className="cl-section">
        <PaymentFields value={d} onChange={x => { setD(x); setErr(null); }} error={err} />
      </section>
    </Sheet>
  );
}

/** The payments tab: totals, then every visit with what was paid, newest first. */
export function PaymentsTab({ patient, rows, totals, onEdit, onPrint }: {
  patient: Patient; rows: VisitPayment[]; totals: PaymentTotals;
  onEdit: (r: VisitPayment) => void; onPrint: (r: VisitPayment) => void;
}) {
  const { t, l, can } = usePanel();
  if (rows.length === 0) return <div className="cl-card"><Empty icon="file">{t.pay.noVisits}</Empty></div>;
  return (
    <>
      <div className="cl-pay-totals" aria-label={patient.fullName}>
        <div className="cl-card"><small>{t.pay.totalFee}</small><b className="cl-amt">{money(totals.fee, l)}</b></div>
        <div className="cl-card"><small>{t.pay.totalPaid}</small><b className="cl-amt">{money(totals.paid, l)}</b></div>
        <div className={'cl-card ' + (totals.due > 0 ? 'due' : 'settled')}><small>{t.pay.totalDue}</small><b className="cl-amt">{money(totals.due, l)}</b></div>
      </div>
      <section className="cl-card" style={{ padding: 0 }}>
        <ul className="cl-pay-list">
          {rows.map(r => (
            <li key={r.visitId}>
              <span className="cl-pay-when">
                <b>{dateLong(r.visitAt, l)}</b>
                <small><span className="cl-num">{time(r.visitAt, l)}</span>{r.doctorName && ` · ${r.doctorName}`}{r.payment && ` · ${t.pay.receiptNo} `}{r.payment && <span className="cl-num">{String(r.payment.receiptNo).padStart(6, '0')}</span>}</small>
              </span>
              {r.payment ? (
                <span className="cl-pay-amounts">
                  <span>{t.pay.fee} <b className="cl-amt">{money(r.payment.fee, l)}</b></span>
                  <span>{t.pay.paid} <b className="cl-amt">{money(r.payment.paid, l)}</b></span>
                  <span className={r.payment.due > 0 ? 'due' : undefined}>{t.pay.due} <b className="cl-amt">{money(r.payment.due, l)}</b></span>
                </span>
              ) : <span className="cl-badge cl-badge-grey">{t.pay.notRecorded}</span>}
              <span className="cl-pay-acts">
                {r.payment && <button className="cl-btn cl-btn-ghost cl-btn-sm" onClick={() => onPrint(r)}><Icon name="print" size={15} />{t.pay.print}</button>}
                {can.write && <button className={'cl-btn cl-btn-sm ' + (r.payment ? 'cl-btn-quiet' : 'cl-btn-primary')} onClick={() => onEdit(r)}>
                  <Icon name={r.payment ? 'edit' : 'plus'} size={15} />{r.payment ? t.pay.edit : t.pay.record}
                </button>}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

/** One line under a visit in the medical record. */
export function PayLine({ row, onEdit, onPrint }: { row: VisitPayment; onEdit?: () => void; onPrint: () => void }) {
  const { t, l } = usePanel();
  const p = row.payment;
  return (
    <div className="cl-pay-line">
      <Icon name="file" size={15} />
      {p ? (
        <>
          <span>{t.pay.fee} <b className="cl-amt">{money(p.fee, l)}</b></span>
          <span>{t.pay.paid} <b className="cl-amt">{money(p.paid, l)}</b></span>
          {p.due > 0 && <span className="due">{t.pay.due} <b className="cl-amt">{money(p.due, l)}</b></span>}
        </>
      ) : <span>{t.pay.notRecorded}</span>}
      <span style={{ marginInlineStart: 'auto', display: 'flex', gap: 4 }}>
        {p && <button className="cl-btn cl-btn-quiet cl-btn-sm" onClick={onPrint}><Icon name="print" size={15} />{t.pay.print}</button>}
        {onEdit && <button className="cl-btn cl-btn-quiet cl-btn-sm" onClick={onEdit}><Icon name={p ? 'edit' : 'plus'} size={15} />{p ? t.pay.edit : t.pay.record}</button>}
      </span>
    </div>
  );
}

export function receiptOf(me: ReturnType<typeof usePanel>['me'], patient: Patient, row: VisitPayment): ReceiptData | null {
  if (!row.payment) return null;
  return {
    print: me.print ?? { printName: me.clinic.name, printSpecialty: null, printPhone: null, printAddress: null, printFooter: null },
    patient, visitAt: row.visitAt, doctorName: row.doctorName, payment: row.payment,
  };
}
