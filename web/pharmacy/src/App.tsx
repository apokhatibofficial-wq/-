// pharmacy.medlink.website: sign-in (shared, with mandatory 2FA), then the pharmacy's incoming prescriptions.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError, setCsrf, type Me } from '@medlink/shared/api';
import { loadLang, saveLang, type Lang } from '@medlink/shared/text';
import { SignIn } from '@medlink/shared/SignIn';
import { LinkPage } from '@medlink/shared/LinkPage';
import { Icon, type IconName } from '../../clinic/src/icons';
import { Empty, Sheet, Skeleton, Toast, useToast } from '../../clinic/src/ui';
import { ageText, dateShort, relativeDay, time, todayLocal, type L } from '../../clinic/src/format';
import { QrCamera, type CameraError } from '../../hospital/src/scan/camera';
import { Ph, type Entry, type PharmacyMe } from './api';
import { PT, type PText } from './text';

type View = 'waiting' | 'done';
// New prescriptions are checked once a minute while the page is on screen, and at once when it comes back on screen.
const PollMs = 60_000;

export function App() {
  const [lang, setLang] = useState<Lang>(loadLang);
  const [user, setUser] = useState<Me | null | undefined>(undefined);
  const isLink = window.location.pathname.replace(/\/+$/, '') === '/link';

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

  if (isLink) return <LinkPage audience="pharmacy" lang={lang} onLang={setLang} />;
  if (user === undefined) return null;
  if (user === null || user.scope !== 'pharmacy')
    return <SignIn audience="pharmacy" lang={lang} onLang={setLang} onSignedIn={(u, csrf) => { setCsrf(csrf); setUser(u); }} />;
  return <PharmacyPanel lang={lang} setLang={setLang} onSignedOut={() => setUser(null)} />;
}

/** A handheld scanner types the prescription's address and Enter; so does pasting it. */
const looksScanned = (s: string) => /\/rx\/|^[0-9A-Z]{26}-[0-9a-f]{32}-[0-9a-f]{16}$/.test(s.trim());

