// clinic.medlink.website: sign-in (shared, with mandatory 2FA), then the clinic panel.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, ApiError, setCsrf, type Me } from '@medlink/shared/api';
import { loadLang, saveLang, type Lang } from '@medlink/shared/text';
import { SignIn } from '@medlink/shared/SignIn';
import { LinkPage } from '@medlink/shared/LinkPage';
import { C, type ClinicMe } from './api';
import { CT, type CText } from './text';
import type { L } from './format';
import { Icon, type IconName } from './icons';
import { BrandLoader, Toast, useAfter, useToast } from './ui';
import { CommandPalette } from './CommandPalette';
import { Overview } from './Overview';
import { Patients } from './Patients';
import { PatientRecordPage } from './PatientRecord';
import { PatientForm } from './PatientForm';
import { Team } from './Team';
import { Activity } from './Activity';
import { Settings } from './Settings';
import { usePrint, type PaperData, type ReceiptData } from './Paper';

export type Route =
  | { page: 'overview' } | { page: 'patients'; q?: string } | { page: 'patient'; id: string }
  | { page: 'team' } | { page: 'activity' } | { page: 'settings' };

export function parseRoute(path: string): Route {
  const p = path.replace(/\/+$/, '');
  const m = /^\/patients\/([0-9a-f-]{36})$/.exec(p);
  if (m) return { page: 'patient', id: m[1] };
  if (p === '/patients') return { page: 'patients' };
  if (p === '/team') return { page: 'team' };
  if (p === '/activity') return { page: 'activity' };
  if (p === '/settings') return { page: 'settings' };
  return { page: 'overview' };
}
const pathOf = (r: Route) => (r.page === 'overview' ? '/' : r.page === 'patient' ? `/patients/${r.id}` : `/${r.page}`);

export type Panel = {
  t: CText; l: L; me: ClinicMe; setMe: (m: ClinicMe) => void;
  go: (r: Route) => void; toast: (s: string) => void; print: (d: PaperData) => void; printReceipt: (d: ReceiptData) => void;
  /** Runs a major action under the clinic logo screen (shown for at least a moment so it is seen, not flashed). */
  busy: <R>(label: string, fn: () => Promise<R>) => Promise<R>;
  /** Opens the patient search (the same as Ctrl K). */
  search: () => void;
  can: { clinical: boolean; chart: boolean; write: boolean; team: boolean; settings: boolean };
  newPatient: (name?: string) => void;
};
const PanelContext = createContext<Panel | null>(null);
export const usePanel = () => useContext(PanelContext)!;

export function App() {
  const [lang, setLang] = useState<Lang>(loadLang);
  const [user, setUser] = useState<Me | null | undefined>(undefined);
  const isLink = window.location.pathname.replace(/\/+$/, '') === '/link';
  const booted = useAfter(900);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    saveLang(lang);
  }, [lang]);

  const refresh = useCallback(async () => {
    try {
      const r = await api<{ user: Me; csrf: string | null }>('GET', '/auth/me');
      setCsrf(r.csrf);
      setUser(r.user);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setCsrf(null);
      setUser(null);
    }
  }, []);
  useEffect(() => { if (!isLink) void refresh(); }, [isLink, refresh]);

  if (isLink) return <LinkPage audience="clinic" lang={lang} onLang={setLang} />;
  if (user === undefined) return <BrandLoader />;
  if (user === null || user.scope !== 'clinic')
    return <SignIn audience="clinic" lang={lang} onLang={setLang} onSignedIn={(u, csrf) => { setCsrf(csrf); setUser(u); }} />;
  return <ClinicPanel user={user} lang={lang} setLang={setLang} booted={booted} onSignedOut={() => setUser(null)} />;
}

