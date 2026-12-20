// Writing a visit (complaint → diagnosis → plan, vitals, follow-up) with its prescription, or a prescription alone.
import { useEffect, useRef, useState } from 'react';
import { C, type DrugSuggestion, type Patient, type Prescription, type RxItem, type Visit, type VisitInput, type Vitals, defaultPrint } from './api';
import { usePanel } from './App';
import { Icon, type IconName } from './icons';
import { Field, Sheet, failure, useDebounced } from './ui';
import { addDaysIso, bmi, dateShort, todayLocal } from './format';
import type { PaperData } from './Paper';
import { SendPicker, sendBody, useLinkedPharmacies, type SendChoice } from './SendRx';
import { PaymentFields, emptyPay, payError, payInput, type PayDraft } from './Payments';

type Row = { drug: string; dose: string; frequency: string; duration: string; instructions: string };
const emptyRow = (): Row => ({ drug: '', dose: '', frequency: '', duration: '', instructions: '' });
type VKey = keyof Vitals;
const VitalFields: { k: VKey; label: 'pulse' | 'temp' | 'weight' | 'height' | 'spo2' | 'glucose'; icon: IconName; step?: string }[] = [
  { k: 'pulse', label: 'pulse', icon: 'pulse' },
  { k: 'tempC', label: 'temp', icon: 'thermo', step: '0.1' },
  { k: 'spo2', label: 'spo2', icon: 'lungs' },
  { k: 'weightKg', label: 'weight', icon: 'scale', step: '0.1' },
  { k: 'heightCm', label: 'height', icon: 'user' },
  { k: 'glucose', label: 'glucose', icon: 'drop' },
];

