import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError, type AuditEntry, type Hospital, type HospitalDetail, type Me, type Names, type Reports, type Status } from '@medlink/shared/api';
import { A, C, COMPANY_PERMS, HOSPITAL_PERMS, LANGS, LANG_TAG, ROLE_LABELS, T, type Lang, type Mark } from './i18n';
import { tzLabel, tzOptions } from '@medlink/shared/timezones';
import { UsersPanel } from '@medlink/shared/UsersPanel';
import type { ManagedUser, PlatformSettings } from '@medlink/shared/api';
import { cleanSlugInput, SLUG_RE, slugify } from '@medlink/shared/slug';
import { LangPill } from '@medlink/shared/LangPill';
import { D, DoctorsTab } from './Doctors';
import { ClinicsTab, clinicAddLabel, clinicTabLabel, clinicTabSub } from './Clinics';
import { PharmaciesTab, pharmacyAddLabel, pharmacyTabLabel, pharmacyTabSub } from './Pharmacies';

const BOOK_BASE = 'medlink.website/book/';
type SlugState = '' | 'ok' | 'bad' | 'taken' | 'checking';
type Tab = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
/** Used only until System settings have loaded; the real default comes from the server. */
const DEFAULT_TZ = 'Asia/Damascus';

const nameIn = (n: Names, l: Lang) => (l === 'tr' ? n.tr || n.en : n[l]);