function PharmacyPanel({ lang, setLang, onSignedOut }: { lang: Lang; setLang: (l: Lang) => void; onSignedOut: () => void }) {
  const l: L = lang === 'ar' ? 'ar' : 'en';
  const t = PT[l];
  const [me, setMe] = useState<PharmacyMe | null>(null);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState<View>('waiting');
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<{ entry: Entry; qrToken: string | null } | null>(null);
  const [camera, setCamera] = useState(false);
  const [scanErr, setScanErr] = useState<string | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [menu, setMenu] = useState(false);
  const [toastMsg, toast] = useToast();
  const seen = useRef<Set<string> | null>(null);
  // The poll must not restart on every render: the toast and the words are read through a ref.
  const notify = useRef<(n: number) => void>(() => undefined);
  notify.current = n => toast(t.newOnes(n));

  const signedOut = useCallback((e: unknown) => {
    if (e instanceof ApiError && e.status === 401) { onSignedOut(); return true; }
    return false;
  }, [onSignedOut]);

  const loadMe = useCallback(async () => {
    setFailed(false);
    try { setMe(await Ph.me()); } catch (e) { if (!signedOut(e)) setFailed(true); }
  }, [signedOut]);
  useEffect(() => { void loadMe(); }, [loadMe]);

  const loadInbox = useCallback(async (v: View, quiet: boolean) => {
    try {
      const r = await Ph.inbox(v);
      setEntries(r.entries);
      if (v === 'waiting') {
        const ids = new Set(r.entries.map(e => e.id));
        if (seen.current) {
          const added = [...ids].filter(id => !seen.current!.has(id));
          if (added.length) {
            setFresh(f => new Set([...f, ...added]));
            notify.current(added.length);
          }
        }
        seen.current = ids;
      }
    } catch (e) {
      if (signedOut(e)) return;
      if (!quiet) setEntries([]);
    }
  }, [signedOut]);

  useEffect(() => {
    if (!me) return;
    setEntries(null);
    void loadInbox(view, false);
    const id = window.setInterval(() => { if (document.visibilityState === 'visible') void loadInbox(view, true); }, PollMs);
    const back = () => { if (document.visibilityState === 'visible') void loadInbox(view, true); };
    document.addEventListener('visibilitychange', back);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', back); };
  }, [me, view, loadInbox]);

  async function scan(code: string) {
    setScanErr(null);
    try {
      const r = await Ph.scan(code);
      setQ('');
      setOpen({ entry: r.entry, qrToken: r.qrToken });
    } catch (e) {
      if (signedOut(e)) return;
      setScanErr(e instanceof ApiError && e.code === 'NOT_FOUND' ? t.scanNotHere : errText(t, e));
    }
  }

  async function signOut() {
    await api('POST', '/auth/logout', {}).catch(() => undefined);
    setCsrf(null);
    history.replaceState(null, '', '/');
    onSignedOut();
  }

  const shown = useMemo(() => {
    if (!entries) return null;
    const s = q.trim().toLocaleLowerCase();
    if (!s || looksScanned(q)) return entries;
    return entries.filter(e => e.rx?.patient.fullName.toLocaleLowerCase().includes(s));
  }, [entries, q]);

  if (failed) return <StateScreen t={t} title={t.unreachableTitle} body={t.unreachableBody} action={<button className="cl-btn cl-btn-primary" onClick={loadMe}>{t.retry}</button>} />;
  if (!me) return <div className="cl"><div className="cl-state"><div className="cl-pulse"><Icon name="pill" size={26} /></div></div></div>;

  const nav: { key: View; icon: IconName; label: string }[] = [
    { key: 'waiting', icon: 'rx', label: t.nav.waiting },
    { key: 'done', icon: 'check', label: t.nav.done },
  ];

  return (
    <div className="cl">
      <div className="cl-app" data-menu={menu ? 'open' : 'closed'}>
        {menu && <div className="cl-scrim" style={{ zIndex: 54 }} onClick={() => setMenu(false)} />}
        <aside className="cl-side">
          <div className="cl-brand">
            <img src="/assets/medlink-logo-white.svg" alt="MEDLINK" />
            <div className="cl-brand-clinic">{me.pharmacy.name}</div>
            <span className="cl-brand-tag"><Icon name="pill" size={13} />{t.product}</span>
          </div>
          <nav className="cl-nav" aria-label={t.product}>
            {nav.map(n => (
              <button key={n.key} aria-current={view === n.key ? 'page' : undefined} onClick={() => { setView(n.key); setMenu(false); setQ(''); }}>
                <Icon name={n.icon} size={19} />{n.label}
                {n.key === 'waiting' && fresh.size > 0 && <span className="ph-dot" aria-label={t.newOnes(fresh.size)}>{fresh.size}</span>}
              </button>
            ))}
          </nav>
          <div className="cl-side-foot">
            <div className="cl-safe"><Icon name="shield" size={16} /><span>{t.safe}</span></div>
            <div className="cl-me">
              <span className="cl-avatar" data-tone="2" style={{ width: 34, height: 34, fontSize: 12 }}>{me.me.displayName.slice(0, 1)}</span>
              <div style={{ minWidth: 0 }}>
                <div className="cl-me-name">{me.me.displayName}</div>
                <div className="cl-me-role">{t.role}</div>
              </div>
              <button onClick={signOut} title={t.signOut} aria-label={t.signOut}><Icon name="logout" size={17} /></button>
            </div>
            <img className="cl-khatib" src="/assets/khatib-logo-white.svg" alt="KHATIB TECHNICAL SOLUTIONS" />
          </div>
        </aside>
        <div className="cl-main">
          <header className="cl-top">
            <button className="cl-icon-btn cl-menu-btn" onClick={() => setMenu(true)} aria-label="Menu"><Icon name="menu" /></button>
            <form className="ph-search" onSubmit={e => { e.preventDefault(); if (looksScanned(q)) void scan(q); }}>
              <Icon name="search" />
              <input value={q} onChange={e => { setQ(e.target.value); setScanErr(null); }} placeholder={t.searchPh} aria-label={t.searchPh} autoFocus />
            </form>
            <div className="cl-top-actions">
              <div className="cl-lang cl-hide-sm" role="group">
                <button aria-pressed={l === 'ar'} onClick={() => setLang('ar')}>عربي</button>
                <button aria-pressed={l === 'en'} onClick={() => setLang('en')}>EN</button>
              </div>
              <button className="cl-btn cl-btn-primary" onClick={() => { setScanErr(null); setCamera(true); }}><Icon name="scan" /><span className="cl-hide-sm">{t.scan}</span></button>
            </div>
          </header>
          <main className="cl-content">
            <div className="cl-head">
              <div>
                <div className="cl-eyebrow"><span className="ph-live" />{t.live} · {me.pharmacy.name}{me.pharmacy.city ? ` · ${me.pharmacy.city}` : ''}</div>
                <h1 className="cl-h1">{view === 'waiting' ? t.waitingTitle : t.doneTitle}</h1>
                <p className="cl-sub">{view === 'waiting' ? t.waitingSub(me.waitDays) : t.doneSub(me.waitDays)}</p>
              </div>
              {shown && <span className="cl-count" style={{ fontSize: 13 }}>{shown.length}</span>}
            </div>
            {scanErr && <div className="ph-alert" role="alert"><Icon name="alert" />{scanErr}</div>}
            <section className="cl-card">
              {shown === null ? <Skeleton rows={5} /> : shown.length === 0 ? (
                <Empty icon={view === 'waiting' ? 'rx' : 'check'}>{q.trim() && !looksScanned(q) ? t.noMatch : view === 'waiting' ? t.emptyWaiting : t.emptyDone}</Empty>
              ) : (
                <ul className="cl-list">
                  {shown.map(e => (
                    <EntryRow key={e.id} e={e} t={t} l={l} fresh={fresh.has(e.id)}
                      onOpen={() => { setOpen({ entry: e, qrToken: null }); setFresh(f => { const n = new Set(f); n.delete(e.id); return n; }); }} />
                  ))}
                </ul>
              )}
            </section>
          </main>
        </div>
      </div>
      {camera && <CameraSheet t={t} onClose={() => setCamera(false)} onCode={c => { setCamera(false); void scan(c); }} />}
      {open && (
        <DispenseSheet key={open.entry.id} t={t} l={l} entry={open.entry} qrToken={open.qrToken} onClose={() => setOpen(null)}
          onDone={e => {
            setOpen(null);
            toast(t.doneToast);
            setEntries(list => list?.filter(x => x.id !== e.id) ?? list);
          }}
          onGone={() => void loadInbox(view, true)} />
      )}
      <Toast msg={toastMsg} />
    </div>
  );
}