export function VisitComposer({ patient, visit, mode, lastRx, onClose, onSaved }: {
  patient: Patient; visit?: Visit; mode: 'visit' | 'rx';
  /** The patient's latest prescription that was not voided: "repeat last prescription" copies its medicines. */
  lastRx?: Prescription | null;
  onClose: () => void;
  onSaved: (r: { visit?: Visit; prescription?: Prescription | null; sendError?: string }, print: PaperData | null, printReceipt?: boolean) => void;
}) {
  const { t, l, me, can, busy: busyScreen } = usePanel();
  const pharmacies = useLinkedPharmacies();
  const [send, setSend] = useState<SendChoice>({ pharmacyId: '', consent: false });
  const today = todayLocal();
  const [s, setS] = useState({
    complaint: visit?.complaint ?? '', history: visit?.history ?? '', examination: visit?.examination ?? '',
    diagnosis: visit?.diagnosis ?? '', plan: visit?.plan ?? '', followUp: visit?.followUp ?? '',
  });
  const [vit, setVit] = useState<Record<VKey, string>>(() => {
    const o = {} as Record<VKey, string>;
    for (const k of ['bpSys', 'bpDia', 'pulse', 'tempC', 'weightKg', 'heightCm', 'spo2', 'glucose'] as VKey[]) o[k] = visit?.vitals[k] != null ? String(visit.vitals[k]) : '';
    return o;
  });
  const [rows, setRows] = useState<Row[]>(mode === 'rx' ? [emptyRow()] : []);
  // The form opens short (complaint, diagnosis, plan, follow-up, prescription); the rest opens when the doctor needs it.
  const [more, setMore] = useState({
    vitals: !!visit && Object.values(visit.vitals).some(x => x != null),
    history: !!visit?.history, examination: !!visit?.examination,
  });
  const repeatable = lastRx && !lastRx.voided && lastRx.items.length > 0 ? lastRx : null;
  const rowsEmpty = rows.every(r => !r.drug.trim());
  function repeatLast() {
    if (!repeatable) return;
    setRows(repeatable.items.map(i => ({ drug: i.drug, dose: i.dose ?? '', frequency: i.frequency ?? '', duration: i.duration ?? '', instructions: i.instructions ?? '' })));
    if (repeatable.notes && !rxNotes) setRxNotes(repeatable.notes);
  }
  const [rxNotes, setRxNotes] = useState('');
  const [pay, setPay] = useState<PayDraft>(emptyPay());
  const [printReceipt, setPrintReceipt] = useState(false);
  const takesPayment = mode === 'visit' && !visit;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ text: string; field: string | null } | null>(null);
  const set = (k: keyof typeof s) => (e: React.ChangeEvent<HTMLTextAreaElement | HTMLInputElement>) => setS({ ...s, [k]: e.target.value });
  const n = (x: string) => (x.trim() ? x.trim() : null);
  const items = (): RxItem[] => rows.filter(r => r.drug.trim()).map(r => ({ drug: r.drug.trim(), dose: n(r.dose), frequency: n(r.frequency), duration: n(r.duration), instructions: n(r.instructions) }));
  const b = bmi(Number(vit.weightKg) || null, Number(vit.heightCm) || null);

  async function save(print: boolean) {
    setBusy(true); setErr(null);
    const rx = items();
    try {
      if (send.pharmacyId && !send.consent && rx.length > 0) { setErr({ text: t.ph.errors.consent, field: 'consent' }); return; }
      const sendTo = sendBody(send);
      let result: { visit?: Visit; prescription?: Prescription | null; sendError?: string };
      if (mode === 'rx') {
        if (rx.length === 0) { setErr({ text: t.errors.required, field: 'items.0.drug' }); return; }
        result = await busyScreen(t.ux.busySave, () => C.createRx(patient.id, { visitId: null, items: rx, notes: n(rxNotes), ...(sendTo ? { send: sendTo } : {}) }));
      } else {
        const payment = takesPayment ? payInput(pay) : null;
        if (payment && 'bad' in payment) { setErr({ text: payError(t, payment.bad), field: 'payment' }); return; }
        const body: VisitInput = {
          complaint: n(s.complaint), history: n(s.history), examination: n(s.examination), diagnosis: n(s.diagnosis), plan: n(s.plan),
          followUp: n(s.followUp), vitals: Object.fromEntries(Object.entries(vit).map(([k, v]) => [k, v.trim() ? Number(v) : null])),
          prescription: !visit && rx.length > 0 ? { items: rx, notes: n(rxNotes), ...(sendTo ? { send: sendTo } : {}) } : null,
          ...(payment ? { payment } : {}),
        };
        result = await busyScreen(t.ux.busySave, () => (visit ? C.updateVisit(patient.id, visit.id, body) : C.createVisit(patient.id, body)));
      }
      const p = result.prescription ?? null;
      const paper: PaperData | null = print && p ? {
        print: me.print ?? defaultPrint(me.clinic.name),
        doctorName: p.doctorName ?? me.me.displayName, doctorTitle: p.doctorTitle ?? me.me.title, licenseNo: me.me.licenseNo,
        patient, issuedAt: p.issuedAt, items: p.items, notes: p.notes,
        extra: { diagnosis: result.visit?.diagnosis ?? null, weightKg: result.visit?.vitals.weightKg ?? null, allergies: [] },
        verify: { qrToken: p.qrToken, pickupCode: p.pickupCode },
      } : null;
      onSaved(result, paper, takesPayment && printReceipt && !!payInput(pay));
    } catch (e) { setErr(failure(t, e)); } finally { setBusy(false); }
  }
  const bad = (f: string) => (err?.field === f || err?.field === 'vitals.' + f ? err.text : null);
  const hasRx = items().length > 0;
  const title = mode === 'rx' ? t.rxStandalone : visit ? t.composerEdit : t.composerTitle;

  return (
    <Sheet title={title} sub={patient.fullName} onClose={onClose}
      foot={<>
        {err && <span className="grow" style={{ color: 'var(--cl-red)' }}>{err.text}</span>}
        <button className="cl-btn cl-btn-ghost" onClick={onClose}>{t.cancel}</button>
        {(mode === 'rx' || (!visit && hasRx)) && <button className="cl-btn cl-btn-ghost" disabled={busy} onClick={() => save(true)}><Icon name="print" />{mode === 'rx' ? t.rxSaveAndPrint : t.saveAndPrint}</button>}
        <button className="cl-btn cl-btn-primary" disabled={busy} onClick={() => save(false)}><Icon name="check" />{busy ? t.saving : mode === 'rx' ? t.rxSave : t.saveVisit}</button>
      </>}>
      {mode === 'visit' && (
        <>
          {(!more.vitals || !more.history || !more.examination) && (
            <div className="cl-more">
              <span>{t.ux.moreFields}</span>
              {!more.vitals && <button type="button" className="cl-chip cl-chip-add" onClick={() => setMore({ ...more, vitals: true })}><Icon name="plus" size={14} />{t.ux.addVitals}</button>}
              {!more.history && <button type="button" className="cl-chip cl-chip-add" onClick={() => setMore({ ...more, history: true })}><Icon name="plus" size={14} />{t.ux.addHistory}</button>}
              {!more.examination && <button type="button" className="cl-chip cl-chip-add" onClick={() => setMore({ ...more, examination: true })}><Icon name="plus" size={14} />{t.ux.addExam}</button>}
            </div>
          )}
          {more.vitals && <section className="cl-section">
            <h3 className="cl-section-title"><Icon name="heart" />{t.vitalsTitle}</h3>
            <div className="cl-vin">
              <label className="cl-field" data-invalid={!!(bad('bpSys') || bad('bpDia'))}>
                <span className="cl-label">{t.vitals.bp}</span>
                <span className="cl-vin-row">
                  <input inputMode="numeric" placeholder="120" value={vit.bpSys} onChange={e => setVit({ ...vit, bpSys: e.target.value })} aria-label={t.vitals.bp} />
                  <span style={{ color: 'var(--cl-faint)' }}>/</span>
                  <input inputMode="numeric" placeholder="80" value={vit.bpDia} onChange={e => setVit({ ...vit, bpDia: e.target.value })} aria-label={t.vitals.bp} />
                  <i>{t.units.bp}</i>
                </span>
              </label>
              {VitalFields.map(f => (
                <label key={f.k} className="cl-field" data-invalid={!!bad(f.k)}>
                  <span className="cl-label">{t.vitals[f.label]}</span>
                  <span className="cl-vin-row">
                    <input inputMode="decimal" placeholder="—" value={vit[f.k]} onChange={e => setVit({ ...vit, [f.k]: e.target.value.replace(',', '.') })} aria-label={t.vitals[f.label]} />
                    <i>{t.units[f.label]}</i>
                  </span>
                </label>
              ))}
              <div className="cl-field" style={{ background: 'var(--cl-wash)', borderColor: 'transparent' }}>
                <span className="cl-label">{t.vitals.bmi}</span>
                <span className="cl-vin-row"><b style={{ fontSize: 18, color: 'var(--cl-royal)' }}>{b ?? '—'}</b></span>
              </div>
            </div>
          </section>}
          <section className="cl-section">
            <h3 className="cl-section-title"><Icon name="stethoscope" />{t.visit}</h3>
            <Field label={t.sections.complaint} error={bad('complaint')}><textarea className="cl-textarea" rows={2} value={s.complaint} onChange={set('complaint')} autoFocus /></Field>
            {more.history && <Field label={t.sections.history} error={bad('history')}><textarea className="cl-textarea" rows={3} value={s.history} onChange={set('history')} autoFocus={!visit?.history} /></Field>}
            {more.examination && <Field label={t.sections.examination} error={bad('examination')}><textarea className="cl-textarea" rows={3} value={s.examination} onChange={set('examination')} autoFocus={!visit?.examination} /></Field>}
            <Field label={t.sections.diagnosis} error={bad('diagnosis')}><input className="cl-input" value={s.diagnosis} onChange={set('diagnosis')} style={{ fontWeight: 600 }} /></Field>
            <Field label={t.sections.plan} error={bad('plan')}><textarea className="cl-textarea" rows={2} value={s.plan} onChange={set('plan')} /></Field>
            <div className="cl-field">
              <span className="cl-label">{t.followUp}</span>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                <input className="cl-input" type="date" min={today} value={s.followUp} onChange={set('followUp')} style={{ maxWidth: 190 }} aria-label={t.followUp} aria-invalid={!!bad('followUp')} />
                <div className="cl-chips">
                  {([['w1', 7], ['w2', 14], ['m1', 30], ['m3', 90]] as const).map(([k, d]) => {
                    const v = addDaysIso(today, d);
                    return <button key={k} type="button" className="cl-chip" aria-pressed={s.followUp === v} onClick={() => setS({ ...s, followUp: s.followUp === v ? '' : v })}>{t.followUpIn[k]}</button>;
                  })}
                </div>
              </div>
            </div>
          </section>
        </>
      )}
      {(mode === 'rx' || !visit) && (
        <section className="cl-section">
          <h3 className="cl-section-title"><Icon name="rx" />{t.rxTitle}</h3>
          {rows.map((r, i) => (
            <DrugRow key={i} n={i + 1} row={r} error={bad(`items.${i}.drug`)} onChange={nr => setRows(rows.map((x, j) => (j === i ? nr : x)))} onRemove={() => setRows(rows.filter((_, j) => j !== i))} />
          ))}
          <div className="cl-rx-actions">
            <button type="button" className="cl-btn cl-btn-ghost cl-btn-sm" onClick={() => setRows([...rows, emptyRow()])}><Icon name="plus" size={16} />{t.addDrug}</button>
            {repeatable && rowsEmpty && (
              <button type="button" className="cl-btn cl-btn-quiet cl-btn-sm" onClick={repeatLast} title={t.ux.repeatFrom(dateShort(repeatable.issuedAt, l))}>
                <Icon name="history" size={16} />{t.ux.repeatRx}<small className="cl-rx-from">{dateShort(repeatable.issuedAt, l)}</small>
              </button>
            )}
          </div>
          {rows.length > 0 && <Field label={t.rxNotes} hint={t.f.optional}><textarea className="cl-textarea" rows={2} value={rxNotes} onChange={e => setRxNotes(e.target.value)} /></Field>}
        </section>
      )}
      {takesPayment && (
        <section className="cl-section">
          <h3 className="cl-section-title"><Icon name="file" />{t.pay.section}<small className="cl-section-hint">{t.pay.optional}</small></h3>
          <PaymentFields value={pay} onChange={x => { setPay(x); if (err?.field === 'payment') setErr(null); }} error={err?.field === 'payment' ? err.text : null} />
          <label className="cl-check"><input type="checkbox" checked={printReceipt} onChange={e => setPrintReceipt(e.target.checked)} disabled={!payInput(pay)} />{t.pay.printAfter}</label>
        </section>
      )}
      {(mode === 'rx' || !visit) && can.chart && hasRx && (
        <section className="cl-section">
          <h3 className="cl-section-title"><Icon name="pill" />{t.ph.section}</h3>
          <SendPicker list={pharmacies} value={send} onChange={setSend} />
        </section>
      )}
    </Sheet>
  );
}

