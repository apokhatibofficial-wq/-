// The prescription letterhead (manager) with a live preview, and everyone's own professional details.
import { useEffect, useState } from 'react';
import { C, type PrintSettings } from './api';
import { usePanel } from './App';
import { Icon } from './icons';
import { Field, failure } from './ui';
import { Paper } from './Paper';

export function Settings() {
  const { t, l, me, setMe, can, toast } = usePanel();
  const [ps, setPs] = useState<PrintSettings>(me.print ?? { printName: me.clinic.name, printSpecialty: null, printPhone: null, printAddress: null, printFooter: null });
  const [prof, setProf] = useState({ displayName: me.me.displayName, title: me.me.title ?? '', licenseNo: me.me.licenseNo ?? '' });
  const [busy, setBusy] = useState<'print' | 'profile' | null>(null);
  const [err, setErr] = useState<{ text: string; field: string | null } | null>(null);
  useEffect(() => { C.settings().then(r => setPs(r.print)).catch(() => undefined); }, []);
  const n = (x: string | null) => (x && x.trim() ? x.trim() : null);

  async function savePrint() {
    setBusy('print'); setErr(null);
    try {
      const r = await C.saveSettings({ printName: ps.printName.trim(), printSpecialty: n(ps.printSpecialty), printPhone: n(ps.printPhone), printAddress: n(ps.printAddress), printFooter: n(ps.printFooter) });
      setPs(r.print); setMe({ ...me, print: r.print }); toast(t.saved);
    } catch (e) { setErr(failure(t, e)); } finally { setBusy(null); }
  }
  async function saveProfile() {
    setBusy('profile'); setErr(null);
    try {
      const r = await C.profile({ displayName: prof.displayName.trim(), title: n(prof.title), licenseNo: n(prof.licenseNo) });
      setMe({ ...me, me: r.me }); toast(t.saved);
    } catch (e) { setErr(failure(t, e)); } finally { setBusy(null); }
  }
  const bad = (f: string) => (err?.field === f ? err.text : null);
  const set = (k: keyof PrintSettings) => (e: React.ChangeEvent<HTMLInputElement>) => setPs({ ...ps, [k]: e.target.value });
  return (
    <>
      <div className="cl-head"><div><h1 className="cl-h1">{t.nav.settings}</h1><p className="cl-sub">{t.settingsSub}</p></div></div>
      {err && !err.field && <div className="cl-alert cl-alert-red"><Icon name="alert" />{err.text}</div>}
      <div className="cl-settings">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {can.settings && (
            <section className="cl-card">
              <header className="cl-card-head"><h2 className="cl-card-title"><Icon name="print" />{t.printCard}</h2></header>
              <div className="cl-card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <Field label={t.pName} error={bad('printName')}><input className="cl-input" value={ps.printName} onChange={set('printName')} maxLength={120} /></Field>
                <Field label={t.pSpecialty} hint={t.f.optional}><input className="cl-input" value={ps.printSpecialty ?? ''} onChange={set('printSpecialty')} maxLength={160} /></Field>
                <div className="cl-grid cl-grid-2">
                  <Field label={t.pPhone} hint={t.f.optional}><input className="cl-input cl-num" value={ps.printPhone ?? ''} onChange={set('printPhone')} maxLength={60} style={{ textAlign: 'start' }} /></Field>
                  <Field label={t.pAddress} hint={t.f.optional}><input className="cl-input" value={ps.printAddress ?? ''} onChange={set('printAddress')} maxLength={200} /></Field>
                </div>
                <Field label={t.pFooter} hint={t.f.optional}><input className="cl-input" value={ps.printFooter ?? ''} onChange={set('printFooter')} placeholder={t.pFooterPh} maxLength={300} /></Field>
                <div><button className="cl-btn cl-btn-primary" disabled={busy !== null || !ps.printName.trim()} onClick={savePrint}><Icon name="check" />{busy === 'print' ? t.saving : t.save}</button></div>
              </div>
            </section>
          )}
          <section className="cl-card">
            <header className="cl-card-head"><h2 className="cl-card-title"><Icon name="user" />{t.profileCard}</h2></header>
            <div className="cl-card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <Field label={t.displayName} error={bad('displayName')}><input className="cl-input" value={prof.displayName} onChange={e => setProf({ ...prof, displayName: e.target.value })} maxLength={120} /></Field>
              <div className="cl-grid cl-grid-2">
                <Field label={t.memberTitle} hint={t.f.optional}><input className="cl-input" value={prof.title} onChange={e => setProf({ ...prof, title: e.target.value })} placeholder={t.memberTitlePh} maxLength={120} /></Field>
                <Field label={t.license} hint={t.f.optional}><input className="cl-input cl-num" value={prof.licenseNo} onChange={e => setProf({ ...prof, licenseNo: e.target.value })} maxLength={60} style={{ textAlign: 'start' }} /></Field>
              </div>
              <div className="cl-row-meta"><span className="cl-num">{me.me.email}</span><span>· {me.me.roles.map(r => t.roles[r] ?? r).join(' · ')}</span><span className="cl-badge cl-badge-blue"><Icon name="shield" size={12} />2FA</span></div>
              <div><button className="cl-btn cl-btn-primary" disabled={busy !== null || !prof.displayName.trim()} onClick={saveProfile}><Icon name="check" />{busy === 'profile' ? t.saving : t.save}</button></div>
            </div>
          </section>
        </div>
        <section className="cl-card">
          <header className="cl-card-head"><h2 className="cl-card-title"><Icon name="file" />{t.preview}</h2><span className="cl-count">A5</span></header>
          <div className="cl-paper-preview">
            <div style={{ zoom: 0.78 }}>
              <Paper t={t} l={l} d={{
                print: { ...ps, printName: ps.printName || me.clinic.name }, doctorName: prof.displayName, doctorTitle: n(prof.title), licenseNo: n(prof.licenseNo),
                patient: { fullName: l === 'ar' ? 'اسم المريض' : 'Patient name', birthDate: null, birthDateEstimated: false, fileNo: 1 },
                issuedAt: new Date().toISOString(),
                items: [{ drug: 'Amoxicillin 500 mg', dose: l === 'ar' ? 'كبسولة' : '1 capsule', frequency: t.freq[2], duration: l === 'ar' ? '7 أيام' : '7 days', instructions: null }],
                notes: null, verify: 'sample',
              }} />
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