function useWidth() {
  const [w, setW] = useState(window.innerWidth);
  useEffect(() => {
    const on = () => setW(window.innerWidth);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return w;
}

/** Asks the server whether a slug is free; the client regex only avoids pointless requests. */
function useSlugCheck(slug: string, hospitalId: string | null, unchanged: boolean): SlugState {
  const [state, setState] = useState<SlugState>('');
  useEffect(() => {
    if (!slug) { setState(''); return; }
    if (unchanged) { setState('ok'); return; }
    if (!SLUG_RE.test(slug)) { setState('bad'); return; }
    setState('checking');
    const h = setTimeout(() => {
      const q = '/admin/slugs/check?slug=' + encodeURIComponent(slug) + (hospitalId ? '&hospitalId=' + encodeURIComponent(hospitalId) : '');
      api<{ state: string }>('GET', q)
        .then(r => setState(r.state === 'ok' || r.state === 'current' ? 'ok' : r.state === 'bad' ? 'bad' : 'taken'))
        .catch(() => setState(''));
    }, 300);
    return () => clearTimeout(h);
  }, [slug, hospitalId, unchanged]);
  return state;
}

type Props = { lang: Lang; onLang: (l: Lang) => void; me: Me; onSignedOut: () => void };

export function Console({ lang: L, onLang, me, onSignedOut }: Props) {
  const t = T[L];
  const a = A[L];
  const c = C[L];
  const w = useWidth();
  const wide = w >= 900;
  const can = (p: string) => me.permissions.includes(p);
  const canAudit = can('ViewAuditFull') || can('ViewAuditHospitalOnly');

  const [tab, setTab] = useState<Tab>(0);
  const [newDoctor, setNewDoctor] = useState(false);
  const doneNewDoctor = useCallback(() => setNewDoctor(false), []);
  const [newClinic, setNewClinic] = useState(false);
  const doneNewClinic = useCallback(() => setNewClinic(false), []);
  const [newPharmacy, setNewPharmacy] = useState(false);
  const doneNewPharmacy = useCallback(() => setNewPharmacy(false), []);
  const [hs, setHs] = useState<Hospital[] | null>(null);
  const [loadErr, setLoadErr] = useState(false);
  const [q, setQ] = useState('');
  const [sf, setSf] = useState<'all' | Status>('all');
  const [copied, setCopied] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number>();

  const flash = useCallback((m: string) => {
    setToast(m);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  const load = useCallback(async () => {
    setLoadErr(false);
    try {
      const r = await api<{ hospitals: Hospital[] }>('GET', '/admin/hospitals');
      setHs(r.hospitals);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) onSignedOut();
      else setLoadErr(true);
    }
  }, [onSignedOut]);
  useEffect(() => { void load(); }, [load]);

  const [platform, setPlatform] = useState<PlatformSettings | null>(null);
  const loadPlatform = useCallback(() => { api<PlatformSettings>('GET', '/admin/settings').then(setPlatform).catch(() => undefined); }, []);
  useEffect(loadPlatform, [loadPlatform]);

  async function signOut() {
    await api('POST', '/auth/logout', {}).catch(() => undefined);
    onSignedOut();
  }

  // ------------------------------------------------------------ status helpers
  const st = (x: Status): [string, string, string] =>
    ({ active: [t.active, '#e7f6ee', '#13795b'], suspended: [t.suspended, '#fdecea', '#8a1c12'], pending: [t.pending, '#fff4e5', '#7a4300'] } as const)[x] as [string, string, string];
  const syncInfo = (h: Hospital): [string, string] => {
    if (!h.lastSyncAt) return [t.syncNever, '#c9cfe3'];
    const mins = Math.round((Date.now() - new Date(h.lastSyncAt).getTime()) / 60000);
    if (mins < 60) return [t.syncOk(mins), '#13795b'];
    const hrs = Math.round(mins / 60);
    return [t.syncLate(hrs), hrs > 24 ? '#b42318' : '#e8a317'];
  };
  const fmtDate = (s: string) => new Date(s).toLocaleDateString(L === 'ar' ? 'ar-u-nu-latn' : L, { year: 'numeric', month: 'short', day: 'numeric' });

  // ------------------------------------------------------------ drawer
  const [selId, setSelId] = useState<string | null>(null);
  const [detail, setDetail] = useState<HospitalDetail | null>(null);
  const [edit, setEdit] = useState<{ name: { ar: string; en: string; tr: string }; slug: string; timezone: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [drawerErr, setDrawerErr] = useState('');
  const [rules, setRules] = useState({ window: '', notice: '' });
  const sh = hs?.find(h => h.id === selId) ?? null;

  const openDrawer = async (h: Hospital) => {
    setSelId(h.id);
    setDrawerErr('');
    setEdit({ name: { ar: h.name.ar, en: h.name.en, tr: h.name.tr ?? '' }, slug: h.slug, timezone: h.timezone });
    setRules({ window: h.bookingWindowDays == null ? '' : String(h.bookingWindowDays), notice: h.minNoticeMin == null ? '' : String(h.minNoticeMin) });
    setDetail(null);
    try { setDetail(await api<HospitalDetail>('GET', '/admin/hospitals/' + encodeURIComponent(h.id))); } catch { /* facts stay empty */ }
  };
  const closeDrawer = () => { setSelId(null); setEdit(null); setDetail(null); };

  const editSlugState = useSlugCheck(edit?.slug ?? '', selId, !!sh && edit?.slug === sh.slug);
  const changed = !!sh && !!edit && (edit.name.ar !== sh.name.ar || edit.name.en !== sh.name.en || edit.name.tr !== (sh.name.tr ?? '') || edit.slug !== sh.slug || edit.timezone !== sh.timezone);
  const cantSave = !can('HospitalsCreateEdit') || !changed || editSlugState !== 'ok' || !edit?.name.ar.trim() || !edit?.name.en.trim() || saving;

  async function saveDrawer() {
    if (cantSave || !sh || !edit) return;
    setSaving(true);
    setDrawerErr('');
    try {
      await api('PATCH', '/admin/hospitals/' + encodeURIComponent(sh.id), { nameAr: edit.name.ar, nameEn: edit.name.en, nameTr: edit.name.tr, slug: edit.slug, timezone: edit.timezone });
      await load();
      setDetail(await api<HospitalDetail>('GET', '/admin/hospitals/' + encodeURIComponent(sh.id)));
      flash(t.saved);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'SLUG_CHANGE_TOO_SOON' && typeof e.detail === 'string') setDrawerErr(a.tooSoon(fmtDate(e.detail)));
      else if (e instanceof ApiError && (e.code === 'SLUG_TAKEN' || e.code === 'SLUG_INVALID')) setDrawerErr(e.code === 'SLUG_TAKEN' ? t.slugTaken : t.slugBad);
      else setDrawerErr(a.errGeneric);
    } finally {
      setSaving(false);
    }
  }

  const parseRule = (v: string, max: number, min: number) => (v.trim() === '' ? null : Number.isInteger(Number(v)) && Number(v) >= min && Number(v) <= max ? Number(v) : NaN);
  const ruleWindow = parseRule(rules.window, 365, 1), ruleNotice = parseRule(rules.notice, 1440, 0);
  const rulesChanged = !!sh && (ruleWindow !== sh.bookingWindowDays || ruleNotice !== sh.minNoticeMin);
  const rulesValid = !Number.isNaN(ruleWindow) && !Number.isNaN(ruleNotice);
  async function saveRules() {
    if (!sh || !rulesValid) return;
    setDrawerErr('');
    try {
      await api('PUT', '/admin/hospitals/' + encodeURIComponent(sh.id) + '/booking-rules', { bookingWindowDays: ruleWindow, minNoticeMin: ruleNotice });
      await load();
      flash(c.rulesSaved);
    } catch { setDrawerErr(a.errGeneric); }
  }

  // ------------------------------------------------------------ modals
  const [modal, setModal] = useState<'create' | 'suspend' | 'recover' | null>(null);
  const [busy, setBusy] = useState(false);
  const [modalErr, setModalErr] = useState('');
  const [form, setForm] = useState({ ar: '', en: '', tr: '', email: '', slug: '', slugTouched: false, timezone: DEFAULT_TZ });
  const [created, setCreated] = useState<{ id: string; slug: string; name: string; emailSent: boolean } | null>(null);
  const [reason, setReason] = useState('');
  const [checks, setChecks] = useState([false, false, false]);
  const [recoverDone, setRecoverDone] = useState<null | boolean>(null);
  const createSlugState = useSlugCheck(modal === 'create' ? form.slug : '', null, false);

  const openModal = (m: 'create' | 'suspend' | 'recover') => {
    setModal(m); setBusy(false); setModalErr('');
    if (m === 'create') { setCreated(null); setForm({ ar: '', en: '', tr: '', email: '', slug: '', slugTouched: false, timezone: platform?.defaultTimezone ?? DEFAULT_TZ }); }
    if (m === 'suspend') setReason('');
    if (m === 'recover') { setChecks([false, false, false]); setRecoverDone(null); }
  };
  const closeModal = () => { setModal(null); setBusy(false); };

  const setF = (k: 'ar' | 'en' | 'tr' | 'email', v: string) =>
    setForm(f => { const nf = { ...f, [k]: v }; if (k === 'en' && !f.slugTouched) nf.slug = slugify(v); return nf; });

  async function confirmModal() {
    setBusy(true);
    setModalErr('');
    try {
      if (modal === 'create') {
        const r = await api<{ id: string; slug: string; emailSent: boolean }>('POST', '/admin/hospitals', {
          nameAr: form.ar.trim(), nameEn: form.en.trim(), nameTr: form.tr.trim() || null, adminEmail: form.email.trim(), slug: form.slug, timezone: form.timezone,
        });
        setCreated({ id: r.id, slug: r.slug, name: L === 'ar' ? form.ar.trim() : form.en.trim(), emailSent: r.emailSent });
        await load();
      } else if (modal === 'suspend' && sh) {
        const re = sh.status === 'suspended';
        await api('POST', `/admin/hospitals/${encodeURIComponent(sh.id)}/${re ? 'reactivate' : 'suspend'}`, { reason: reason.trim() });
        await load();
        closeModal();
      } else if (modal === 'recover' && sh) {
        const r = await api<{ emailSent: boolean }>('POST', `/admin/hospitals/${encodeURIComponent(sh.id)}/recover-admin`, { checks });
        setRecoverDone(r.emailSent);
      }
    } catch (e) {
      const c = e instanceof ApiError ? e.code : '';
      setModalErr(c === 'SLUG_TAKEN' ? t.slugTaken : c === 'SLUG_INVALID' ? t.slugBad : c === 'EMAIL_TAKEN' ? a.emailTaken
        : c === 'TIMEZONE_INVALID' ? C[L].tzInvalid : c === 'NO_ADMIN' ? a.noAdmin : c === 'NETWORK' ? a.errNetwork : a.errGeneric);
    } finally {
      setBusy(false);
    }
  }

  // ------------------------------------------------------------ data for tabs
  const ql = q.trim().toLowerCase();
  const base = useMemo(() => (hs ?? []).filter(h => !ql || LANGS.some(l => (h.name[l] ?? '').toLowerCase().includes(ql))
    || h.id.toLowerCase().includes(ql) || (h.slug ?? '').includes(ql)), [hs, ql]);
  const rows = base.filter(h => sf === 'all' || h.status === sf);

  const navLabels = [...t.nav, c.team, c.system, D[L].tab, clinicTabLabel(L), pharmacyTabLabel(L)];
  const subs = [...t.subs, c.teamSub, c.systemSub, D[L].sub, clinicTabSub(L), pharmacyTabSub(L)];
  // Clinics (7), Pharmacies (8) and Doctors (6) come right after Hospitals.
  const tabs: Tab[] = ([0, 7, 8, 6, 1, 2, 3, 4, 5] as Tab[]).filter(i => (i !== 2 || canAudit) && (i !== 4 || can('ManageTeam')));
  const roleLabel = me.roles.map(r => a.roleNames[r] ?? r).join(' · ');

  const nav = (cls: string) => (
    <nav className={cls}>
      {tabs.map(i => <button key={i} type="button" aria-current={tab === i ? 'page' : undefined} onClick={() => setTab(i)}>{navLabels[i]}</button>)}
    </nav>
  );

  return (
    <div className="console">
      {wide && (
        <aside className="side">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '0 8px' }}>
            <img className="logo" src="/assets/medlink-logo-white.svg" alt="MEDLINK" style={{ width: 150, height: 'auto' }} />
            <span style={{ fontSize: 11, color: '#b9c2f0' }}>{t.consoleName}</span>
          </div>
          {nav('')}
          <div style={{ flex: 1 }} />
          <img className="logo" src="/assets/khatib-logo-white.svg" alt="KHATIB TECHNICAL SOLUTIONS" style={{ width: 150, height: 'auto', padding: '0 8px', opacity: 0.9 }} />
          <div className="user-card">
            <bdi dir="ltr" className="ellipsis" style={{ fontSize: 13, fontWeight: 600 }} title={me.email}>{me.email}</bdi>
            <span style={{ fontSize: 12, color: '#d6dcff' }}>{roleLabel} · 2FA</span>
            <button type="button" className="btn-link" onClick={signOut}>{a.signOut}</button>
          </div>
        </aside>
      )}

      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        {!wide && (
          <div className="topbar">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <img src="/assets/medlink-logo-white.svg" alt="MEDLINK" style={{ height: 34, width: 'auto' }} />
              <button type="button" className="btn-link" style={{ color: '#d6dcff', fontSize: 13 }} onClick={signOut}>{a.signOut}</button>
            </div>
            {nav('')}
          </div>
        )}

        <main className="main">
          <div className="title-row">
            <div style={{ flex: '1 1 280px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <h1>{navLabels[tab]}</h1>
              <div style={{ fontSize: 14, color: 'var(--muted)' }}>{subs[tab]}</div>
            </div>
            <LangPill lang={L} onLang={onLang} />
            {tab === 0 && can('HospitalsCreateEdit') && (
              <button type="button" className="btn btn-primary" onClick={() => openModal('create')}>+ {t.newHospital}</button>
            )}
            {tab === 6 && can('DoctorProfilesManage') && (
              <button type="button" className="btn btn-primary" onClick={() => setNewDoctor(true)}>+ {D[L].add}</button>
            )}
            {tab === 7 && can('ClinicsManage') && (
              <button type="button" className="btn btn-primary" onClick={() => setNewClinic(true)}>+ {clinicAddLabel(L)}</button>
            )}
            {tab === 8 && can('PharmaciesManage') && (
              <button type="button" className="btn btn-primary" onClick={() => setNewPharmacy(true)}>+ {pharmacyAddLabel(L)}</button>
            )}
          </div>

          {tab === 0 && (
            <>
              <div className="filters">
                <input className="input" value={q} onChange={e => setQ(e.target.value)} placeholder={t.search} aria-label={t.search} />
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                  {(['all', 'active', 'suspended', 'pending'] as const).map(f => (
                    <button key={f} type="button" className="sfilter" aria-pressed={sf === f} onClick={() => setSf(f)}>
                      {f === 'all' ? t.all : st(f)[0]}
                      <span style={{ fontWeight: 500, opacity: 0.8 }}>{f === 'all' ? base.length : base.filter(h => h.status === f).length}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="card table">
                <div className="trow thead cols-hosp" role="row">
                  <span>{t.cHospital}</span><span>{t.cLink}</span><span>{t.cStatus}</span><span>{t.cSync}</span><span>{t.cUsers}</span>
                </div>
                {hs === null && !loadErr && <div className="empty">{a.loading}</div>}
                {loadErr && <div className="empty">{a.loadFail} <button className="btn-link" onClick={load}>{a.retry}</button></div>}
                {rows.map(h => {
                  const sc = st(h.status), si = syncInfo(h);
                  return (
                    <div key={h.id} role="button" tabIndex={0} className="trow cols-hosp clickable" aria-selected={selId === h.id}
                      onClick={() => openDrawer(h)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); void openDrawer(h); } }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                        <span className="ellipsis" style={{ fontSize: 14, fontWeight: 600 }}>{nameIn(h.name, L)}</span>
                        <span dir="ltr" className="mono" style={{ fontSize: 12, color: 'var(--muted)', textAlign: 'start' }}>{h.id}</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                        <span dir="ltr" className="ellipsis" title={BOOK_BASE + h.slug} style={{ fontSize: 13, color: 'var(--brand-deep)' }}>/{h.slug}</span>
                        <button type="button" className="copy-btn" title={t.copy} onClick={e => {
                          e.stopPropagation();
                          navigator.clipboard?.writeText('https://' + BOOK_BASE + h.slug).catch(() => undefined);
                          setCopied(h.id);
                          setTimeout(() => setCopied(c => (c === h.id ? null : c)), 1500);
                        }}>{copied === h.id ? t.copied : t.copy}</button>
                      </div>
                      <span><span className="chip" style={{ background: sc[1], color: sc[2] }}>{sc[0]}</span></span>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}><span className="dot" style={{ background: si[1] }} />{si[0]}</span>
                      <span style={{ fontSize: 13, color: 'var(--muted)' }}>{t.usersN(h.users)}</span>
                    </div>
                  );
                })}
                {hs !== null && rows.length === 0 && <div className="empty">{t.empty}</div>}
              </div>
            </>
          )}

          {tab === 7 && <ClinicsTab L={L} canEdit={can('ClinicsManage')} flash={flash} creating={newClinic} onCreateDone={doneNewClinic} />}
          {tab === 8 && <PharmaciesTab L={L} canEdit={can('PharmaciesManage')} flash={flash} creating={newPharmacy} onCreateDone={doneNewPharmacy} />}
          {tab === 6 && <DoctorsTab L={L} canEdit={can('DoctorProfilesManage')} flash={flash} creating={newDoctor} onCreateDone={doneNewDoctor} />}
          {tab === 1 && <ReportsTab L={L} />}
          {tab === 2 && canAudit && <AuditTab L={L} hospitals={hs ?? []} />}
          {tab === 3 && <RolesTab L={L} />}
          {tab === 4 && can('ManageTeam') && <TeamTab L={L} me={me} flash={flash} />}
          {tab === 5 && <SystemTab L={L} settings={platform} canEdit={can('PlatformSettings')} onSaved={s => { setPlatform(s); flash(t.saved); }} />}
        </main>
      </div>

      {sh && edit && (
        <div className="scrim" onClick={closeDrawer}>
          <div className="drawer" role="dialog" aria-modal="true" aria-label={nameIn(sh.name, L)} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
              <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ fontSize: 19, fontWeight: 600, color: 'var(--ink)' }}>{nameIn(sh.name, L)}</div>
                <span className="chip" style={{ alignSelf: 'flex-start', background: st(sh.status)[1], color: st(sh.status)[2] }}>{st(sh.status)[0]}</span>
              </div>
              <button type="button" className="icon-btn" aria-label={a.close} onClick={closeDrawer}>×</button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ fontSize: 12, color: 'var(--muted)' }}>{t.internalId}</span>
              <div className="idbox">
                <span dir="ltr" className="mono" style={{ flex: 1, fontSize: 13 }}>{sh.id}</span>
                <span style={{ fontSize: 12, color: 'var(--muted)' }}>🔒 {t.locked}</span>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <span style={{ fontSize: 14, fontWeight: 600 }}>{t.displayName}</span>
              {LANGS.map(l => (
                <label key={l} className="field">
                  <span style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 400 }}>{LANG_TAG[l]}</span>
                  <input className="input" style={{ height: 40, fontSize: 14 }} dir={l === 'ar' ? 'rtl' : 'ltr'} value={edit.name[l]}
                    readOnly={!can('HospitalsCreateEdit')}
                    onChange={e => { const v = e.target.value; setEdit(s => (s ? { ...s, name: { ...s.name, [l]: v } } : s)); }} />
                </label>
              ))}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span style={{ fontSize: 14, fontWeight: 600 }}>{t.bookingLink}</span>
              <div dir="ltr" className={'slug-input' + (editSlugState === 'bad' || editSlugState === 'taken' ? ' bad' : '')}>
                <span style={{ height: 40 }}>{BOOK_BASE}</span>
                <input style={{ height: 40, fontSize: 14 }} value={edit.slug} readOnly={!can('HospitalsCreateEdit')} aria-label={t.bookingLink}
                  onChange={e => { const v = cleanSlugInput(e.target.value); setEdit(s => (s ? { ...s, slug: v } : s)); }} />
              </div>
              {(editSlugState === 'bad' || editSlugState === 'taken') && <span style={{ fontSize: 12, color: 'var(--danger)' }}>{editSlugState === 'bad' ? t.slugBad : t.slugTaken}</span>}
              <span className="note">{t.slugPolicy}</span>
              {detail && detail.oldSlugs.length > 0 && (
                <span dir="ltr" className="note" style={{ textAlign: 'start' }}>↪ {detail.oldSlugs.map(o => '/book/' + o.slug).join(', ')}</span>
              )}
            </div>

            <label className="field">
              <span style={{ fontSize: 14, fontWeight: 600 }}>{c.timezone}</span>
              <select className="input" dir="ltr" style={{ height: 40, fontSize: 14 }} value={edit.timezone} disabled={!can('HospitalsCreateEdit')}
                onChange={e => { const v = e.target.value; setEdit(s => (s ? { ...s, timezone: v } : s)); }}>
                {tzOptions(edit.timezone).map(z => <option key={z} value={z}>{tzLabel(z)}</option>)}
              </select>
              <span className="note" style={{ fontWeight: 400 }}>{c.timezoneNote}</span>
            </label>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span style={{ fontSize: 14, fontWeight: 600 }}>{c.bookingRules}</span>
              <div className="grid-2" style={{ gridTemplateColumns: '1fr 1fr' }}>
                <label className="field"><span style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 400 }}>{c.windowDays}</span>
                  <input className="input" type="number" dir="ltr" min={1} max={365} style={{ height: 40, fontSize: 14 }} value={rules.window} readOnly={!can('HospitalsCreateEdit')}
                    placeholder={platform ? String(platform.bookingWindowDays) : ''} aria-describedby="rules-note" onChange={e => { const v = e.target.value; setRules(r => ({ ...r, window: v })); }} />
                  {platform && <span className="note" style={{ fontWeight: 400 }}>{c.companyValue(platform.bookingWindowDays)}</span>}
                </label>
                <label className="field"><span style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 400 }}>{c.noticeMin}</span>
                  <input className="input" type="number" dir="ltr" min={0} max={1440} style={{ height: 40, fontSize: 14 }} value={rules.notice} readOnly={!can('HospitalsCreateEdit')}
                    placeholder={platform ? String(platform.minNoticeMin) : ''} aria-describedby="rules-note" onChange={e => { const v = e.target.value; setRules(r => ({ ...r, notice: v })); }} />
                  {platform && <span className="note" style={{ fontWeight: 400 }}>{c.companyValue(platform.minNoticeMin)}</span>}
                </label>
              </div>
              <span id="rules-note" className="note">{c.useCompany}</span>
              {can('HospitalsCreateEdit') && (
                <button type="button" className="btn btn-secondary" style={{ height: 40, alignSelf: 'flex-start' }} disabled={!rulesChanged || !rulesValid} onClick={() => void saveRules()}>{c.saveRules}</button>
              )}
            </div>

            {drawerErr && <div role="alert" className="alert alert-danger">{drawerErr}</div>}
            {can('HospitalsCreateEdit') && (
              <button type="button" className="btn btn-primary" style={{ height: 42, borderRadius: 8 }} disabled={cantSave} onClick={saveDrawer}>{t.save}</button>
            )}

            <div className="facts">
              {[[t.fBookings, String(sh.bookings30d)], [t.fUsers, String(sh.users)], [t.fCreated, fmtDate(sh.createdAt)], [t.fSync, syncInfo(sh)[0]]].map(([k, v]) => (
                <div key={k}><span style={{ fontSize: 12, color: 'var(--muted)' }}>{k}</span><span style={{ fontSize: 14, fontWeight: 600 }}>{v}</span></div>
              ))}
            </div>

            {(can('RecoverAdminAccess') || can('HospitalsSuspend')) && (
              <div style={{ borderTop: '1px solid var(--thead-border)', paddingTop: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <span style={{ fontSize: 14, fontWeight: 600 }}>{t.access}</span>
                {can('RecoverAdminAccess') && <button type="button" className="action-btn" onClick={() => openModal('recover')}>{t.recover}</button>}
                {can('HospitalsSuspend') && (
                  <button type="button" className="action-btn" onClick={() => openModal('suspend')}
                    style={sh.status === 'suspended' ? { color: '#13795b', borderColor: '#9fd8bf' } : { color: '#b42318', borderColor: '#f1b4ae' }}>
                    {sh.status === 'suspended' ? t.reactivate : t.suspend}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {modal && (
        <div className="modal-scrim">
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
            {modal === 'create' && (() => {
              const cant = !form.ar.trim() || !form.en.trim() || !/^\S+@\S+\.\S+$/.test(form.email) || createSlugState !== 'ok' || busy;
              const slugMsg = !form.slug ? '' : createSlugState === 'ok' ? t.slugOk : createSlugState === 'taken' ? t.slugTaken : createSlugState === 'bad' ? t.slugBad : '';
              return (
                <>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <h2 id="modal-title">{created ? t.created : t.createTitle}</h2>
                    {!created && <p className="body">{t.createBody}</p>}
                  </div>
                  {!created ? (
                    <>
                      {([['ar', t.nameAr, 'rtl', 'مستشفى …'], ['en', t.nameEn, 'ltr', '… Hospital'], ['tr', t.nameTr, 'ltr', '… Hastanesi'], ['email', t.adminEmail, 'ltr', 'admin@hospital.example']] as const).map(([k, tag, dir, ph]) => (
                        <label key={k} className="field">
                          <span>{tag}</span>
                          <input className="input" dir={dir} placeholder={ph} type={k === 'email' ? 'email' : 'text'} value={form[k]} onChange={e => setF(k, e.target.value)} />
                        </label>
                      ))}
                      <div className="field">
                        <span>{t.bookingLink}</span>
                        <div dir="ltr" className={'slug-input' + (form.slug && (createSlugState === 'bad' || createSlugState === 'taken') ? ' bad' : '')}>
                          <span>{BOOK_BASE}</span>
                          <input value={form.slug} aria-label={t.bookingLink} onChange={e => { const v = cleanSlugInput(e.target.value); setForm(f => ({ ...f, slug: v, slugTouched: true })); }} />
                        </div>
                        <span style={{ fontSize: 12, fontWeight: 400, color: createSlugState === 'ok' ? '#13795b' : '#b42318' }}>{slugMsg}</span>
                      </div>
                      <label className="field">
                        <span>{c.timezone}</span>
                        <select className="input" dir="ltr" value={form.timezone} onChange={e => { const v = e.target.value; setForm(f => ({ ...f, timezone: v })); }}>
                          {tzOptions(form.timezone).map(z => <option key={z} value={z}>{tzLabel(z)}</option>)}
                        </select>
                        <span className="note" style={{ fontWeight: 400 }}>{c.timezoneNote}</span>
                      </label>
                    </>
                  ) : (
                    <>
                      <div className="alert alert-ok" style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 14, padding: 14, borderRadius: 10 }}>
                        <strong>{created.name}</strong>
                        <span dir="ltr" className="mono" style={{ fontSize: 13 }}>{created.id}</span>
                        <span dir="ltr" style={{ fontSize: 13 }}>https://{BOOK_BASE}{created.slug}</span>
                      </div>
                      {created.emailSent
                        ? <div style={{ background: 'var(--page)', borderRadius: 10, padding: '12px 14px', fontSize: 13, lineHeight: 1.6 }}>{t.activationNote}</div>
                        : <div className="alert alert-warn">{a.emailNotSent}</div>}
                    </>
                  )}
                  {modalErr && <div role="alert" className="alert alert-danger">{modalErr}</div>}
                  <div className="modal-actions">
                    <button type="button" className="btn btn-secondary" onClick={closeModal}>{created ? t.close : t.cancel}</button>
                    {!created && <button type="button" className="btn btn-primary" disabled={cant} onClick={confirmModal}>{busy ? t.creating : t.create}</button>}
                  </div>
                </>
              );
            })()}

            {modal === 'suspend' && sh && (() => {
              const re = sh.status === 'suspended';
              const cant = reason.trim().length < 5 || busy;
              return (
                <>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <h2 id="modal-title">{re ? t.reactTitle(nameIn(sh.name, L)) : t.suspendTitle(nameIn(sh.name, L))}</h2>
                    <p className="body">{re ? t.reactBody : t.suspendBody}</p>
                  </div>
                  <textarea className="input" rows={3} value={reason} placeholder={t.reasonPh} aria-label={t.reasonPh} maxLength={500} onChange={e => setReason(e.target.value)} />
                  {modalErr && <div role="alert" className="alert alert-danger">{modalErr}</div>}
                  <div className="modal-actions">
                    <button type="button" className="btn btn-secondary" onClick={closeModal}>{t.cancel}</button>
                    <button type="button" className={'btn ' + (cant ? 'btn-primary' : re ? 'btn-success' : 'btn-danger')} disabled={cant} onClick={confirmModal}>{re ? t.confirmReact : t.confirmSuspend}</button>
                  </div>
                </>
              );
            })()}

            {modal === 'recover' && sh && (
              <>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <h2 id="modal-title">{t.recoverTitle}</h2>
                  <p className="body">{t.recoverBody}</p>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {t.checks.map((label, i) => (
                    <button key={i} type="button" role="checkbox" aria-checked={checks[i]} className="check" disabled={recoverDone !== null}
                      onClick={() => setChecks(c => c.map((x, j) => (j === i ? !x : x)))}>
                      <span className="mark" aria-hidden="true">{checks[i] ? '☑' : '☐'}</span>{label}
                    </button>
                  ))}
                </div>
                {recoverDone === true && <div className="alert alert-ok" style={{ lineHeight: 1.6 }}>{t.recoverDone}</div>}
                {recoverDone === false && <div className="alert alert-warn">{a.emailNotSent}</div>}
                {modalErr && <div role="alert" className="alert alert-danger">{modalErr}</div>}
                <div className="modal-actions">
                  <button type="button" className="btn btn-secondary" onClick={closeModal}>{recoverDone !== null ? t.close : t.cancel}</button>
                  {recoverDone === null && (
                    <button type="button" className="btn btn-primary" disabled={!checks.every(Boolean) || busy} onClick={confirmModal}>{t.issueLink}</button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}

function useLoad<R>(path: string) {
  const [data, setData] = useState<R | null>(null);
  const [err, setErr] = useState<ApiError | null>(null);
  const load = useCallback(() => {
    setErr(null);
    api<R>('GET', path).then(setData).catch(e => setErr(e instanceof ApiError ? e : new ApiError(0, 'NETWORK')));
  }, [path]);
  useEffect(load, [load]);
  return { data, err, load };
}

function ReportsTab({ L }: { L: Lang }) {
  const t = T[L], a = A[L];
  const { data, err, load } = useLoad<Reports>('/admin/reports');
  if (err) return <div className="card empty">{err.status === 403 ? a.noAccess : a.loadFail} <button className="btn-link" onClick={load}>{a.retry}</button></div>;
  if (!data) return <div className="card empty">{a.loading}</div>;
  const pct = (v: number | null) => (v == null ? a.noData : Math.round(v) + '%');
  return (
    <>
      <div className="kpis">
        {[[t.kTotal, data.totalBookings.toLocaleString('en')], [t.kAttend, pct(data.averageAttendance)], [t.kActive, String(data.activeHospitals)]].map(([label, v]) => (
          <div key={label} className="card kpi"><span style={{ fontSize: 13, color: 'var(--muted)' }}>{label}</span><b>{v}</b></div>
        ))}
      </div>
      <div className="card table">
        <div className="trow thead cols-rep"><span>{t.cHospital}</span><span>{t.rBookings}</span><span>{t.rAttend}</span><span>{t.rNoShow}</span></div>
        {data.hospitals.map(h => (
          <div key={h.id} className="trow cols-rep" style={{ fontSize: 14 }}>
            <span style={{ fontWeight: 500 }}>{nameIn(h.name, L)}</span>
            <span>{h.bookings.toLocaleString('en')}</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="bar"><span style={{ width: (h.attendance ?? 0) + '%' }} /></span>
              <span style={{ width: 40, fontSize: 13 }}>{pct(h.attendance)}</span>
            </span>
            <span className="muted">{pct(h.noShow)}</span>
          </div>
        ))}
        {data.hospitals.length === 0 && <div className="empty">{t.empty}</div>}
      </div>
      <div className="note">{t.reportNote} {a.reportsPending}</div>
    </>
  );
}

const TAG_KIND: Record<string, keyof (typeof T)['en']['tags']> = {
  hospital_create: 'create', hospital_edit: 'edit', hospital_suspend: 'suspend', hospital_reactivate: 'react',
  admin_recover: 'recover', login: 'login', form_publish: 'publish',
};
const TAG_COLOR: Record<string, [string, string]> = {
  create: ['#e7f6ee', '#13795b'], suspend: ['#fdecea', '#8a1c12'], react: ['#e7f6ee', '#13795b'], edit: ['#eef1fc', '#1a2d99'],
  recover: ['#fff4e5', '#7a4300'], publish: ['#eef1fc', '#1a2d99'], login: ['#f4f6fb', '#5b6380'],
};

function AuditTab({ L, hospitals }: { L: Lang; hospitals: Hospital[] }) {
  const t = T[L], a = A[L];
  const { data, err, load } = useLoad<{ entries: AuditEntry[] }>('/admin/audit');
  if (err) return <div className="card empty">{err.status === 403 ? a.noAccess : a.loadFail} <button className="btn-link" onClick={load}>{a.retry}</button></div>;
  if (!data) return <div className="card empty">{a.loading}</div>;
  const byId = new Map(hospitals.map(h => [h.id, h]));
  const when = (s: string) => {
    const d = new Date(s);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  };
  return (
    <>
      <div className="card">
        {data.entries.map((e, i) => {
          const kind = TAG_KIND[e.action];
          const label = kind ? t.tags[kind] : a.extraTags[e.action] ?? e.action;
          const [bg, fg] = TAG_COLOR[kind ?? 'login'];
          const h = e.hospitalId ? byId.get(e.hospitalId) : undefined;
          const m = e.meta as Record<string, string | null | undefined>;
          const parts = [h ? nameIn(h.name, L) : e.target, m.slug, m.oldSlug && m.newSlug ? `${m.oldSlug} → ${m.newSlug}` : null, m.reason].filter(Boolean);
          return (
            <div key={i} style={{ display: 'flex', gap: 14, padding: '12px 16px', borderBottom: '1px solid var(--divider)', flexWrap: 'wrap', alignItems: 'baseline' }}>
              <span dir="ltr" className="mono" style={{ fontSize: 12, color: 'var(--muted)', width: 128, flexShrink: 0 }}>{when(e.at)}</span>
              <span className="chip" style={{ background: bg, color: fg, padding: '2px 8px' }}>{label}</span>
              <span style={{ flex: '1 1 260px', fontSize: 14, minWidth: 0 }}>{parts.join(' · ')}</span>
              <span dir="ltr" style={{ fontSize: 12, color: 'var(--muted)' }}>{e.actor ?? '—'}</span>
            </div>
          );
        })}
        {data.entries.length === 0 && <div className="empty">{t.empty}</div>}
      </div>
      <div className="note">{t.auditNote}</div>
    </>
  );
}

const MARK: Record<Mark, { mark: string; color: string }> = { Y: { mark: '✓', color: '#13795b' }, N: { mark: '—', color: '#c9cfe3' }, O: { mark: '◐', color: '#e8a317' } };

function RolesTab({ L }: { L: Lang }) {
  const t = T[L];
  const groups = [
    { title: t.perms.company, roles: ROLE_LABELS[L][0], perms: COMPANY_PERMS[L] },
    { title: t.perms.hospital, roles: ROLE_LABELS[L][1], perms: HOSPITAL_PERMS[L] },
  ];
  return (
    <>
      {groups.map(g => (
        <div key={g.title} className="card table">
          <div style={{ padding: '14px 16px', fontSize: 15, fontWeight: 600, color: 'var(--ink)', borderBottom: '1px solid var(--thead-border)' }}>{g.title}</div>
          <div className="trow thead cols-role" style={{ borderBottom: 'none', gridTemplateColumns: `minmax(170px, 2fr) repeat(${g.roles.length}, minmax(80px, 1fr))`, minWidth: 260 + g.roles.length * 90 }}>
            <span>{t.permission}</span>
            {g.roles.map(r => <span key={r} style={{ textAlign: 'center' }}>{r}</span>)}
          </div>
          {g.perms.map(([label, cells]) => (
            <div key={label} className="trow cols-role" style={{ gridTemplateColumns: `minmax(170px, 2fr) repeat(${g.roles.length}, minmax(80px, 1fr))`, minWidth: 260 + g.roles.length * 90, fontSize: 14, borderTop: '1px solid var(--divider)', borderBottom: 'none', padding: '10px 16px' }}>
              <span>{label}</span>
              {cells.map((c, i) => <span key={i} style={{ textAlign: 'center', fontWeight: 700, color: MARK[c].color }}>{MARK[c].mark}</span>)}
            </div>
          ))}
        </div>
      ))}
      <div className="note">{t.rolesNote}</div>
    </>
  );
}

function TeamTab({ L, me, flash }: { L: Lang; me: Me; flash: (s: string) => void }) {
  const a = A[L];
  const [users, setUsers] = useState<ManagedUser[] | null>(null);
  const load = useCallback(() => {
    api<{ users: ManagedUser[] }>('GET', '/admin/team').then(r => setUsers(r.users)).catch(() => setUsers([]));
  }, []);
  useEffect(load, [load]);
  const roleNames = a.roleNames;
  return (
    <UsersPanel
      lang={L}
      users={users}
      roles={['support', 'viewer', 'owner'].map(id => ({ id, label: roleNames[id] }))}
      roleNames={roleNames}
      selfId={me.id}
      flash={flash}
      lockedNote={C[L].teamLockedNote}
      onInvite={async (email, role) => { const r = await api<{ emailSent: boolean }>('POST', '/admin/team', { email, role }); load(); return r; }}
      onChange={async (id, change) => { try { await api('PATCH', '/admin/team/' + encodeURIComponent(id), change); } finally { load(); } }}
      onSendLink={id => api<{ emailSent: boolean }>('POST', '/admin/team/' + encodeURIComponent(id) + '/send-link', {})}
    />
  );
}

function SystemTab({ L, settings, canEdit, onSaved }: { L: Lang; settings: PlatformSettings | null; canEdit: boolean; onSaved: (s: PlatformSettings) => void }) {
  const a = A[L], c = C[L];
  const [f, setF] = useState<{ tz: string; window: string; notice: string; cancel: boolean; limit: string } | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (settings) setF({ tz: settings.defaultTimezone, window: String(settings.bookingWindowDays), notice: String(settings.minNoticeMin), cancel: settings.patientCanCancel, limit: String(settings.perPhoneDailyLimit) });
  }, [settings]);
  if (!settings || !f) return <div className="card empty">{a.loading}</div>;
  const int = (v: string, min: number, max: number) => Number.isInteger(Number(v)) && v.trim() !== '' && Number(v) >= min && Number(v) <= max;
  const valid = int(f.window, 1, 365) && int(f.notice, 0, 1440) && int(f.limit, 0, 50);
  const changed = f.tz !== settings.defaultTimezone || Number(f.window) !== settings.bookingWindowDays || Number(f.notice) !== settings.minNoticeMin
    || f.cancel !== settings.patientCanCancel || Number(f.limit) !== settings.perPhoneDailyLimit;

  async function save() {
    if (!f) return;
    setBusy(true); setErr('');
    try {
      onSaved(await api<PlatformSettings>('PATCH', '/admin/settings', {
        defaultTimezone: f.tz, bookingWindowDays: Number(f.window), minNoticeMin: Number(f.notice), patientCanCancel: f.cancel, perPhoneDailyLimit: Number(f.limit),
      }));
    } catch (e) { setErr(e instanceof ApiError && e.status === 422 ? c.invalid : a.errGeneric); } finally { setBusy(false); }
  }

  return (
    <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 16 }}>
      {!canEdit && <div className="alert alert-warn">{c.readOnlyOwner}</div>}
      <label className="field" style={{ maxWidth: 420 }}><span>{c.defaultTz}</span>
        <select className="input" dir="ltr" value={f.tz} disabled={!canEdit} onChange={e => { const v = e.target.value; setF(x => x && { ...x, tz: v }); }}>
          {tzOptions(f.tz).map(z => <option key={z} value={z}>{tzLabel(z)}</option>)}
        </select>
        <span className="note" style={{ fontWeight: 400 }}>{c.timezoneNote}</span>
      </label>
      <div className="grid-2">
        <label className="field"><span>{c.windowDays}</span>
          <input className="input" type="number" dir="ltr" min={1} max={365} value={f.window} readOnly={!canEdit} onChange={e => { const v = e.target.value; setF(x => x && { ...x, window: v }); }} />
          <span className="note" style={{ fontWeight: 400 }}>{c.windowNote}</span>
        </label>
        <label className="field"><span>{c.noticeMin}</span>
          <input className="input" type="number" dir="ltr" min={0} max={1440} value={f.notice} readOnly={!canEdit} onChange={e => { const v = e.target.value; setF(x => x && { ...x, notice: v }); }} />
          <span className="note" style={{ fontWeight: 400 }}>{c.noticeNote}</span>
        </label>
        <label className="field"><span>{c.perPhone}</span>
          <input className="input" type="number" dir="ltr" min={0} max={50} value={f.limit} readOnly={!canEdit} onChange={e => { const v = e.target.value; setF(x => x && { ...x, limit: v }); }} />
          <span className="note" style={{ fontWeight: 400 }}>{c.perPhoneNote}</span>
        </label>
      </div>
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
        <button type="button" role="switch" aria-checked={f.cancel} aria-labelledby="cancel-label" className="switch" disabled={!canEdit} onClick={() => setF(x => x && { ...x, cancel: !x.cancel })} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span id="cancel-label" style={{ fontSize: 14, fontWeight: 500 }}>{c.patientCancel}</span>
          <span className="note">{c.patientCancelNote}</span>
        </div>
      </div>
      <div className="note">{c.phase6Note}</div>
      {err && <div role="alert" className="alert alert-danger">{err}</div>}
      {canEdit && <button type="button" className="btn btn-primary" style={{ alignSelf: 'flex-start' }} disabled={!valid || !changed || busy} onClick={() => void save()}>{c.saveSystem}</button>}
    </div>
  );
}
