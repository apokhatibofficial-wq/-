// The patient's file: identity, the allergy warning (always on top), the medical story in time order,
// prescriptions, personal details, and the clinical summary beside it.
import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '@medlink/shared/api';
import { C, type Allergy, type Condition, type Medication, type PatientRecord, type Prescription, type Visit, type VisitPayment, defaultPrint } from './api';
import { usePanel } from './App';
import { Icon } from './icons';
import { Avatar, Confirm, Empty, Field, Skeleton, failure } from './ui';
import { ageText, bmi, dateLong, dateShort, fileNo, money, phoneText, relativeDay, time, todayLocal } from './format';
import { PayLine, PaymentSheet, PaymentsTab, receiptOf } from './Payments';
import { PatientForm } from './PatientForm';
import { VisitComposer } from './VisitComposer';
import { sig, type PaperData } from './Paper';
import { SendSheet, SentLine } from './SendRx';

type Tab = 'summary' | 'timeline' | 'prescriptions' | 'payments' | 'profile';

export function PatientRecordPage({ id }: { id: string }) {
  const { t, l, go, can, toast, print, printReceipt, me, busy } = usePanel();
  const [rec, setRec] = useState<PatientRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>(can.clinical ? 'summary' : 'profile');
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [allOpen, setAllOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [composer, setComposer] = useState<{ mode: 'visit' | 'rx'; visit?: Visit } | null>(null);
  const [voiding, setVoiding] = useState<Prescription | null>(null);
  const [sending, setSending] = useState<Prescription | null>(null);
  const [reason, setReason] = useState('');
  const [paying, setPaying] = useState<VisitPayment | null>(null);

  const load = useCallback(async (): Promise<PatientRecord | null> => {
    try { const r = await C.record(id); setRec(r); return r; } catch (e) {
      setError(e instanceof ApiError && e.status === 404 ? t.noMatch : failure(t, e).text);
      return null;
    }
  }, [id, t]);
  useEffect(() => { void load(); }, [load]);

  if (error) return <div className="cl-alert cl-alert-red"><Icon name="alert" />{error}</div>;
  if (!rec) return <div className="cl-card"><Skeleton rows={5} /></div>;
  const p = rec.patient;
  const today = todayLocal();
  const age = ageText(p.birthDate, today, l, p.birthDateEstimated);
  const merge = (part: Partial<PatientRecord>) => setRec(r => (r ? { ...r, ...part } : r));
  const printSettings = me.print ?? defaultPrint(me.clinic.name);
  const allergyNames = rec.allergies.map(a => a.substance);
  const extraFor = (v: Visit | null) => ({ diagnosis: v?.diagnosis ?? null, weightKg: v?.vitals.weightKg ?? null, allergies: allergyNames });
  const paper = (rx: Prescription): PaperData => ({
    print: printSettings, doctorName: rx.doctorName, doctorTitle: rx.doctorTitle,
    licenseNo: rx.doctorName === me.me.displayName ? me.me.licenseNo : null,
    patient: p, issuedAt: rx.issuedAt, items: rx.items, notes: rx.notes,
    extra: extraFor(rec.visits?.find(v => v.id === rx.visitId) ?? null),
    verify: { qrToken: rx.qrToken, pickupCode: rx.pickupCode },
  });
  const rxByVisit = new Map((rec.prescriptions ?? []).filter(r => r.visitId).map(r => [r.visitId!, r]));
  const lastVitals = (rec.visits ?? []).find(v => Object.values(v.vitals).some(x => x != null))?.vitals ?? null;
  const lastVisit = rec.visits?.[0] ?? null;
  const latestRx = (rec.prescriptions ?? []).find(r => !r.voided) ?? null;
  const nextFollow = (rec.visits ?? []).map(v => v.followUp).filter((d): d is string => !!d && d >= today).sort()[0] ?? null;
  const canEditVisit = (v: Visit) => can.chart && (v.doctorId === me.me.id || me.me.roles.includes('clinic_manager'));
  const isOpen = (v: Visit, i: number) => allOpen || i === 0 || open.has(v.id);
  const payments = rec.payments ?? [];
  const payTotals = rec.paymentTotals ?? { fee: 0, paid: 0, due: 0 };
  const payByVisit = new Map(payments.map(x => [x.visitId, x]));
  const receipt = (row: VisitPayment) => { const d = receiptOf(me, p, row); if (d) printReceipt(d); };
  const payLine = (v: Visit) => {
    const row = payByVisit.get(v.id);
    return row ? <PayLine row={row} onPrint={() => receipt(row)} onEdit={can.write ? () => setPaying(row) : undefined} /> : null;
  };
  const toggle = (id: string) => setOpen(o => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  async function downloadPdf() {
    try {
      await busy(t.ux.busyPdf, async () => {
        const { downloadPatientPdf } = await import('./PatientPdf');
        await downloadPatientPdf(rec!, me, t, l);
      });
      toast(t.ux.pdfDone);
      C.exportLog(p.id).catch(() => undefined);
    } catch { toast(t.ux.pdfFailed); }
  }

  async function doVoid() {
    if (!voiding || !reason.trim()) return;
    try {
      const r = await busy(t.ux.busyVoid, () => C.voidRx(p.id, voiding.id, reason.trim()));
      merge({ prescriptions: (rec!.prescriptions ?? []).map(x => (x.id === r.prescription.id ? r.prescription : x)) });
      setVoiding(null); setReason('');
    } catch (e) { toast(failure(t, e).text); }
  }

  const tabs: { k: Tab; label: string; n?: number }[] = can.clinical
    ? [{ k: 'summary', label: t.ux.tabSummary }, { k: 'timeline', label: t.ux.tabVisits, n: rec.visits?.length }, { k: 'prescriptions', label: t.tabs.prescriptions, n: rec.prescriptions?.length }, { k: 'payments', label: t.pay.tab }, { k: 'profile', label: t.tabs.profile }]
    : [{ k: 'profile', label: t.tabs.profile }, { k: 'payments', label: t.pay.tab, n: payments.length }];

  return (
    <>
      <button className="cl-crumb" onClick={() => go({ page: 'patients' })}><Icon name="back" size={16} className="cl-flip" />{t.nav.patients}</button>

      <section className="cl-card cl-hero">
        <Avatar id={p.id} name={p.fullName} size={76} />
        <div className="cl-hero-id">
          <div className="cl-eyebrow"><span className="cl-file">{t.file} {fileNo(p.fileNo)}</span>{p.lastVisitAt && <span>· {t.cols.last}: {relativeDay(p.lastVisitAt, l)}</span>}</div>
          <h1 className="cl-hero-name">{p.fullName}</h1>
          <div className="cl-facts">
            {p.sex && <span><Icon name="user" size={15} />{p.sex === 'male' ? t.f.male : t.f.female}</span>}
            {age && <span><Icon name="calendar" size={15} />{age}</span>}
            {p.phone && <span><Icon name="phone" size={15} /><a className="cl-num" href={`tel:${p.phone}`} style={{ color: 'inherit', textDecoration: 'none' }}>{phoneText(p.phone)}</a></span>}
            {p.bloodType && <span className="cl-blood">{p.bloodType}</span>}
            {p.insuranceNo && <span title={t.f.insuranceNo}><Icon name="shield" size={15} /><bdi className="cl-num">{p.insuranceNo}</bdi></span>}
            <span><Icon name="stethoscope" size={15} /><span className="cl-num">{p.visitCount}</span> {t.cols.visits}</span>
          </div>
        </div>
        <div className="cl-hero-actions">
          {can.clinical && <button className="cl-btn cl-btn-ghost" onClick={downloadPdf}><Icon name="download" size={16} />{t.ux.pdf}</button>}
          {can.write && <button className="cl-btn cl-btn-ghost" onClick={() => setEditing(true)}><Icon name="edit" size={16} />{t.editInfo}</button>}
          {can.chart && <button className="cl-btn cl-btn-ghost" onClick={() => setComposer({ mode: 'rx' })}><Icon name="rx" size={16} />{t.newRx}</button>}
          {can.chart && <button className="cl-btn cl-btn-primary" onClick={() => setComposer({ mode: 'visit' })}><Icon name="plus" />{t.newVisit}</button>}
        </div>
      </section>

      <AllergyBanner allergies={rec.allergies} patientId={p.id} onChange={merge} />

      <div className={'cl-record' + (can.clinical && tab === 'summary' ? '' : ' cl-record-solo')}>
        <div style={{ minWidth: 0 }}>
          <div className="cl-tabs" role="tablist">
            {tabs.map(x => (
              <button key={x.k} role="tab" aria-selected={tab === x.k} onClick={() => setTab(x.k)}>
                {x.label}{x.n != null && <span className="cl-count cl-num">{x.n}</span>}
              </button>
            ))}
          </div>

          {!can.clinical && <div className="cl-alert cl-alert-blue" style={{ marginBottom: 16 }}><Icon name="lock" />{t.receptionOnly}</div>}

          {tab === 'summary' && can.clinical && (
            <div className="cl-summary">
              {payTotals.due > 0 && (
                <button className="cl-alert cl-alert-amber cl-alert-btn" onClick={() => setTab('payments')}>
                  <Icon name="file" size={17} />{t.pay.dueAlert}: <b className="cl-amt">{money(payTotals.due, l)}</b>
                  <Icon name="chevron" size={16} className="cl-flip" style={{ marginInlineStart: 'auto' }} />
                </button>
              )}
              <div className={'cl-alert ' + (nextFollow ? 'cl-alert-blue' : 'cl-alert-grey')}>
                <Icon name="calendar" size={17} />{t.ux.nextFollowUp}: <b>{nextFollow ? dateLong(nextFollow + 'T12:00:00', l) : t.ux.noFollowUp}</b>
              </div>
              {!lastVisit ? (
                <div className="cl-card"><Empty icon="stethoscope" action={can.chart ? <button className="cl-btn cl-btn-primary" onClick={() => setComposer({ mode: 'visit' })}><Icon name="plus" />{t.newVisit}</button> : undefined}>{t.timelineEmpty}</Empty></div>
              ) : (
                <>
                  <div className="cl-sum-label">{t.ux.lastVisit}</div>
                  <VisitCard v={lastVisit} rx={rxByVisit.get(lastVisit.id)} pay={payLine(lastVisit)} canEdit={canEditVisit(lastVisit)}
                    onEdit={() => setComposer({ mode: 'visit', visit: lastVisit })} onPrint={rx => print(paper(rx))} onVoid={rx => setVoiding(rx)} onSend={rx => setSending(rx)} />
                  {(rec.visits?.length ?? 0) > 1 && <button className="cl-btn cl-btn-ghost cl-sum-more" onClick={() => setTab('timeline')}>{t.ux.allVisits} <span className="cl-count cl-num">{rec.visits!.length}</span><Icon name="chevron" size={16} className="cl-flip" /></button>}
                </>
              )}
              {latestRx && latestRx.visitId !== lastVisit?.id && (
                <>
                  <div className="cl-sum-label">{t.ux.latestRx}</div>
                  <RxBox rx={latestRx} onPrint={() => print(paper(latestRx))} onVoid={can.chart ? () => setVoiding(latestRx) : undefined} onSend={can.chart ? () => setSending(latestRx) : undefined} showDate />
                </>
              )}
            </div>
          )}

          {tab === 'timeline' && can.clinical && (
            (rec.visits ?? []).length === 0 ? (
              <div className="cl-card"><Empty icon="stethoscope" action={can.chart ? <button className="cl-btn cl-btn-primary" onClick={() => setComposer({ mode: 'visit' })}><Icon name="plus" />{t.newVisit}</button> : undefined}>{t.timelineEmpty}</Empty></div>
            ) : (
              <>
                {rec.visits!.length > 1 && (
                  <div className="cl-tl-tools">
                    <button className="cl-btn cl-btn-quiet cl-btn-sm" onClick={() => { setAllOpen(!allOpen); setOpen(new Set()); }}>
                      <Icon name="list" size={15} />{allOpen ? t.ux.collapseAll : t.ux.expandAll}
                    </button>
                  </div>
                )}
                <div className="cl-timeline">
                  {rec.visits!.map((v, i) => (
                    <div key={v.id} className="cl-tl-item">
                      <span className="cl-tl-dot" />
                      <VisitCard v={v} rx={rxByVisit.get(v.id)} pay={payLine(v)} canEdit={canEditVisit(v)} collapsed={!isOpen(v, i)} onToggle={i === 0 || allOpen ? undefined : () => toggle(v.id)}
                        onEdit={() => setComposer({ mode: 'visit', visit: v })} onPrint={rx => print(paper(rx))} onVoid={rx => setVoiding(rx)} onSend={rx => setSending(rx)} />
                    </div>
                  ))}
                </div>
              </>
            )
          )}

          {tab === 'prescriptions' && can.clinical && (
            (rec.prescriptions ?? []).length === 0 ? <div className="cl-card"><Empty icon="rx">{t.noRx}</Empty></div> : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {rec.prescriptions!.map(rx => <RxBox key={rx.id} rx={rx} onPrint={() => print(paper(rx))} onVoid={can.chart ? () => setVoiding(rx) : undefined} onSend={can.chart ? () => setSending(rx) : undefined} showDate />)}
              </div>
            )
          )}

          {tab === 'payments' && (
            <PaymentsTab patient={p} rows={payments} totals={payTotals} onEdit={setPaying} onPrint={receipt} />
          )}

          {tab === 'profile' && (
            <section className="cl-card">
              <header className="cl-card-head">
                <h2 className="cl-card-title"><Icon name="user" />{t.tabs.profile}</h2>
                {can.write && <button className="cl-btn cl-btn-quiet cl-btn-sm" onClick={() => setEditing(true)}><Icon name="edit" size={15} />{t.edit}</button>}
              </header>
              <div className="cl-dl">
                <Item k={t.f.fullName} v={p.fullName} />
                <Item k={t.f.birthDate} v={p.birthDate ? (p.birthDateEstimated ? age : `${dateLong(p.birthDate + 'T12:00:00', l)} · ${age}`) : null} />
                <Item k={t.f.sex} v={p.sex ? (p.sex === 'male' ? t.f.male : t.f.female) : null} />
                <Item k={t.f.blood} v={p.bloodType} num />
                <Item k={t.f.phone} v={p.phone ? phoneText(p.phone) : null} num />
                <Item k={t.f.phone2} v={p.phone2 ? phoneText(p.phone2) : null} num />
                <Item k={t.f.nationalId} v={p.nationalId} num />
                <Item k={t.f.insuranceNo} v={p.insuranceNo} num />
                <Item k={t.f.marital} v={p.maritalStatus ? t.f[p.maritalStatus] : null} />
                <Item k={t.f.occupation} v={p.occupation} />
                <Item k={t.f.address} v={p.address} />
                <Item k={t.f.notes} v={p.notes} wide />
                <Item k={t.rxFile} v={fileNo(p.fileNo)} num />
                <Item k={t.fileOpened} v={dateLong(p.createdAt, l)} />
              </div>
            </section>
          )}
        </div>

        {can.clinical && tab === 'summary' && (
          <aside className="cl-aside">
            <HistoryCard kind="conditions" patientId={p.id} rows={rec.conditions ?? []} onChange={merge} />
            <HistoryCard kind="medications" patientId={p.id} rows={rec.medications ?? []} onChange={merge} />
            <section className="cl-card">
              <header className="cl-card-head"><h2 className="cl-card-title"><Icon name="heart" />{t.lastVitals}</h2></header>
              {!lastVitals ? <div className="cl-sum-empty">{t.noVitals}</div> : (
                <div className="cl-vitals-grid">
                  <VCell label={t.vitals.bp} v={lastVitals.bpSys && lastVitals.bpDia ? `${lastVitals.bpSys}/${lastVitals.bpDia}` : null} unit={t.units.bp} />
                  <VCell label={t.vitals.pulse} v={lastVitals.pulse} unit={t.units.pulse} />
                  <VCell label={t.vitals.temp} v={lastVitals.tempC} unit={t.units.temp} />
                  <VCell label={t.vitals.spo2} v={lastVitals.spo2} unit={t.units.spo2} />
                  <VCell label={t.vitals.weight} v={lastVitals.weightKg} unit={t.units.weight} />
                  <VCell label={t.vitals.bmi} v={bmi(lastVitals.weightKg, lastVitals.heightCm)} unit="" />
                </div>
              )}
            </section>
          </aside>
        )}
      </div>

      {editing && <PatientForm patient={p} onClose={() => setEditing(false)} onSaved={np => { setEditing(false); merge({ patient: np }); toast(t.saved); }} />}
      {composer && (
        <VisitComposer patient={p} mode={composer.mode} visit={composer.visit} lastRx={latestRx} onClose={() => setComposer(null)}
          onSaved={(r, paperData, wantReceipt) => {
            setComposer(null); toast(r.sendError ? t.ph.sendFailed : r.prescription?.sent ? t.ph.sentToast : t.saved);
            void load().then(nr => {
              const row = wantReceipt && r.visit ? nr?.payments?.find(x => x.visitId === r.visit!.id) : null;
              if (row) receipt(row);
            });
            if (paperData) print({ ...paperData, extra: { diagnosis: paperData.extra?.diagnosis ?? null, weightKg: paperData.extra?.weightKg ?? null, allergies: allergyNames } });
          }} />
      )}
      {sending && (
        <SendSheet patientId={p.id} rx={sending} onClose={() => setSending(null)}
          onSent={np => { setSending(null); toast(t.ph.sentToast); setRec(r => (r ? { ...r, prescriptions: (r.prescriptions ?? []).map(x => (x.id === np.id ? np : x)) } : r)); }} />
      )}
      {paying && (
        <PaymentSheet patient={p} row={paying} onClose={() => setPaying(null)}
          onSaved={(r, andPrint) => {
            setPaying(null); merge(r); toast(t.pay.saved);
            const row = r.payments.find(x => x.visitId === paying.visitId);
            if (andPrint && row) receipt(row);
          }} />
      )}
      {voiding && (
        <Confirm title={t.void} body={t.voidConfirm} confirm={t.void} cancel={t.cancel} danger onCancel={() => { setVoiding(null); setReason(''); }} onConfirm={doVoid}>
          <Field label={t.voidReason}><input className="cl-input" value={reason} onChange={e => setReason(e.target.value)} autoFocus maxLength={300} /></Field>
        </Confirm>
      )}
    </>
  );
}

function Item({ k, v, num, wide }: { k: string; v: string | null | undefined; num?: boolean; wide?: boolean }) {
  return (
    <div style={wide ? { gridColumn: '1 / -1' } : undefined}>
      <small>{k}</small>
      <span style={{ color: v ? undefined : 'var(--cl-faint)' }}>{num && v ? <bdi className="cl-num">{v}</bdi> : v || '—'}</span>
    </div>
  );
}

function VCell({ label, v, unit }: { label: string; v: string | number | null; unit: string }) {
  return <div><small>{label}</small><b>{v ?? '—'}{v != null && unit && <i>{unit}</i>}</b></div>;
}

function VisitCard({ v, rx, pay, canEdit, collapsed, onToggle, onEdit, onPrint, onVoid, onSend }: { v: Visit; rx?: Prescription; pay?: React.ReactNode; canEdit: boolean; collapsed?: boolean; onToggle?: () => void; onEdit: () => void; onPrint: (rx: Prescription) => void; onVoid: (rx: Prescription) => void; onSend: (rx: Prescription) => void }) {
  const { t, l, can } = usePanel();
  const vt = v.vitals;
  const vit: { label: string; value: string; unit: string; high?: boolean }[] = [];
  if (vt.bpSys && vt.bpDia) vit.push({ label: t.vitals.bp, value: `${vt.bpSys}/${vt.bpDia}`, unit: t.units.bp, high: vt.bpSys >= 140 || vt.bpDia >= 90 });
  if (vt.pulse) vit.push({ label: t.vitals.pulse, value: String(vt.pulse), unit: t.units.pulse, high: vt.pulse > 100 });
  if (vt.tempC) vit.push({ label: t.vitals.temp, value: String(vt.tempC), unit: t.units.temp, high: vt.tempC >= 37.8 });
  if (vt.spo2) vit.push({ label: t.vitals.spo2, value: String(vt.spo2), unit: t.units.spo2, high: vt.spo2 < 94 });
  if (vt.weightKg) vit.push({ label: t.vitals.weight, value: String(vt.weightKg), unit: t.units.weight });
  if (vt.glucose) vit.push({ label: t.vitals.glucose, value: String(vt.glucose), unit: t.units.glucose, high: vt.glucose >= 200 });
  const notes: [string, string | null][] = [[t.sections.complaint, v.complaint], [t.sections.history, v.history], [t.sections.examination, v.examination], [t.sections.plan, v.plan]];
  return (
    <article className="cl-card cl-visit">
      <header className="cl-visit-head">
        <span className="cl-visit-date">{dateLong(v.visitAt, l)}</span>
        <span className="cl-visit-doc cl-num">{time(v.visitAt, l)}</span>
        {v.doctorName && <span className="cl-visit-doc"><Icon name="stethoscope" size={14} />{v.doctorName}</span>}
        {v.edited && <span className="cl-badge cl-badge-grey">{t.edited}</span>}
        <span style={{ marginInlineStart: 'auto', display: 'flex', gap: 4 }}>
          {canEdit && !collapsed && <button className="cl-btn cl-btn-quiet cl-btn-sm" onClick={onEdit}><Icon name="edit" size={15} />{t.edit}</button>}
          {onToggle && <button className="cl-btn cl-btn-ghost cl-btn-sm" onClick={onToggle} aria-expanded={!collapsed}>{collapsed ? t.ux.showMore : t.ux.showLess}</button>}
        </span>
      </header>
      <div className="cl-visit-body">
        {v.diagnosis && <div className="cl-dx"><small>{t.sections.diagnosis}</small><span>{v.diagnosis}</span></div>}
        {collapsed && (
          <div className="cl-visit-peek">
            {!v.diagnosis && v.complaint && <span>{v.complaint}</span>}
            {rx && <span className="cl-badge cl-badge-grey">℞ {rx.items.length}</span>}
          </div>
        )}
      </div>
      {!collapsed && <div className="cl-visit-body cl-visit-rest">
        {vit.length > 0 && (
          <div className="cl-vitals">
            {vit.map(x => <span key={x.label} className="cl-vital" data-flag={x.high ? 'high' : undefined}>{x.label} <b className="cl-num">{x.value}</b>{x.unit}</span>)}
          </div>
        )}
        {notes.filter(([, x]) => x).map(([k, x]) => <div key={k} className="cl-note"><small>{k}</small><p>{x}</p></div>)}
        {rx && <RxBox rx={rx} onPrint={() => onPrint(rx)} onVoid={can.chart ? () => onVoid(rx) : undefined} onSend={can.chart ? () => onSend(rx) : undefined} />}
        {v.followUp && (
          <div className="cl-alert cl-alert-blue" style={{ padding: '8px 12px', fontSize: 13.5 }}>
            <Icon name="calendar" size={16} />{t.followUp}: <b>{dateLong(v.followUp + 'T12:00:00', l)}</b>
          </div>
        )}
        {pay}
      </div>}
    </article>
  );
}

function RxBox({ rx, onPrint, onVoid, onSend, showDate }: { rx: Prescription; onPrint: () => void; onVoid?: () => void; onSend?: () => void; showDate?: boolean }) {
  const { t, l } = usePanel();
  const given = rx.sent?.status === 'dispensed' || rx.sent?.status === 'partial';
  return (
    <div className={'cl-rx' + (showDate ? ' cl-card' : '')} data-voided={rx.voided}>
      <div className="cl-rx-head">
        <span className="rx">℞</span>
        <span>{showDate ? dateShort(rx.issuedAt, l) : t.rxTitle}{rx.doctorName && ` · ${rx.doctorName}`}</span>
        {rx.voided && <span className="cl-badge cl-badge-red">{t.voided}{rx.voidReason && `: ${rx.voidReason}`}</span>}
        {!rx.voided && (
          <span style={{ marginInlineStart: 'auto', display: 'flex', gap: 4 }}>
            {onVoid && <button className="cl-btn cl-btn-quiet cl-btn-sm" onClick={onVoid} style={{ color: 'var(--cl-muted)' }}><Icon name="ban" size={15} /><span className="cl-hide-sm">{t.void}</span></button>}
            {onSend && !given && <button className="cl-btn cl-btn-quiet cl-btn-sm" onClick={onSend}><Icon name="pill" size={15} /><span className="cl-hide-sm">{rx.sent?.status === 'sent' ? t.ph.sendOther : t.ph.send}</span></button>}
            <button className="cl-btn cl-btn-ghost cl-btn-sm" onClick={onPrint}><Icon name="print" size={15} />{t.print}</button>
          </span>
        )}
      </div>
      <ol className="cl-rx-items">
        {rx.items.map((i, n) => (
          <li key={n}><div><div className="cl-rx-drug"><bdi>{i.drug}</bdi></div>{sig(i) && <div className="cl-rx-sig">{sig(i)}</div>}{i.instructions && <div className="cl-rx-sig">{i.instructions}</div>}</div></li>
        ))}
      </ol>
      {rx.notes && <div style={{ padding: '0 14px 10px 48px', fontSize: 13, color: 'var(--cl-muted)' }}>{rx.notes}</div>}
      {!rx.voided && <SentLine rx={rx} />}
    </div>
  );
}

function AllergyBanner({ allergies, patientId, onChange }: { allergies: Allergy[]; patientId: string; onChange: (r: Partial<PatientRecord>) => void }) {
  const { t, can, toast } = usePanel();
  const [adding, setAdding] = useState(false);
  const [v, setV] = useState({ substance: '', reaction: '', severity: 'unknown' as Allergy['severity'] });
  const [manage, setManage] = useState(false);
  async function add() {
    if (!v.substance.trim()) return;
    try {
      onChange(await C.addHistory(patientId, 'allergies', { substance: v.substance.trim(), reaction: v.reaction.trim() || null, severity: v.severity }));
      setV({ substance: '', reaction: '', severity: 'unknown' }); setAdding(false);
    } catch (e) { toast(failure(t, e).text); }
  }
  async function remove(a: Allergy) {
    try { onChange(await C.removeHistory(patientId, 'allergies', a.id)); } catch (e) { toast(failure(t, e).text); }
  }
  const form = adding && (
    <div className="cl-card cl-allergy-form" style={{ padding: 14, display: 'grid', gridTemplateColumns: 'minmax(0,1.4fr) minmax(0,1.4fr) minmax(0,1fr) auto', gap: 10, alignItems: 'end' }}>
      <Field label={t.substance}><input className="cl-input" value={v.substance} onChange={e => setV({ ...v, substance: e.target.value })} autoFocus maxLength={120} onKeyDown={e => { if (e.key === 'Enter') void add(); }} /></Field>
      <Field label={t.reaction} hint={t.f.optional}><input className="cl-input" value={v.reaction} onChange={e => setV({ ...v, reaction: e.target.value })} maxLength={200} /></Field>
      <Field label={t.severityLabel}>
        <select className="cl-select" value={v.severity} onChange={e => setV({ ...v, severity: e.target.value as Allergy['severity'] })}>
          {(['severe', 'moderate', 'mild', 'unknown'] as const).map(s => <option key={s} value={s}>{t.severity[s]}</option>)}
        </select>
      </Field>
      <div style={{ display: 'flex', gap: 6 }}>
        <button className="cl-btn cl-btn-ghost" onClick={() => setAdding(false)}>{t.cancel}</button>
        <button className="cl-btn cl-btn-primary" onClick={add} disabled={!v.substance.trim()}>{t.add}</button>
      </div>
    </div>
  );
  if (allergies.length === 0) return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <span className="cl-noallergy"><Icon name="shield" size={17} />{t.noAllergies}</span>
        {can.chart && !adding && <button className="cl-btn cl-btn-quiet cl-btn-sm" onClick={() => setAdding(true)}><Icon name="plus" size={15} />{t.addAllergy}</button>}
      </div>
      {form}
    </>
  );
  return (
    <>
      <div className="cl-allergy" role="alert">
        <span className="cl-allergy-ico"><Icon name="alert" size={19} /></span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <b>{t.allergyAlert}</b>
          <div className="cl-allergy-items">
            {allergies.map(a => (
              <span key={a.id}>
                <strong><bdi>{a.substance}</bdi></strong>
                {a.reaction && <span style={{ opacity: .85 }}>({a.reaction})</span>}
                <em data-s={a.severity}>{t.severity[a.severity]}</em>
                {manage && <button className="cl-icon-btn" style={{ width: 24, height: 24, color: 'inherit' }} onClick={() => remove(a)} aria-label={t.remove}><Icon name="x" size={14} /></button>}
              </span>
            ))}
          </div>
        </div>
        {can.chart && (
          <div style={{ display: 'flex', gap: 6 }}>
            <button className="cl-btn cl-btn-sm cl-btn-danger" onClick={() => setManage(!manage)}>{manage ? t.done : t.edit}</button>
            <button className="cl-btn cl-btn-sm cl-btn-danger" onClick={() => setAdding(true)}><Icon name="plus" size={15} /><span className="cl-hide-sm">{t.add}</span></button>
          </div>
        )}
      </div>
      {form}
    </>
  );
}

