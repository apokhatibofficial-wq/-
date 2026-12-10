import { useEffect, useState } from 'react';
import { loadLang, saveLang } from '@medlink/shared/text';
import './home.css';

/**
 * The home page, medlink.website/: the company's services, and three ways to get in touch (WhatsApp, email, a
 * demo-request form that the API emails to info@). Arabic and English only, by the owner's decision (2026-12-10).
 */
const API: string = (import.meta.env.VITE_API_URL as string | undefined) ?? '/api';
/** The company's WhatsApp number in international form, digits only (repository variable MEDLINK_WHATSAPP). Empty hides the button. */
const WHATSAPP: string = ((import.meta.env.VITE_WHATSAPP as string | undefined) ?? '').replace(/\D/g, '');
const EMAIL = 'info@medlink.website';

export type HomeLang = 'ar' | 'en';
type ServiceId = 'booking' | 'records' | 'profile' | 'pharmacy';

const H = {
  ar: {
    title: 'MEDLINK — منصة رقمية متكاملة للقطاع الصحي',
    tag: 'من KHATIB TECHNICAL SOLUTIONS',
    heroTitle: 'منصة رقمية متكاملة للمستشفيات والعيادات والأطباء',
    heroBody: 'مواعيد بلا انتظار، وملف طبي كامل لكل مريض، وحضور رقمي احترافي للطبيب. كل ذلك في منصة واحدة.',
    heroCta: 'اطلب عرضًا تجريبيًا', heroSecondary: 'تعرّف على الخدمات',
    nav: { services: 'الخدمات', why: 'لماذا نحن', contact: 'تواصل معنا' },
    chips: ['حجز إلكتروني وتذكرة QR', 'ملف طبي كامل لكل مريض', 'صفحة احترافية لكل طبيب'],
    heroAlt: 'طبيبة تراجع ملفات المرضى على جهاز لوحي',
    teamAlt: 'طبيبان يراجعان سجلات طبية على جهاز لوحي',
    servicesTitle: 'خدماتنا',
    soon: 'قريبًا',
    services: {
      booking: { alt: 'مريض يحجز موعدًا من هاتفه', name: 'نظام حجز المواعيد', body: 'يحجز المريض موعده من هاتفه عبر رابط المستشفى، ويستلم تذكرة QR. الاستقبال يسجّل الحضور بمسح التذكرة، والطبيب يرى قائمة مرضاه مباشرة.', points: ['حجز إلكتروني بلا تطبيق', 'تذكرة QR وتسجيل حضور فوري', 'لوحات للإدارة والاستقبال والطبيب', 'برنامج Windows للاستقبال'] },
      records: { alt: 'طبيب يراجع صورة أشعة في عيادته', name: 'Patient Medical CV System', body: 'ملف طبي كامل لكل مريض: الزيارات والتشخيص والوصفات والتاريخ المرضي والحساسية والتحاليل وصور الأشعة. يرجع إليه الطبيب بعد سنوات.', points: ['بيانات كل عيادة على سيرفرها الخاص', 'تحاليل وصور أشعة محفوظة في Google Drive العيادة', 'عدة أطباء في العيادة الواحدة', 'بطاقة QR للمريض'] },
      profile: { alt: 'طبيب مبتسم يحمل ملفًا', name: 'Digital Profile للطبيب', body: 'صفحة شخصية احترافية للطبيب برابط خاص: صورته واختصاصه ونبذة عنه، وزر اتصال، وروابط التواصل والموقع على الخريطة.', points: ['رابط خاص \u2066medlink.website/dr/…\u2069', 'شارة التوثيق', 'كل روابط التواصل في مكان واحد', 'مناسبة للمشاركة وبطاقات الزيارة'] },
      pharmacy: { alt: 'صيدلانية تساعد مريضًا في صيدلية', name: 'الصيدليات المناوبة', body: 'دليل محدّث للصيدليات المناوبة، يجد فيه المريض أقرب صيدلية مفتوحة الآن.', points: [] as string[] },
    } as Record<ServiceId, { alt: string; name: string; body: string; points: string[] }>,
    whyTitle: 'لماذا MEDLINK',
    why: [
      ['بياناتك في حساباتك', 'ملفات المرضى في سيرفر العيادة وGoogle Drive الخاص بها، ولا تختلط بيانات عيادة بأخرى.'],
      ['أمان من الأساس', 'اتصال مشفّر، وتحقق بخطوتين، وصلاحيات حسب الدور، وسجل لكل عملية.'],
      ['عربي أولًا', 'واجهات بالعربية والإنجليزية، مصممة للهاتف والكمبيوتر.'],
      ['دعم فني مباشر', 'فريقنا يجهّز النظام مع إدارة العيادة أو المستشفى ويتابع معها.'],
    ],
    contactTitle: 'تواصل معنا',
    contactBody: 'اختر الطريقة الأنسب لك، أو املأ النموذج وسنتواصل معك.',
    whatsapp: 'واتساب', email: 'البريد الإلكتروني',
    formTitle: 'طلب عرض تجريبي',
    fName: 'الاسم', fOrg: 'المستشفى أو العيادة', fPhone: 'رقم الهاتف', fEmail: 'البريد الإلكتروني', fService: 'الخدمة',
    fMessage: 'رسالتك (اختياري)', fContactHint: 'أدخل رقم الهاتف أو البريد الإلكتروني على الأقل.',
    other: 'أخرى', send: 'إرسال الطلب', sending: 'جارٍ الإرسال…',
    sent: 'وصل طلبك. سنتواصل معك قريبًا.', sendAnother: 'إرسال طلب آخر',
    errors: {
      name: 'اكتب اسمك (حرفان على الأقل).', organization: 'اسم الجهة طويل جدًا.', service: 'اختر الخدمة.',
      phone: 'رقم الهاتف غير صحيح.', email: 'البريد الإلكتروني غير صحيح.', contact: 'أدخل رقم الهاتف أو البريد الإلكتروني.',
      message: 'الرسالة طويلة جدًا (2000 حرف كحد أقصى).', RATE_LIMITED: 'أرسلت عدة طلبات. انتظر دقيقة ثم حاول مرة أخرى.',
      other: 'تعذّر إرسال الطلب. حاول مرة أخرى، أو راسلنا على البريد الإلكتروني.',
    } as Record<string, string>,
    privacy: 'سياسة الخصوصية', privacyNote: 'نستخدم بياناتك للرد على طلبك فقط.',
    footer: '© 2026 KHATIB TECHNICAL SOLUTIONS',
  },
  en: {
    title: 'MEDLINK — A complete digital platform for healthcare',
    tag: 'by KHATIB TECHNICAL SOLUTIONS',
    heroTitle: 'One digital platform for hospitals, clinics and doctors',
    heroBody: 'Appointments without the wait, a complete medical record for every patient, and a professional online presence for every doctor, all in one platform.',
    heroCta: 'Request a demo', heroSecondary: 'Explore our services',
    nav: { services: 'Services', why: 'Why us', contact: 'Contact' },
    chips: ['Online booking with QR tickets', 'A full record for every patient', 'A professional page for every doctor'],
    heroAlt: 'A doctor reviewing patient records on a tablet',
    teamAlt: 'Two doctors reviewing medical records on a tablet',
    servicesTitle: 'Our services',
    soon: 'Coming soon',
    services: {
      booking: { alt: 'A patient booking an appointment on a phone', name: 'Appointment booking', body: 'Patients book from their phone through the hospital’s link and get a QR ticket. Reception checks them in by scanning it, and doctors see their patient list live.', points: ['Online booking, no app to install', 'QR ticket and instant check-in', 'Dashboards for admins, reception and doctors', 'Windows app for reception'] },
      records: { alt: 'A doctor reviewing an X-ray in his office', name: 'Patient Medical CV System', body: 'A complete record for every patient: visits, diagnoses, prescriptions, history, allergies, lab results and X-ray images, ready for the doctor years later.', points: ['Each clinic’s data on its own server', 'Lab results and images in the clinic’s Google Drive', 'Several doctors per clinic', 'A QR card for the patient'] },
      profile: { alt: 'A smiling doctor holding a clipboard', name: 'Doctor Digital Profile', body: 'A professional page for each doctor at their own link: photo, specialty, a short bio, a call button, social links and a map location.', points: ['Personal link medlink.website/dr/…', 'Verified badge', 'All contact links in one place', 'Easy to share and print on business cards'] },
      pharmacy: { alt: 'A pharmacist helping a customer', name: 'On-duty pharmacies', body: 'An up-to-date guide to on-duty pharmacies, so patients find the nearest one open now.', points: [] as string[] },
    } as Record<ServiceId, { alt: string; name: string; body: string; points: string[] }>,
    whyTitle: 'Why MEDLINK',
    why: [
      ['Your data, your accounts', 'Patient records live on the clinic’s own server and Google Drive. One clinic’s data never mixes with another’s.'],
      ['Secure by design', 'Encrypted connections, two-step verification, role-based access and a log of every action.'],
      ['Arabic first', 'Arabic and English interfaces, designed for phones and computers.'],
      ['Hands-on support', 'Our team sets the system up with your clinic or hospital and stays with you.'],
    ],
    contactTitle: 'Contact us',
    contactBody: 'Choose what suits you, or fill in the form and we will get back to you.',
    whatsapp: 'WhatsApp', email: 'Email',
    formTitle: 'Request a demo',
    fName: 'Name', fOrg: 'Hospital or clinic', fPhone: 'Phone number', fEmail: 'Email', fService: 'Service',
    fMessage: 'Your message (optional)', fContactHint: 'Enter at least a phone number or an email.',
    other: 'Other', send: 'Send request', sending: 'Sending…',
    sent: 'We received your request and will contact you soon.', sendAnother: 'Send another request',
    errors: {
      name: 'Enter your name (at least 2 characters).', organization: 'The organization name is too long.', service: 'Choose a service.',
      phone: 'The phone number is not valid.', email: 'The email address is not valid.', contact: 'Enter a phone number or an email.',
      message: 'The message is too long (2000 characters at most).', RATE_LIMITED: 'Several requests were sent. Wait a minute and try again.',
      other: 'The request could not be sent. Try again, or email us.',
    } as Record<string, string>,
    privacy: 'Privacy Policy', privacyNote: 'We use your details only to reply to your request.',
    footer: '© 2026 KHATIB TECHNICAL SOLUTIONS',
  },
};

