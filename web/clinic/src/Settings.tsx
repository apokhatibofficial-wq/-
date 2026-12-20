// The prescription letterhead (manager) with a live preview, and everyone's own professional details.
import { useEffect, useState } from 'react';
import { C, PrintFieldChoices, type ClinicPharmacy, type PrintField, type PrintSettings, defaultPrint } from './api';
import { usePanel } from './App';
import { Icon } from './icons';
import { Field, failure } from './ui';
import { Paper } from './Paper';
import { whiteLogo } from './logo';

export function Settings() {
  const { t, l, me, setMe, can, toast, busy: busyScreen } = usePanel();
  const [ps, setPs] = useState<PrintSettings>(me.print ?? defaultPrint(me.clinic.name));
  const [prof, setProf] = useState({ displayName: me.me.displayName, title: me.me.title ?? '', licenseNo: me.me.licenseNo ?? '' });
  const [busy, setBusy] = useState<'print' | 'profile' | null>(null);
  const [logoMsg, setLogoMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function pickLogo(file: File | undefined) {
    if (!file) return;
    const r = await whiteLogo(file);
    if ('ok' in r) { setPs(x => ({ ...x, printLogo: r.ok })); setLogoMsg({ ok: true, text: t.logo.ready }); return; }
    const m = { type: t.logo.errType, background: t.logo.errBackground, empty: t.logo.errEmpty, read: t.logo.errRead };
    setLogoMsg({ ok: false, text: m[r.error] });
  }
  const [err, setErr] = useState<{ text: string; field: string | null } | null>(null);
  useEffect(() => { C.settings().then(r => setPs(r.print)).catch(() => undefined); }, []);
  const n = (x: string | null) => (x && x.trim() ? x.trim() : null);
  const fields: PrintField[] = ps.printFields ?? ['date', 'fileNo'];
  const setField = (i: 0 | 1, v: string) => {
    const next: string[] = [fields[0] ?? '', fields[1] ?? ''];
    next[i] = v;
    setPs({ ...ps, printFields: next.filter((x, j) => x && next.indexOf(x) === j) as PrintField[] });
  };

  async function savePrint() {
    setBusy('print'); setErr(null);
    try {
      const r = await busyScreen(t.ux.busySave, () => C.saveSettings({ printName: ps.printName.trim(), printSpecialty: n(ps.printSpecialty), printPhone: n(ps.printPhone), printAddress: n(ps.printAddress), printFooter: n(ps.printFooter), printFields: fields, printLogo: ps.printLogo ?? null }));
      setPs(r.print); setMe({ ...me, print: r.print }); toast(t.saved);
    } catch (e) { setErr(failure(t, e)); } finally { setBusy(null); }
  }
  async function saveProfile() {
    setBusy('profile'); setErr(null);
    try {
      const r = await busyScreen(t.ux.busySave, () => C.profile({ displayName: prof.displayName.trim(), title: n(prof.title), licenseNo: n(prof.licenseNo) }));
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
                <div>
                  <div className="cl-label" style={{ fontWeight: 600 }}>{t.pf.title}</div>
                  <p className="cl-sub" style={{ margin: '4px 0 8px' }}>{t.pf.hint}</p>
                  <div className="cl-grid cl-grid-2">
                    {([0, 1] as const).map(i => (
                      <Field key={i} label={t.pf.box(i + 1)}>
                        <select className="cl-input" value={fields[i] ?? ''} onChange={e => setField(i, e.target.value)}>
                          <option value="">{t.pf.none}</option>
                          {PrintFieldChoices.filter(c => c === fields[i] || !fields.includes(c)).map(c => <option key={c} value={c}>{t.pf[c]}</option>)}
                        </select>
                      </Field>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="cl-label" style={{ fontWeight: 600 }}>{t.logo.title}</div>
                  <p className="cl-sub" style={{ margin: '4px 0 8px' }}>{t.logo.hint}</p>
                  <div className="cl-logo-row">
                    <div className="cl-logo-tile"><img src={ps.printLogo ?? '/assets/rx/cross.png'} alt="" /></div>
                    <label className="cl-btn cl-btn-ghost" style={{ cursor: 'pointer' }}>
                      <Icon name="plus" size={16} />{ps.printLogo ? t.logo.change : t.logo.upload}
                      <input type="file" accept="image/png,image/webp,image/svg+xml" hidden onChange={e => { void pickLogo(e.target.files?.[0]); e.target.value = ''; }} />
                    </label>
                    {ps.printLogo && <button type="button" className="cl-btn cl-btn-ghost" onClick={() => { setPs({ ...ps, printLogo: null }); setLogoMsg(null); }}>{t.logo.remove}</button>}
                  </div>
                  {(logoMsg || bad('printLogo')) && <p style={{ margin: '8px 0 0', fontSize: 13, color: logoMsg?.ok ? 'var(--cl-green, #05603a)' : 'var(--cl-red)' }}>{bad('printLogo') ?? logoMsg?.text}</p>}
                </div>
                <div><button className="cl-btn cl-btn-primary" disabled={busy !== null || !ps.printName.trim()} onClick={savePrint}><Icon name="check" />{busy === 'print' ? t.saving : t.save}</button></div>
              </div>
            </section>
          )}
          {can.chart && <PharmaciesCard />}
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
                print: { ...ps, printName: ps.printName || me.clinic.name, printFields: fields }, doctorName: prof.displayName, doctorTitle: n(prof.title), licenseNo: n(prof.licenseNo),
                patient: { fullName: l === 'ar' ? 'اسم المريض' : 'Patient name', birthDate: null, birthDateEstimated: false, fileNo: 1, sex: 'male', insuranceNo: null, phone: null, bloodType: null },
                extra: { diagnosis: null, weightKg: null, allergies: [] },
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

/** The pharmacies the clinic's doctors may send prescriptions to, picked from those MEDLINK has opened. */
function PharmaciesCard() {
  const { t, toast } = usePanel();
  const [list, setList] = useState<ClinicPharmacy[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => { C.pharmacies().then(r => setList(r.pharmacies)).catch(() => setList([])); }, []);
  async function toggle(p: ClinicPharmacy) {
    setBusy(p.id);
    try {
      await C.linkPharmacy(p.id, !p.linked);
      setList(l => l?.map(x => (x.id === p.id ? { ...x, linked: !p.linked } : x)) ?? l);
      toast(t.saved);
    } catch (e) { toast(failure(t, e).text); } finally { setBusy(null); }
  }
  const sorted = list ? [...list].sort((a, b) => Number(b.linked) - Number(a.linked)) : null;
  return (
    <section className="cl-card">
      <header className="cl-card-head"><h2 className="cl-card-title"><Icon name="pill" />{t.ph.card}</h2>{list && <span className="cl-count">{list.filter(p => p.linked).length}</span>}</header>
      <div className="cl-card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <p className="cl-sub" style={{ margin: 0, fontSize: 13.5 }}>{t.ph.cardSub}</p>
        {sorted === null ? <div className="cl-skel" style={{ height: 42 }} /> : sorted.length === 0 ? <p className="cl-sub" style={{ margin: 0 }}>{t.ph.empty}</p> : (
          <ul className="cl-list" style={{ border: '1px solid var(--cl-line)', borderRadius: 8 }}>
            {sorted.map(p => (
              <li key={p.id} className="cl-row" style={{ cursor: 'default' }}>
                <span className="cl-row-main">
                  <span className="cl-row-title">{p.name}</span>
                  <span className="cl-row-meta">{[p.city, p.address].filter(Boolean).join(' · ')}{p.phone && <bdi className="cl-num" dir="ltr">{p.phone}</bdi>}</span>
                </span>
                {p.linked && <span className="cl-badge cl-badge-green"><Icon name="check" size={13} />{t.ph.linked}</span>}
                <button className={'cl-btn cl-btn-sm ' + (p.linked ? 'cl-btn-ghost' : 'cl-btn-primary')} disabled={busy !== null} onClick={() => void toggle(p)}>
                  {p.linked ? t.ph.remove : <><Icon name="plus" size={15} />{t.ph.add}</>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
