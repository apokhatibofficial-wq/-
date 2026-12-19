// Register or edit a patient. Only the name is required; age or date of birth; warns before a second file for the same person.
import { useState } from 'react';
import { ApiError } from '@medlink/shared/api';
import { C, type Patient, type PatientInput, type Sex } from './api';
import { usePanel } from './App';
import { Icon } from './icons';
import { Avatar, Field, Sheet, failure } from './ui';
import { ageText, ageYears, fileNo, phoneText, todayLocal } from './format';

const Blood = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const Marital = ['single', 'married', 'divorced', 'widowed'] as const;

export function PatientForm({ patient, initialName, onClose, onSaved }: { patient?: Patient; initialName?: string; onClose: () => void; onSaved: (p: Patient) => void }) {
  const { t, l, go, busy: busyScreen } = usePanel();
  const today = todayLocal();
  const [v, setV] = useState({
    fullName: patient?.fullName ?? initialName ?? '', sex: (patient?.sex ?? null) as Sex | null,
    mode: (patient?.birthDate && !patient.birthDateEstimated ? 'dob' : 'age') as 'age' | 'dob',
    age: patient?.birthDate ? String(ageYears(patient.birthDate, today)) : '', birthDate: patient?.birthDate ?? '',
    phone: patient?.phone ?? '', phone2: patient?.phone2 ?? '', nationalId: patient?.nationalId ?? '', insuranceNo: patient?.insuranceNo ?? '', address: patient?.address ?? '',
    occupation: patient?.occupation ?? '', maritalStatus: patient?.maritalStatus ?? '', bloodType: patient?.bloodType ?? '', notes: patient?.notes ?? '',
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ text: string; field: string | null } | null>(null);
  const [dupes, setDupes] = useState<Patient[] | null>(null);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setV({ ...v, [k]: e.target.value });
  const s = (x: string) => (x.trim() ? x.trim() : null);

  async function save(force = false) {
    if (!v.fullName.trim()) { setErr({ text: t.errors.required, field: 'fullName' }); return; }
    setBusy(true); setErr(null);
    const unchangedAge = patient?.birthDate && patient.birthDateEstimated && v.mode === 'age' && v.age === String(ageYears(patient.birthDate, today));
    const b: PatientInput = {
      fullName: v.fullName.trim(), sex: v.sex,
      birthDate: v.mode === 'dob' ? s(v.birthDate) : unchangedAge ? patient!.birthDate : null,
      ageYears: v.mode === 'age' && !unchangedAge && v.age.trim() ? Number(v.age) : null,
      birthDateEstimated: v.mode === 'age' && !!unchangedAge ? true : undefined,
      phone: s(v.phone), phone2: s(v.phone2), nationalId: s(v.nationalId), insuranceNo: s(v.insuranceNo), address: s(v.address), occupation: s(v.occupation),
      maritalStatus: s(v.maritalStatus), bloodType: s(v.bloodType), notes: s(v.notes), force: force || undefined,
    };
    try {
      const r = await busyScreen(t.ux.busySave, () => (patient ? C.updatePatient(patient.id, b) : C.createPatient(b)));
      onSaved(r.patient);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'POSSIBLE_DUPLICATE') {
        const d = e.detail as { candidates?: Patient[]; detail?: { candidates?: Patient[] } } | undefined;
        setDupes(d?.candidates ?? d?.detail?.candidates ?? []);
      } else setErr(failure(t, e));
    } finally { setBusy(false); }
  }
  const bad = (f: string) => (err?.field === f ? err.text : null);

  if (dupes) return (
    <Sheet small title={t.dupTitle} sub={t.dupBody} onClose={onClose}
      foot={<><button className="cl-btn cl-btn-ghost" onClick={() => setDupes(null)}>{t.cancel}</button><button className="cl-btn cl-btn-primary" disabled={busy} onClick={() => save(true)}>{t.dupCreate}</button></>}>
      <div className="cl-card">
        <ul className="cl-list">
          {dupes.map(p => (
            <li key={p.id}>
              <button className="cl-row" onClick={() => { onClose(); go({ page: 'patient', id: p.id }); }}>
                <Avatar id={p.id} name={p.fullName} size={38} />
                <span className="cl-row-main">
                  <span className="cl-row-title">{p.fullName}</span>
                  <span className="cl-row-meta">
                    <span className="cl-file">{fileNo(p.fileNo)}</span>
                    {p.birthDate && <span>{ageText(p.birthDate, today, l, p.birthDateEstimated)}</span>}
                    {p.phone && <span className="cl-num">{phoneText(p.phone)}</span>}
                  </span>
                </span>
                <span className="cl-btn cl-btn-quiet cl-btn-sm">{t.dupOpen}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Sheet>
  );

  return (
    <Sheet title={patient ? t.formEdit : t.formNew} sub={t.formSub} onClose={onClose}
      foot={<>
        {err && !err.field && <span className="grow" style={{ color: 'var(--cl-red)' }}>{err.text}</span>}
        <button className="cl-btn cl-btn-ghost" onClick={onClose}>{t.cancel}</button>
        <button className="cl-btn cl-btn-primary" disabled={busy} onClick={() => save()}><Icon name="check" />{busy ? t.saving : t.save}</button>
      </>}>
      <form className="cl-section" onSubmit={e => { e.preventDefault(); void save(); }}>
        <h3 className="cl-section-title"><Icon name="user" />{t.tabs.profile}</h3>
        <Field label={t.f.fullName} error={bad('fullName')}>
          <input className="cl-input" value={v.fullName} onChange={set('fullName')} placeholder={t.f.fullNamePh} autoFocus aria-invalid={!!bad('fullName')} maxLength={120} />
        </Field>
        <div className="cl-grid cl-grid-2">
          <div className="cl-field">
            <span className="cl-label">{t.f.sex}</span>
            <div className="cl-seg" role="group">
              <button type="button" aria-pressed={v.sex === 'male'} onClick={() => setV({ ...v, sex: v.sex === 'male' ? null : 'male' })}>{t.f.male}</button>
              <button type="button" aria-pressed={v.sex === 'female'} onClick={() => setV({ ...v, sex: v.sex === 'female' ? null : 'female' })}>{t.f.female}</button>
            </div>
          </div>
          <div className="cl-field">
            <span className="cl-label">
              <span className="cl-seg" role="group" style={{ padding: 2 }}>
                <button type="button" style={{ height: 24, fontSize: 12 }} aria-pressed={v.mode === 'age'} onClick={() => setV({ ...v, mode: 'age' })}>{t.f.ageMode}</button>
                <button type="button" style={{ height: 24, fontSize: 12 }} aria-pressed={v.mode === 'dob'} onClick={() => setV({ ...v, mode: 'dob' })}>{t.f.dobMode}</button>
              </span>
            </span>
            {v.mode === 'age'
              ? <input className="cl-input cl-num" inputMode="numeric" value={v.age} onChange={e => setV({ ...v, age: e.target.value.replace(/[^\d]/g, '').slice(0, 3) })} placeholder={t.f.years} aria-label={t.f.ageMode} aria-invalid={!!bad('ageYears')} />
              : <input className="cl-input" type="date" max={today} value={v.birthDate} onChange={set('birthDate')} aria-label={t.f.birthDate} aria-invalid={!!bad('birthDate')} />}
            {(bad('ageYears') || bad('birthDate')) && <span className="cl-field-err">{bad('ageYears') || bad('birthDate')}</span>}
          </div>
        </div>
        <div className="cl-grid cl-grid-2">
          <Field label={t.f.phone} error={bad('phone')}><input className="cl-input cl-num" type="tel" value={v.phone} onChange={set('phone')} placeholder="09xx xxx xxx" aria-invalid={!!bad('phone')} style={{ textAlign: 'start' }} /></Field>
          <Field label={t.f.phone2} hint={t.f.optional} error={bad('phone2')}><input className="cl-input cl-num" type="tel" value={v.phone2} onChange={set('phone2')} aria-invalid={!!bad('phone2')} style={{ textAlign: 'start' }} /></Field>
        </div>
        <button type="submit" hidden />
      </form>
      <section className="cl-section">
        <h3 className="cl-section-title"><Icon name="file" />{t.f.notes}</h3>
        <div className="cl-grid cl-grid-3">
          <Field label={t.f.blood}>
            <select className="cl-select" value={v.bloodType} onChange={set('bloodType')}><option value="">{t.f.unknown}</option>{Blood.map(b => <option key={b} value={b}>{b}</option>)}</select>
          </Field>
          <Field label={t.f.marital}>
            <select className="cl-select" value={v.maritalStatus} onChange={set('maritalStatus')}><option value="">—</option>{Marital.map(m => <option key={m} value={m}>{t.f[m]}</option>)}</select>
          </Field>
          <Field label={t.f.occupation}><input className="cl-input" value={v.occupation} onChange={set('occupation')} maxLength={80} /></Field>
        </div>
        <div className="cl-grid cl-grid-2">
          <Field label={t.f.address}><input className="cl-input" value={v.address} onChange={set('address')} maxLength={200} /></Field>
          <Field label={t.f.nationalId} error={bad('nationalId')}><input className="cl-input cl-num" value={v.nationalId} onChange={set('nationalId')} maxLength={40} style={{ textAlign: 'start' }} /></Field>
        </div>
        <Field label={t.f.insuranceNo} hint={t.f.optional} error={bad('insuranceNo')}><input className="cl-input cl-num" dir="auto" value={v.insuranceNo} onChange={set('insuranceNo')} maxLength={60} style={{ textAlign: 'start', maxWidth: 360 }} /></Field>
        <Field label={t.f.notes} hint={t.f.optional}><textarea className="cl-textarea" value={v.notes} onChange={set('notes')} placeholder={t.f.notesPh} maxLength={2000} /></Field>
      </section>
    </Sheet>
  );
}