const ORDER: ServiceId[] = ['booking', 'records', 'profile', 'pharmacy'];

function Icon({ id }: { id: ServiceId }) {
  const p = { width: 28, height: 28, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  if (id === 'booking') return <svg {...p}><rect x="3" y="4.5" width="18" height="16" rx="2.5" /><path d="M3 9.5h18M8 2.5v4M16 2.5v4M8 14l2.5 2.5L16 12" /></svg>;
  if (id === 'records') return <svg {...p}><path d="M14 2.5H7a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7.5z" /><path d="M14 2.5v5h5M12 11v6M9 14h6" /></svg>;
  if (id === 'profile') return <svg {...p}><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" /><path d="m15.5 3.5 1.2 1.2 2.3-2.3" /></svg>;
  return <svg {...p}><rect x="3" y="7" width="18" height="14" rx="2" /><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M12 10.5v7M8.5 14h7" /></svg>;
}

function Check() {
  return <svg className="hm-check" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
}

function WhyIcon({ i }: { i: number }) {
  const p = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  if (i === 0) return <svg {...p}><ellipse cx="12" cy="5.5" rx="7.5" ry="2.8" /><path d="M4.5 5.5v6.5c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8V5.5M4.5 12v6.5c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8V12" /></svg>;
  if (i === 1) return <svg {...p}><path d="M12 2.5 4.5 5.5v6c0 4.6 3.2 8.4 7.5 10 4.3-1.6 7.5-5.4 7.5-10v-6z" /><path d="m8.5 12 2.5 2.5 4.5-5" /></svg>;
  if (i === 2) return <svg {...p}><circle cx="12" cy="12" r="9.5" /><path d="M2.5 12h19M12 2.5c2.6 2.8 3.9 6 3.9 9.5s-1.3 6.7-3.9 9.5c-2.6-2.8-3.9-6-3.9-9.5s1.3-6.7 3.9-9.5z" /></svg>;
  return <svg {...p}><path d="M4 13.5V12a8 8 0 0 1 16 0v1.5" /><rect x="3" y="13" width="4.5" height="6.5" rx="1.5" /><rect x="16.5" y="13" width="4.5" height="6.5" rx="1.5" /><path d="M19 19.5c0 1.4-1.6 2-4 2h-2" /></svg>;
}

type Form = { name: string; organization: string; phone: string; email: string; service: string; message: string; website: string };
const EMPTY: Form = { name: '', organization: '', phone: '', email: '', service: '', message: '', website: '' };

export function Home({ lang, onLang }: { lang: HomeLang; onLang: (l: HomeLang) => void }) {
  const t = H[lang];
  const [f, setF] = useState<Form>(EMPTY);
  const [state, setState] = useState<{ k: 'idle' } | { k: 'sending' } | { k: 'sent' } | { k: 'error'; msg: string }>({ k: 'idle' });

  useEffect(() => { document.title = t.title; }, [t.title]);

  const set = (k: keyof Form) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (state.k === 'sending') return;
    if (f.name.trim().length < 2) return setState({ k: 'error', msg: t.errors.name });
    if (!f.service) return setState({ k: 'error', msg: t.errors.service });
    if (!f.phone.trim() && !f.email.trim()) return setState({ k: 'error', msg: t.errors.contact });
    setState({ k: 'sending' });
    try {
      const res = await fetch(API + '/public/contact', {
        method: 'POST', credentials: 'omit', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...f, lang }),
      });
      if (res.status === 202) { setState({ k: 'sent' }); setF(EMPTY); return; }
      const j = await res.json().catch(() => null) as { error?: string; detail?: { field?: string } } | null;
      const key = j?.error === 'VALIDATION' ? j.detail?.field ?? 'other' : j?.error === 'RATE_LIMITED' ? 'RATE_LIMITED' : 'other';
      setState({ k: 'error', msg: t.errors[key] ?? t.errors.other });
    } catch {
      setState({ k: 'error', msg: t.errors.other });
    }
  }

  return (
    <div className="hm">
      <header className="hm-head">
        <div className="hm-wrap hm-head-in">
          <a href="/" aria-label="MEDLINK"><img src="/assets/medlink-logo.svg" alt="MEDLINK" className="hm-logo" /></a>
          <nav className="hm-nav" aria-label={t.servicesTitle}>
            <a href="#services">{t.nav.services}</a>
            <a href="#why">{t.nav.why}</a>
            <a href="#contact">{t.nav.contact}</a>
          </nav>
          <div className="langs" role="group" aria-label="Language">
            <button type="button" lang="ar" aria-pressed={lang === 'ar'} onClick={() => onLang('ar')}>عربي</button>
            <button type="button" lang="en" aria-pressed={lang === 'en'} onClick={() => onLang('en')}>EN</button>
          </div>
        </div>
      </header>

      <main>
        <section className="hm-hero">
          <div className="hm-wrap hm-hero-in">
            <div className="hm-hero-text">
              <p className="hm-tag"><span className="hm-dot" aria-hidden="true" />{t.tag}</p>
              <h1>{t.heroTitle}</h1>
              <p className="hm-lead">{t.heroBody}</p>
              <div className="hm-actions">
                <a className="btn btn-primary hm-btn" href="#contact">{t.heroCta}</a>
                <a className="btn btn-secondary hm-btn" href="#services">{t.heroSecondary}</a>
              </div>
              <ul className="hm-chips">
                {t.chips.map((c) => <li key={c}><Check />{c}</li>)}
              </ul>
            </div>
            <div className="hm-hero-media">
              <img src="/assets/home/hero.webp" alt={t.heroAlt} width={1600} height={900} fetchPriority="high" />
              <div className="hm-float" aria-hidden="true">
                <span className="hm-float-icon"><Icon id="booking" /></span>
                <span>{t.services.booking.points[1]}</span>
              </div>
            </div>
          </div>
        </section>

        <section id="services" className="hm-section">
          <div className="hm-wrap">
            <div className="hm-head2">
              <p className="hm-eyebrow">MEDLINK</p>
              <h2>{t.servicesTitle}</h2>
            </div>
            <div className="hm-rows">
              {ORDER.map((id, i) => {
                const s = t.services[id];
                const soon = id === 'pharmacy';
                return (
                  <article key={id} className={'hm-row' + (i % 2 ? ' hm-row-alt' : '') + (soon ? ' hm-soon' : '')}>
                    <div className="hm-row-media">
                      <img src={`/assets/home/${id}.webp`} alt={s.alt} width={1000} height={id === 'records' ? 563 : 667} loading="lazy" />
                      {soon && <span className="hm-badge">{t.soon}</span>}
                    </div>
                    <div className="hm-row-text">
                      <span className="hm-icon"><Icon id={id} /></span>
                      <h3 dir={id === 'records' ? 'ltr' : undefined}>{s.name}</h3>
                      <p>{s.body}</p>
                      {s.points.length > 0 && <ul>{s.points.map((x) => <li key={x}><Check />{x}</li>)}</ul>}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <section id="why" className="hm-section hm-why">
          <div className="hm-wrap hm-why-in">
            <div className="hm-why-media">
              <img src="/assets/home/team.webp" alt={t.teamAlt} width={1200} height={800} loading="lazy" />
            </div>
            <div>
              <h2>{t.whyTitle}</h2>
              <div className="hm-why-grid">
                {t.why.map(([h, b], i) => (
                  <div key={h} className="hm-why-item">
                    <span className="hm-why-icon"><WhyIcon i={i} /></span>
                    <div><h3>{h}</h3><p>{b}</p></div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section id="contact" className="hm-section hm-contact-band">
          <div className="hm-wrap hm-contact">
            <div className="hm-contact-side">
              <h2>{t.contactTitle}</h2>
              <p>{t.contactBody}</p>
              <div className="hm-direct">
                {WHATSAPP && <a className="btn hm-btn hm-wa" href={`https://wa.me/${WHATSAPP}`} target="_blank" rel="noopener noreferrer">{t.whatsapp}</a>}
                <a className="btn hm-btn hm-mail" href={`mailto:${EMAIL}`}>{t.email}: <span dir="ltr">{EMAIL}</span></a>
              </div>
            </div>

            <form className="hm-form" onSubmit={submit} noValidate>
              <h3>{t.formTitle}</h3>
              {state.k === 'sent' ? (
                <div className="hm-done" role="status">
                  <p>{t.sent}</p>
                  <button type="button" className="btn btn-secondary" onClick={() => setState({ k: 'idle' })}>{t.sendAnother}</button>
                </div>
              ) : (
                <>
                  <label className="field"><span>{t.fName}</span><input className="input" value={f.name} onChange={set('name')} maxLength={100} autoComplete="name" required /></label>
                  <label className="field"><span>{t.fOrg}</span><input className="input" value={f.organization} onChange={set('organization')} maxLength={150} autoComplete="organization" /></label>
                  <div className="hm-two">
                    <label className="field"><span>{t.fPhone}</span><input className="input" dir="ltr" type="tel" value={f.phone} onChange={set('phone')} maxLength={25} autoComplete="tel" /></label>
                    <label className="field"><span>{t.fEmail}</span><input className="input" dir="ltr" type="email" value={f.email} onChange={set('email')} maxLength={254} autoComplete="email" /></label>
                  </div>
                  <p className="hm-hint">{t.fContactHint}</p>
                  <label className="field"><span>{t.fService}</span>
                    <select className="input" value={f.service} onChange={set('service')} required>
                      <option value="" disabled>—</option>
                      {ORDER.map((id) => <option key={id} value={id}>{t.services[id].name}</option>)}
                      <option value="other">{t.other}</option>
                    </select>
                  </label>
                  <label className="field"><span>{t.fMessage}</span><textarea className="input hm-textarea" value={f.message} onChange={set('message')} maxLength={2000} rows={4} /></label>
                  {/* Hidden from people; a bot that fills it is ignored by the API. */}
                  <div className="hm-hp" aria-hidden="true"><label>Website<input tabIndex={-1} autoComplete="off" value={f.website} onChange={set('website')} /></label></div>
                  {state.k === 'error' && <p className="hm-error" role="alert">{state.msg}</p>}
                  <button type="submit" className="btn btn-primary hm-btn" disabled={state.k === 'sending'}>{state.k === 'sending' ? t.sending : t.send}</button>
                  <p className="hm-hint">{t.privacyNote} <a href="/privacy/">{t.privacy}</a></p>
                </>
              )}
            </form>
          </div>
        </section>
      </main>

      <footer className="hm-foot">
        <div className="hm-wrap hm-foot-in">
          <img src="/assets/khatib-logo.svg" alt="KHATIB TECHNICAL SOLUTIONS" className="hm-khatib" />
          <a href="/privacy/">{t.privacy}</a>
          <div className="hm-foot-lang" role="group" aria-label="Language">
            <button type="button" lang="ar" aria-pressed={lang === 'ar'} onClick={() => { onLang('ar'); window.scrollTo(0, 0); }}>العربية</button>
            <button type="button" lang="en" aria-pressed={lang === 'en'} onClick={() => { onLang('en'); window.scrollTo(0, 0); }}>English</button>
          </div>
          <span dir="ltr">{t.footer}</span>
        </div>
      </footer>
    </div>
  );
}

/** The page with its language: the visitor's saved choice (Turkish shows English), saved again when changed. */
export function HomeRoot() {
  const [lang, setLang] = useState<HomeLang>(() => (loadLang() === 'ar' ? 'ar' : 'en'));
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    saveLang(lang);
  }, [lang]);
  return <Home lang={lang} onLang={setLang} />;
}