function HistoryCard({ kind, patientId, rows, onChange }: { kind: 'conditions' | 'medications'; patientId: string; rows: (Condition | Medication)[]; onChange: (r: Partial<PatientRecord>) => void }) {
  const { t, can, toast } = usePanel();
  const [adding, setAdding] = useState(false);
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [k, setK] = useState<Condition['kind']>('chronic');
  const isCond = kind === 'conditions';
  async function add() {
    if (!a.trim()) return;
    const body = isCond ? { kind: k, title: a.trim(), since: b.trim() || null } : { name: a.trim(), dose: b.trim() || null };
    try { onChange(await C.addHistory(patientId, kind, body)); setA(''); setB(''); setAdding(false); } catch (e) { toast(failure(t, e).text); }
  }
  async function remove(id: string) {
    try { onChange(await C.removeHistory(patientId, kind, id)); } catch (e) { toast(failure(t, e).text); }
  }
  return (
    <section className="cl-card">
      <header className="cl-card-head">
        <h2 className="cl-card-title"><Icon name={isCond ? 'history' : 'pill'} />{isCond ? t.conditions : t.meds}</h2>
        {can.chart && !adding && <button className="cl-icon-btn" onClick={() => setAdding(true)} aria-label={t.add}><Icon name="plus" /></button>}
      </header>
      {rows.length === 0 && !adding && <div className="cl-sum-empty">{isCond ? t.noConditions : t.noMeds}</div>}
      {rows.length > 0 && (
        <ul className="cl-sum-list">
          {rows.map(r => {
            const c = r as Condition, m = r as Medication;
            return (
              <li key={r.id} style={{ opacity: r.active ? 1 : .55 }}>
                <span className="cl-sum-main">
                  <b><bdi>{isCond ? c.title : m.name}</bdi></b>
                  <small>{isCond ? [t.kinds[c.kind], c.since && `${t.since} ${c.since}`].filter(Boolean).join(' · ') : [m.dose, m.frequency, !m.active && t.stopped].filter(Boolean).join(' · ')}</small>
                </span>
                {can.chart && <button className="cl-icon-btn" onClick={() => remove(r.id)} aria-label={t.remove}><Icon name="trash" size={15} /></button>}
              </li>
            );
          })}
        </ul>
      )}
      {adding && (
        <div className="cl-mini-form">
          {isCond && (
            <div className="cl-chips">
              {(['chronic', 'past', 'surgical', 'family'] as const).map(x => <button key={x} className="cl-chip" aria-pressed={k === x} onClick={() => setK(x)}>{t.kinds[x]}</button>)}
            </div>
          )}
          <input className="cl-input" value={a} onChange={e => setA(e.target.value)} placeholder={isCond ? t.title : t.drug} autoFocus onKeyDown={e => { if (e.key === 'Enter') void add(); }} />
          <input className="cl-input" value={b} onChange={e => setB(e.target.value)} placeholder={isCond ? t.since : t.dose} onKeyDown={e => { if (e.key === 'Enter') void add(); }} />
          <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
            <button className="cl-btn cl-btn-ghost cl-btn-sm" onClick={() => setAdding(false)}>{t.cancel}</button>
            <button className="cl-btn cl-btn-primary cl-btn-sm" onClick={add} disabled={!a.trim()}>{t.add}</button>
          </div>
        </div>
      )}
    </section>
  );
}