function patientLine(e: Entry, t: PText, l: L): string {
  const p = e.rx?.patient;
  if (!p) return '';
  const parts: string[] = [];
  const a = ageText(p.birthDate, todayLocal(), l, p.birthDateEstimated);
  if (a) parts.push(a);
  if (p.sex) parts.push(p.sex === 'male' ? t.male : t.female);
  return parts.join(' · ');
}

function EntryRow({ e, t, l, fresh, onOpen }: { e: Entry; t: PText; l: L; fresh: boolean; onOpen: () => void }) {
  const rx = e.rx;
  return (
    <li>
      <button className="cl-row ph-row" onClick={onOpen} data-fresh={fresh ? 'true' : undefined}>
        <span className="ph-rx-mark" aria-hidden="true">℞</span>
        <span className="cl-row-main">
          <span className="cl-row-title">{rx ? rx.patient.fullName : '—'}</span>
          <span className="cl-row-meta">
            {rx && patientLine(e, t, l) && <span>{patientLine(e, t, l)}</span>}
            {rx?.doctorName && <span>· {rx.doctorName}</span>}
            <span>· {e.clinic.name}</span>
          </span>
        </span>
        <span className="ph-row-tags">
          {e.unavailable && <span className="cl-badge cl-badge-amber"><Icon name="server" size={13} />{t.errors.CLINIC_DB_UNREACHABLE.split('.')[0]}</span>}
          {rx?.voided && <span className="cl-badge cl-badge-red">{t.voided.split(':')[0]}</span>}
          {rx && !rx.voided && <span className="cl-badge cl-badge-blue"><Icon name="pill" size={13} />{t.medicines(rx.items.length)}</span>}
          {e.status === 'dispensed' && <span className="cl-badge cl-badge-green"><Icon name="check" size={13} />{t.dispensed}</span>}
          {e.status === 'partial' && <span className="cl-badge cl-badge-amber">{t.partial}</span>}
          {fresh && <span className="cl-badge cl-badge-green">●</span>}
        </span>
        <span className="cl-row-side">
          {relativeDay(e.dispensedAt ?? e.sentAt, l)}<br />{time(e.dispensedAt ?? e.sentAt, l)}
        </span>
        <Icon name="chevron" className="chev cl-flip" />
      </button>
    </li>
  );
}

