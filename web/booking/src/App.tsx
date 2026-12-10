import { useCallback, useEffect, useState } from 'react';
import { LangPill } from '@medlink/shared/LangPill';
import { loadLang, saveLang, type Lang } from '@medlink/shared/text';
import { B, slugFromPath } from './text';
import { BookingFlow } from './BookingFlow';
import './book.css';

type Names = { ar: string; en: string | null; tr: string | null };
type Info = { state: 'active'; slug: string; name: Names; acceptingBookings: boolean; departments: { id: string; name: Names }[] };
type View = { kind: 'loading' } | { kind: 'home' } | { kind: 'ok'; info: Info } | { kind: 'changed' } | { kind: 'notFound' } | { kind: 'error' };

const API: string = (import.meta.env.VITE_API_URL as string | undefined) ?? '/api';
const nameIn = (n: Names, l: Lang) => (l === 'ar' ? n.ar : l === 'en' ? n.en || n.ar : n.tr || n.en || n.ar);

export function App() {
  const [lang, setLang] = useState<Lang>(loadLang);
  const [view, setView] = useState<View>({ kind: 'loading' });
  const t = B[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    saveLang(lang);
  }, [lang]);

  const load = useCallback(async () => {
    const slug = slugFromPath(window.location.pathname);
    if (!slug) { setView(window.location.pathname === '/' ? { kind: 'home' } : { kind: 'notFound' }); return; }
    setView({ kind: 'loading' });
    try {
      // This endpoint never redirects: a renamed link returns the current page and its current slug.
      const res = await fetch(API + '/public/slugs/' + slug, { credentials: 'omit' });
      if (res.status === 404) { setView({ kind: 'notFound' }); return; }
      if (!res.ok) { setView({ kind: 'error' }); return; }
      const info = (await res.json()) as Info | { state: 'changed' };
      if (info.state === 'changed') { setView({ kind: 'changed' }); return; }
      if (info.slug !== slug) history.replaceState(null, '', '/book/' + info.slug); // show the current link
      setView({ kind: 'ok', info });
    } catch { setView({ kind: 'error' }); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    document.title = view.kind === 'ok' ? nameIn(view.info.name, lang) + ' — ' + t.bookTitle : 'MEDLINK — ' + t.bookTitle;
  }, [view, lang, t.bookTitle]);

  const hospitalName = view.kind === 'ok' ? nameIn(view.info.name, lang) : 'MEDLINK';

  return (
    <div className="bk" style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <header className="bk-head">
        <div style={{ maxWidth: 1040, margin: '0 auto', padding: 'clamp(16px,4vw,26px) clamp(14px,4vw,20px)', display: 'flex', alignItems: 'center', gap: 'clamp(10px,3vw,14px)' }}>
          {view.kind === 'ok' && (
            <div aria-hidden="true" style={{ width: 44, height: 44, borderRadius: 2, background: 'rgba(255,255,255,.06)', border: '1px dashed rgba(185,194,242,.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, color: '#b9c2f2', textAlign: 'center', lineHeight: 1.1, flexShrink: 0 }}>{t.logoSlot}</div>
          )}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="ellipsis bk-display" style={{ fontSize: 'clamp(20px,5vw,26px)', color: '#fff', lineHeight: 1.35 }}>{hospitalName}</div>
            <div style={{ fontSize: 13, color: '#b9c2f2', letterSpacing: '.04em' }}>{t.bookTitle}</div>
          </div>
          <LangPill lang={lang} onLang={setLang} />
        </div>
      </header>

      <main style={{ flex: 1, width: '100%', maxWidth: 1040, margin: '0 auto', padding: 'clamp(14px,4vw,24px) clamp(12px,4vw,20px) 40px', display: 'flex', flexDirection: 'column', gap: 'clamp(14px,3vw,20px)' }}>
        {view.kind === 'loading' && <Card><p className="sub" style={{ margin: 0 }}>{t.loading}</p></Card>}
        {view.kind === 'home' && <Message title={t.homeTitle} body={t.homeBody} />}
        {view.kind === 'changed' && <Message title={t.changedTitle} body={t.changedBody} tone="warn" />}
        {view.kind === 'notFound' && <Message title={t.notFoundTitle} body={t.notFoundBody} />}
        {view.kind === 'error' && <Message title={t.errorTitle} body={t.errorBody} action={<button className="btn btn-primary" onClick={() => void load()}>{t.retry}</button>} />}
        {view.kind === 'ok' && (
          !view.info.acceptingBookings
            ? <Message title={t.notAcceptingTitle} body={t.notAcceptingBody} tone="warn" />
            : view.info.departments.length === 0
              ? <Message title={t.s1Title} body={t.noDepts} />
              : <BookingFlow lang={lang} slug={view.info.slug} hospital={view.info.name} departments={view.info.departments} />
        )}
      </main>

      <footer style={{ borderTop: '1px solid var(--border)', background: '#fff' }} className="bk-foot">
        <div style={{ maxWidth: 1040, margin: '0 auto', padding: '14px 20px', display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: 'var(--muted)' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>{t.powered} <img src="/assets/medlink-logo.svg" alt="MEDLINK" style={{ height: 44, width: 'auto' }} /></span>
          <a href="/privacy/" style={{ color: 'var(--muted)', fontSize: 13 }}>{t.privacyLink}</a>
          <img src="/assets/khatib-logo.svg" alt="KHATIB TECHNICAL SOLUTIONS" style={{ height: 26, width: 'auto' }} />
        </div>
      </footer>
    </div>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <div style={{ background: '#fff', borderRadius: 4, border: '1px solid var(--border)', borderTop: '3px solid #2b41c5', padding: 'clamp(16px,5vw,28px)', display: 'flex', flexDirection: 'column', gap: 16, boxShadow: '0 30px 60px -40px rgba(16,16,56,.35)' }}>{children}</div>;
}

function Message({ title, body, tone, action }: { title: string; body: string; tone?: 'warn'; action?: React.ReactNode }) {
  return (
    <Card>
      <h1 className="bk-display" style={{ margin: 0, fontSize: 'clamp(24px,6vw,30px)', color: tone === 'warn' ? '#7a4300' : '#101038' }}>{title}</h1>
      <p style={{ margin: 0, fontSize: 15, color: 'var(--muted)', lineHeight: 1.6 }}>{body}</p>
      {action}
    </Card>
  );
}