function ClinicPanel({ user, lang, setLang, booted, onSignedOut }: { user: Me; lang: Lang; setLang: (l: Lang) => void; booted: boolean; onSignedOut: () => void }) {
  const l: L = lang === 'ar' ? 'ar' : 'en';
  const t = CT[l];
  const [me, setMe] = useState<ClinicMe | null>(null);
  const [failed, setFailed] = useState(false);
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.pathname));
  const [menu, setMenu] = useState(false);
  const [palette, setPalette] = useState(false);
  const [creating, setCreating] = useState<{ name?: string } | null>(null);
  const [toastMsg, toast] = useToast();
  const [print, printReceipt, printNode] = usePrint(t, l);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const busy = useCallback(async <R,>(label: string, fn: () => Promise<R>): Promise<R> => {
    setBusyLabel(label);
    const start = Date.now();
    try { return await fn(); } finally {
      const rest = 700 - (Date.now() - start);
      if (rest > 0) await new Promise(r => window.setTimeout(r, rest));
      setBusyLabel(null);
    }
  }, []);

  const load = useCallback(async () => {
    setFailed(false);
    try { setMe(await C.me()); } catch (e) {
      if (e instanceof ApiError && e.status === 401) { onSignedOut(); return; }
      setFailed(true);
    }
  }, [onSignedOut]);
  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const onPop = () => setRoute(parseRoute(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(true); }
      else if (e.key === '/' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement)) { e.preventDefault(); setPalette(true); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  const go = useCallback((r: Route) => {
    const p = pathOf(r);
    if (p !== window.location.pathname) history.pushState(null, '', p);
    setRoute(r);
    setMenu(false);
    window.scrollTo({ top: 0 });
  }, []);

  const perms = user.permissions;
  const can = useMemo(() => ({
    clinical: perms.includes('ClinicClinicalRead'), chart: perms.includes('ClinicClinicalWrite'), write: perms.includes('ClinicPatientsWrite'),
    team: perms.includes('ClinicTeamManage'), settings: perms.includes('ClinicSettings'),
  }), [perms]);

  async function signOut() {
    await api('POST', '/auth/logout', {}).catch(() => undefined);
    setCsrf(null);
    history.replaceState(null, '', '/');
    onSignedOut();
  }

  if (failed) return <StateScreen t={t} icon="server" title={t.unreachableTitle} body={t.unreachableBody} action={<button className="cl-btn cl-btn-primary" onClick={load}>{t.retry}</button>} />;
  if (!me || !booted) return <div className="cl"><BrandLoader label={t.ux.busyOpen} /></div>;
  if (!me.clinic.ready) {
    const unreachable = me.clinic.reason === 'CLINIC_DB_UNREACHABLE';
    return <StateScreen t={t} icon="server" title={unreachable ? t.unreachableTitle : t.notReadyTitle} body={unreachable ? t.unreachableBody : t.notReadyBody}
      action={<div style={{ display: 'flex', gap: 10 }}><button className="cl-btn cl-btn-primary" onClick={load}>{t.retry}</button><button className="cl-btn cl-btn-ghost" onClick={signOut}>{t.signOut}</button></div>} />;
  }

  const panel: Panel = { t, l, me, setMe, go, toast, print, printReceipt, busy, search: () => setPalette(true), can, newPatient: (name) => setCreating({ name }) };
  const nav: { key: Route['page']; icon: IconName; label: string; show: boolean }[] = [
    { key: 'overview', icon: 'home', label: t.nav.overview, show: true },
    { key: 'patients', icon: 'users', label: t.nav.patients, show: true },
    { key: 'team', icon: 'team', label: t.nav.team, show: can.team },
    { key: 'activity', icon: 'activity', label: t.nav.activity, show: can.team },
    { key: 'settings', icon: 'settings', label: t.nav.settings, show: true },
  ];
  const current = route.page === 'patient' ? 'patients' : route.page;
  const role = me.me.roles.map(r => t.roles[r] ?? r).join(' · ');

  return (
    <PanelContext.Provider value={panel}>
      <div className="cl">
        <div className="cl-app" data-menu={menu ? 'open' : 'closed'}>
          {menu && <div className="cl-scrim" style={{ zIndex: 54 }} onClick={() => setMenu(false)} />}
          <aside className="cl-side">
            <div className="cl-brand">
              <img src="/assets/medlink-logo-white.svg" alt="MEDLINK" />
              <div className="cl-brand-clinic">{me.clinic.name}</div>
              <span className="cl-brand-tag">{t.product}</span>
            </div>
            <nav className="cl-nav" aria-label={t.product}>
              {nav.filter(n => n.show).map(n => (
                <button key={n.key} aria-current={current === n.key ? 'page' : undefined} onClick={() => go({ page: n.key } as Route)}>
                  <Icon name={n.icon} size={19} />{n.label}
                </button>
              ))}
            </nav>
            <div className="cl-side-foot">
              <div className="cl-safe"><Icon name="shield" size={16} /><span>{t.serverSafe}</span></div>
              <div className="cl-me">
                <span className="cl-avatar" data-tone="3" style={{ width: 34, height: 34, fontSize: 12 }}>{me.me.displayName.replace(/^د\.?\s*/, '').slice(0, 1)}</span>
                <div style={{ minWidth: 0 }}>
                  <div className="cl-me-name">{me.me.displayName}</div>
                  <div className="cl-me-role">{role}</div>
                </div>
                <button onClick={signOut} title={t.signOut} aria-label={t.signOut}><Icon name="logout" size={17} /></button>
              </div>
              <img className="cl-khatib" src="/assets/khatib-logo-white.svg" alt="KHATIB TECHNICAL SOLUTIONS" />
            </div>
          </aside>
          <div className="cl-main">
            <header className="cl-top">
              <button className="cl-icon-btn cl-menu-btn" onClick={() => setMenu(true)} aria-label="Menu"><Icon name="menu" /></button>
              <button className="cl-search-trigger" onClick={() => setPalette(true)}>
                <Icon name="search" /><span>{t.searchPh}</span><kbd className="cl-kbd">Ctrl K</kbd>
              </button>
              <div className="cl-top-actions">
                <div className="cl-lang cl-hide-sm" role="group">
                  <button aria-pressed={l === 'ar'} onClick={() => setLang('ar')}>عربي</button>
                  <button aria-pressed={l === 'en'} onClick={() => setLang('en')}>EN</button>
                </div>
                {can.write && <button className="cl-btn cl-btn-primary" onClick={() => setCreating({})}><Icon name="plus" /><span>{t.newPatient}</span></button>}
              </div>
            </header>
            <main className="cl-content">
              {route.page === 'overview' && <Overview />}
              {route.page === 'patients' && <Patients />}
              {route.page === 'patient' && <PatientRecordPage key={route.id} id={route.id} />}
              {route.page === 'team' && can.team && <Team />}
              {route.page === 'activity' && can.team && <Activity />}
              {route.page === 'settings' && <Settings />}
            </main>
          </div>
        </div>
        {palette && <CommandPalette onClose={() => setPalette(false)} />}
        {creating && <PatientForm initialName={creating.name} onClose={() => setCreating(null)} onSaved={p => { setCreating(null); go({ page: 'patient', id: p.id }); }} />}
        <Toast msg={toastMsg} />
        {busyLabel && <BrandLoader label={busyLabel} overlay />}
        {printNode}
      </div>
    </PanelContext.Provider>
  );
}

function StateScreen({ t, icon, title, body, action }: { t: CText; icon: IconName; title: string; body: string; action: React.ReactNode }) {
  return (
    <div className="cl">
      <div className="cl-state">
        <div className="cl-state-card">
          <img src="/assets/medlink-logo.svg" alt="MEDLINK" style={{ width: 140, height: 'auto', marginBottom: 8 }} />
          <div className="cl-pulse"><Icon name={icon} size={26} /></div>
          <h1>{title}</h1>
          <p>{body}</p>
          {action}
          <p style={{ fontSize: 12.5, color: 'var(--cl-faint)' }}>{t.serverSafe}</p>
        </div>
      </div>
    </div>
  );
}
