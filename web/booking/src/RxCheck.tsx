import { useEffect, useState } from 'react';
import { SiteFooter, SiteHeader, useSiteLang, type HomeLang } from './Home';
import './home.css';
import './rx.css';

// medlink.website/rx/{token}: where the QR code on a MEDLINK prescription leads. Anyone holding the paper (the patient,
// a pharmacist) can check that it was issued through MEDLINK and is still valid. The page shows the clinic, the doctor,
// the date and how many medicines; never the patient's name or the medicines (the paper has those).

const API: string = (import.meta.env.VITE_API_URL as string | undefined) ?? '/api';

/** The token from the address, or '' for any other /rx/ address (shown as "not recognised"). */
export function rxTokenFromPath(path: string): string | null {
  if (!/^\/rx(\/|$)/.test(path)) return null;
  const m = /^\/rx\/([0-9A-Z]{26}-[0-9a-f]{32}-[0-9a-f]{16})\/?$/.exec(path);
  return m ? m[1] : '';
}

type Rx = {
  status: 'valid' | 'voided';
  clinic: { name: string; specialty: string | null };
  doctorName: string | null; doctorTitle: string | null; issuedAt: string; items: number;
};
type View = { kind: 'loading' } | { kind: 'ok'; rx: Rx } | { kind: 'unknown' } | { kind: 'error' };

const T = {
  ar: {
    eyebrow: 'التحقق من الوصفة الطبية', loading: 'جارٍ التحقق…',
    valid: 'وصفة صالحة', validSub: 'صدرت هذه الوصفة من عيادة تستخدم MEDLINK، ولم تُلغَ.',
    voided: 'وصفة ملغاة', voidedSub: 'ألغى الطبيب هذه الوصفة. لا تُصرف، ويُرجى مراجعة العيادة.',
    unknown: 'رمز غير معروف', unknownSub: 'لم نجد وصفة بهذا الرمز. تأكد أنك مسحت الرمز المطبوع على الوصفة نفسها.',
    error: 'تعذّر التحقق الآن', errorSub: 'حدث خطأ في الاتصال. أعد المحاولة بعد قليل.', retry: 'إعادة المحاولة',
    clinic: 'العيادة', doctor: 'الطبيب', date: 'تاريخ الإصدار', items: 'عدد الأدوية',
    count: (n: number) => (n === 1 ? 'دواء واحد' : n === 2 ? 'دواءان' : n <= 10 ? `${n} أدوية` : `${n} دواءً`),
    privacy: 'حفاظًا على خصوصية المريض، لا تعرض هذه الصفحة اسمه ولا الأدوية الموصوفة. التفاصيل مطبوعة على الوصفة نفسها.',
    title: 'التحقق من الوصفة — MEDLINK',
  },
  en: {
    eyebrow: 'Prescription check', loading: 'Checking…',
    valid: 'Valid prescription', validSub: 'Issued by a clinic that uses MEDLINK, and not voided.',
    voided: 'Voided prescription', voidedSub: 'The doctor has voided this prescription. Do not dispense it; please contact the clinic.',
    unknown: 'Code not recognised', unknownSub: 'No prescription has this code. Make sure you scanned the code printed on the prescription itself.',
    error: 'Cannot check right now', errorSub: 'A connection error occurred. Please try again shortly.', retry: 'Try again',
    clinic: 'Clinic', doctor: 'Doctor', date: 'Issued', items: 'Medicines',
    count: (n: number) => (n === 1 ? '1 medicine' : `${n} medicines`),
    privacy: 'To protect the patient’s privacy, this page shows neither their name nor the medicines. Those are printed on the prescription.',
    title: 'Prescription check — MEDLINK',
  },
} as const;

function dateText(iso: string, lang: HomeLang): string {
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));
}

export function RxCheckPage({ token, lang, onLang }: { token: string; lang: HomeLang; onLang: (l: HomeLang) => void }) {
  const t = T[lang];
  const [view, setView] = useState<View>(token ? { kind: 'loading' } : { kind: 'unknown' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    // Not for search engines: each address is one patient's paper.
    let meta = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (!meta) { meta = document.createElement('meta'); meta.name = 'robots'; document.head.appendChild(meta); }
    meta.content = 'noindex, nofollow';
    document.querySelector('link[rel="canonical"]')?.remove();
  }, []);
  useEffect(() => { document.title = t.title; }, [t]);

  useEffect(() => {
    if (!token) return;
    let alive = true;
    setView({ kind: 'loading' });
    fetch(`${API}/public/rx/${token}`, { credentials: 'omit', cache: 'no-store' })
      .then(async (r) => {
        if (!alive) return;
        if (r.status === 404) setView({ kind: 'unknown' });
        else if (!r.ok) setView({ kind: 'error' });
        else setView({ kind: 'ok', rx: (await r.json()) as Rx });
      })
      .catch(() => alive && setView({ kind: 'error' }));
    return () => { alive = false; };
  }, [token, attempt]);

  const state = view.kind === 'ok' ? view.rx.status : view.kind;
  const head = state === 'valid' ? [t.valid, t.validSub] : state === 'voided' ? [t.voided, t.voidedSub]
    : state === 'unknown' ? [t.unknown, t.unknownSub] : state === 'error' ? [t.error, t.errorSub] : [t.loading, ''];

  return (
    <div className="hm rxc">
      <SiteHeader lang={lang} onLang={onLang} page="rx" />
      <main className="rxc-main">
        <div className="hm-wrap">
          <article className={`rxc-card rxc-${state}`} aria-busy={view.kind === 'loading'} aria-live="polite">
            <p className="rxc-eyebrow">{t.eyebrow}</p>
            <div className="rxc-seal" aria-hidden="true">
              {state === 'valid' && <svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}
              {state === 'voided' && <svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17" /></svg>}
              {(state === 'unknown' || state === 'error') && <svg viewBox="0 0 24 24"><path d="M12 7v6M12 16.5v.5" /></svg>}
              {state === 'loading' && <span className="rxc-spin" />}
            </div>
            <h1>{head[0]}</h1>
            {head[1] && <p className="rxc-sub">{head[1]}</p>}
            {view.kind === 'error' && <button type="button" className="rxc-retry" onClick={() => setAttempt((n) => n + 1)}>{t.retry}</button>}
            {view.kind === 'ok' && (
              <dl className="rxc-facts">
                <div><dt>{t.clinic}</dt><dd><bdi>{view.rx.clinic.name}</bdi>{view.rx.clinic.specialty && <small><bdi>{view.rx.clinic.specialty}</bdi></small>}</dd></div>
                {view.rx.doctorName && <div><dt>{t.doctor}</dt><dd><bdi>{view.rx.doctorName}</bdi>{view.rx.doctorTitle && <small><bdi>{view.rx.doctorTitle}</bdi></small>}</dd></div>}
                <div><dt>{t.date}</dt><dd>{dateText(view.rx.issuedAt, lang)}</dd></div>
                <div><dt>{t.items}</dt><dd>{t.count(view.rx.items)}</dd></div>
              </dl>
            )}
            <p className="rxc-privacy">{t.privacy}</p>
          </article>
        </div>
      </main>
      <SiteFooter lang={lang} onLang={onLang} page="rx" />
    </div>
  );
}

export function RxCheckRoot({ token }: { token: string }) {
  const [lang, setLang] = useSiteLang();
  return <RxCheckPage token={token} lang={lang} onLang={setLang} />;
}