function errText(t: PText, e: unknown): string {
  if (!(e instanceof ApiError)) return t.errors.generic;
  return t.errors[e.code] ?? t.errors.generic;
}

function DispenseSheet({ t, l, entry, qrToken, onClose, onDone, onGone }: {
  t: PText; l: L; entry: Entry; qrToken: string | null; onClose: () => void; onDone: (e: Entry) => void; onGone: () => void;
}) {
  const rx = entry.rx;
  const waiting = entry.status === 'sent';
  const [picked, setPicked] = useState<Set<number>>(() => new Set(rx?.items.map(i => i.position) ?? []));
  const [code, setCode] = useState('');
  const [locked, setLocked] = useState(entry.codeLocked);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const canAct = waiting && !!rx && !rx.voided && !entry.unavailable;
  const verified = qrToken !== null;
  const ready = canAct && picked.size > 0 && (verified || (!locked && /^[0-9]{4}$/.test(code)));
  const all = !!rx && picked.size === rx.items.length;

  async function submit() {
    if (!ready || !rx) return;
    setBusy(true);
    setError(null);
    try {
      const r = await Ph.dispense(entry.id, { items: [...picked].sort((a, b) => a - b), ...(verified ? { qrToken: qrToken! } : { pickupCode: code }) });
      onDone(r.entry);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'WRONG_CODE') {
        setError(t.wrongCode((e.detail as { attemptsLeft?: number } | undefined)?.attemptsLeft ?? 0));
        setCode('');
      } else if (e instanceof ApiError && e.code === 'CODE_LOCKED') {
        setLocked(true);
        setCode('');
        setError(t.codeLocked);
      } else {
        setError(errText(t, e));
        if (e instanceof ApiError && ['ALREADY_DISPENSED', 'RX_CANCELLED', 'RX_VOIDED', 'RX_EXPIRED'].includes(e.code)) onGone();
      }
    } finally { setBusy(false); }
  }

  const sub = [entry.clinic.name, rx?.doctorName].filter(Boolean).join(' · ');
  return (
    <Sheet title={rx ? rx.patient.fullName : t.dispenseTitle} sub={sub} onClose={onClose}
      foot={canAct ? (
        <>
          <span className="grow" />
          <button className="cl-btn cl-btn-ghost" onClick={onClose}>{t.cancel}</button>
          <button className="cl-btn cl-btn-primary cl-btn-lg" disabled={!ready || busy} onClick={submit}>
            <Icon name="check" />{all ? t.dispenseAll : t.dispenseSome(picked.size)}
          </button>
        </>
      ) : undefined}>
      {entry.unavailable && <div className="ph-alert"><Icon name="server" />{t.unavailable}</div>}
      {rx?.voided && <div className="ph-alert"><Icon name="ban" />{t.voided}</div>}
      {rx && (
        <>
          <dl className="ph-facts">
            {patientLine(entry, t, l) && <div><dt>{t.age}</dt><dd>{patientLine(entry, t, l)}</dd></div>}
            <div><dt>{t.doctor}</dt><dd>{[rx.doctorName, rx.doctorTitle].filter(Boolean).join(' — ') || '—'}</dd></div>
            <div><dt>{t.clinic}</dt><dd>{entry.clinic.name}</dd></div>
            <div><dt>{t.issued}</dt><dd>{dateShort(rx.issuedAt, l)}</dd></div>
            <div><dt>{t.sent}</dt><dd>{dateShort(entry.sentAt, l)} {time(entry.sentAt, l)}</dd></div>
          </dl>

          <section className="cl-rx" data-voided={rx.voided ? 'true' : undefined}>
            <div className="cl-rx-head"><span className="rx">℞</span>{t.medicines(rx.items.length)}{canAct && <span style={{ marginInlineStart: 'auto' }}>{t.itemsHint}</span>}</div>
            <ul className="ph-items">
              {rx.items.map(i => {
                const given = entry.dispensedItems?.includes(i.position);
                const sig = [i.dose, i.frequency, i.duration].filter(Boolean).join(' · ');
                return (
                  <li key={i.position} data-state={waiting ? undefined : given ? 'given' : 'not'}>
                    {canAct ? (
                      <input type="checkbox" checked={picked.has(i.position)} aria-label={i.drug}
                        onChange={ev => setPicked(s => { const n = new Set(s); if (ev.target.checked) n.add(i.position); else n.delete(i.position); return n; })} />
                    ) : <span className="ph-item-mark">{waiting ? i.position : given ? <Icon name="check" size={15} /> : <Icon name="x" size={15} />}</span>}
                    <div>
                      <div className="cl-rx-drug">{i.drug}</div>
                      {sig && <div className="cl-rx-sig">{sig}</div>}
                      {i.instructions && <div className="cl-rx-sig">{i.instructions}</div>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
          {rx.notes && <div className="ph-notes"><b>{t.notes}</b><p>{rx.notes}</p></div>}
        </>
      )}

      {!waiting && (
        <div className={'ph-result ' + (entry.status === 'dispensed' ? 'is-full' : entry.status === 'partial' ? 'is-part' : '')}>
          <Icon name={entry.status === 'cancelled' ? 'ban' : 'check'} />
          <div>
            <b>{entry.status === 'dispensed' ? t.dispensed : entry.status === 'partial' ? t.partial : t.errors.RX_CANCELLED}</b>
            {entry.dispensedAt && <span>{dateShort(entry.dispensedAt, l)} {time(entry.dispensedAt, l)}{entry.dispensedBy ? ` · ${t.by} ${entry.dispensedBy}` : ''}</span>}
          </div>
        </div>
      )}

      {canAct && (
        <section className="ph-verify">
          <h3><Icon name="shield" />{t.verifyTitle}</h3>
          {verified ? <p className="ph-ok"><Icon name="check" />{t.verifiedByQr}</p> : locked ? <p className="ph-err">{t.codeLocked}</p> : (
            <>
              <p>{t.verifyHint}</p>
              <label className="ph-code">
                <span>{t.codeLabel}</span>
                <input inputMode="numeric" autoComplete="off" maxLength={4} value={code} dir="ltr" aria-invalid={error ? 'true' : undefined}
                  onChange={e => { setCode(e.target.value.replace(/\D/g, '').slice(0, 4)); setError(null); }}
                  onKeyDown={e => { if (e.key === 'Enter') void submit(); }} placeholder="••••" />
              </label>
            </>
          )}
        </section>
      )}
      {error && <div className="ph-alert" role="alert"><Icon name="alert" />{error}</div>}
    </Sheet>
  );
}

function CameraSheet({ t, onClose, onCode }: { t: PText; onClose: () => void; onCode: (c: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState<CameraError | null>(null);
  const got = useRef(onCode);
  got.current = onCode;
  useEffect(() => {
    const cam = new QrCamera(video.current!, c => got.current(c));
    cam.start().catch((e: CameraError) => setErr(e));
    return () => cam.stop();
  }, []);
  return (
    <Sheet small title={t.scanTitle} sub={t.scanHint} onClose={onClose}>
      {err ? <div className="ph-alert"><Icon name="alert" />{err === 'denied' ? t.cameraDenied : t.cameraNone}</div> : (
        <div className="ph-cam"><video ref={video} muted playsInline /><span className="ph-cam-frame" aria-hidden="true" /></div>
      )}
    </Sheet>
  );
}

function StateScreen({ t, title, body, action }: { t: PText; title: string; body: string; action: React.ReactNode }) {
  return (
    <div className="cl">
      <div className="cl-state">
        <div className="cl-state-card">
          <img src="/assets/medlink-logo.svg" alt="MEDLINK" style={{ width: 140, height: 'auto', marginBottom: 8 }} />
          <div className="cl-pulse"><Icon name="server" size={26} /></div>
          <h1>{title}</h1>
          <p>{body}</p>
          {action}
          <p style={{ fontSize: 12.5, color: 'var(--cl-faint)' }}>{t.safe}</p>
        </div>
      </div>
    </div>
  );
}