function DrugRow({ n, row, error, onChange, onRemove }: { n: number; row: Row; error: string | null; onChange: (r: Row) => void; onRemove: () => void }) {
  const { t } = usePanel();
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<DrugSuggestion[]>([]);
  const [active, setActive] = useState(0);
  const q = useDebounced(row.drug.trim(), 180);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open || q.length < 2) { setList([]); return; }
    let live = true;
    C.drugs(q).then(r => { if (live) { setList(r.drugs.slice(0, 6)); setActive(0); } }).catch(() => undefined);
    return () => { live = false; };
  }, [q, open]);
  function choose(d: DrugSuggestion) {
    onChange({ ...row, drug: d.drug, dose: d.dose ?? row.dose, frequency: d.frequency ?? row.frequency, duration: d.duration ?? row.duration });
    setOpen(false);
  }
  const f = (k: keyof Row) => (e: React.ChangeEvent<HTMLInputElement>) => onChange({ ...row, [k]: e.target.value });
  return (
    <div className="cl-drug">
      <span className="cl-drug-n">{n}</span>
      <div className="cl-field" style={{ position: 'relative' }} ref={box}>
        <input className="cl-input" dir="auto" value={row.drug} placeholder={t.drugPh} aria-label={t.drug} aria-invalid={!!error} onChange={e => { f('drug')(e); setOpen(true); }}
          onFocus={() => setOpen(true)} onBlur={() => window.setTimeout(() => setOpen(false), 150)}
          onKeyDown={e => {
            if (!list.length || !open) return;
            if (e.key === 'ArrowDown') { e.preventDefault(); setActive(a => Math.min(list.length - 1, a + 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => Math.max(0, a - 1)); }
            else if (e.key === 'Enter') { e.preventDefault(); choose(list[active]); }
            else if (e.key === 'Escape') setOpen(false);
          }} />
        {error && <span className="cl-field-err">{error}</span>}
        {open && list.length > 0 && (
          <div className="cl-suggest">
            <div className="cl-suggest-head">{t.suggestions}</div>
            {list.map((d, i) => (
              <button key={d.drug + i} type="button" data-active={i === active} onMouseDown={e => { e.preventDefault(); choose(d); }}>
                <span style={{ fontWeight: 600 }}><bdi>{d.drug}</bdi></span>
                <small>{[d.dose, d.frequency, d.duration].filter(Boolean).join(' — ')}</small>
              </button>
            ))}
          </div>
        )}
      </div>
      <input className="cl-input" value={row.dose} onChange={f('dose')} placeholder={t.dose} aria-label={t.dose} />
      <input className="cl-input" value={row.frequency} onChange={f('frequency')} placeholder={t.frequency} aria-label={t.frequency} list="cl-freq" />
      <input className="cl-input" value={row.duration} onChange={f('duration')} placeholder={t.duration} aria-label={t.duration} />
      <button type="button" className="cl-icon-btn" style={{ marginTop: 4 }} onClick={onRemove} aria-label={t.remove}><Icon name="trash" size={17} /></button>
      <input className="cl-input cl-drug-extra" value={row.instructions} onChange={f('instructions')} placeholder={t.instructions} aria-label={t.instructions} />
      <datalist id="cl-freq">{t.freq.map(x => <option key={x} value={x} />)}</datalist>
    </div>
  );
}
