import { useEffect, useRef, useState } from 'react';
import { loadLang, saveLang } from '@medlink/shared/text';
import { PEOPLE } from './people';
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
type ServiceId = 'booking' | 'records' | 'profile' | 'erx' | 'pharmacy';

const H = {
  ar: {
    title: 'MEDLINK — منصة رقمية متكاملة للقطاع الصحي',
    tag: 'من KHATIB TECHNICAL SOLUTIONS',
    heroTitle: 'منصة رقمية متكاملة للمستشفيات والعيادات والأطباء',
    heroA: 'منصة رقمية متكاملة', heroB: 'للمستشفيات والعيادات والأطباء',
    statement: 'الرعاية الصحية تستحق أدوات بمستوى الثقة التي يمنحها المريض لطبيبه.',
    statementBody: 'صممنا MEDLINK لتعمل بهدوء خلف كل موعد وكل زيارة: تنظّم الحجز، وتحفظ السجل الطبي، وتمنح الطبيب حضورًا يليق به. كل ذلك بمعايير أمان صارمة، وبالعربية أولًا.',
    roles: [['الإدارة', 'متابعة المواعيد والأطباء والتقارير لحظة بلحظة.'], ['الاستقبال', 'تسجيل الحضور بمسح تذكرة QR خلال ثوانٍ.'], ['الطبيب', 'قائمة المرضى بالترتيب، والملف الطبي في متناول اليد.']],
    show: {
      eyebrow: 'المنتج', title: 'كل ما يحدث في منشأتك، على شاشة واحدة', lead: 'لوحة للإدارة والاستقبال والطبيب، وصفحة حجز أنيقة للمريض على هاتفه.',
    },
    heroBody: 'مواعيد بلا انتظار، وملف طبي كامل لكل مريض، وحضور رقمي احترافي للطبيب. كل ذلك في منصة واحدة.',
    heroCta: 'اطلب عرضًا تجريبيًا', heroSecondary: 'تعرّف على الخدمات',
    nav: { services: 'الخدمات', why: 'لماذا نحن', team: 'الفريق', contact: 'تواصل معنا' },
    menu: { services: 'كل الخدمات', why: 'اقرأ المزيد', team: 'تعرّف على الفريق كاملًا', teamLead: 'العقول التي تبني MEDLINK، من القيادة إلى العمل الميداني.', open: 'القائمة', close: 'إغلاق القائمة' },
    heroAlt: 'طبيبة تراجع ملفات المرضى على جهاز لوحي',
    teamAlt: 'طبيبان يراجعان سجلات طبية على جهاز لوحي',
    servicesTitle: 'خدماتنا',
    soon: 'قريبًا',
    services: {
      booking: { alt: 'مريض يحجز موعدًا من هاتفه', name: 'نظام حجز المواعيد', body: 'يحجز المريض موعده من هاتفه عبر رابط المستشفى، ويستلم تذكرة QR. الاستقبال يسجّل الحضور بمسح التذكرة، والطبيب يرى قائمة مرضاه مباشرة.', points: ['حجز إلكتروني بلا تطبيق', 'تذكرة QR وتسجيل حضور فوري', 'لوحات للإدارة والاستقبال والطبيب', 'برنامج Windows للاستقبال'] },
      records: { alt: 'طبيب يراجع صورة أشعة في عيادته', name: 'Patient Medical CV System', body: 'ملف طبي كامل لكل مريض: الزيارات والتشخيص والوصفات والتاريخ المرضي والحساسية والتحاليل وصور الأشعة. يرجع إليه الطبيب بعد سنوات.', points: ['بيانات كل عيادة على سيرفرها الخاص', 'تحاليل وصور أشعة محفوظة في Google Drive العيادة', 'عدة أطباء في العيادة الواحدة', 'بطاقة QR للمريض'] },
      profile: { alt: 'طبيب مبتسم يحمل ملفًا', name: 'Digital Profile للطبيب', body: 'صفحة شخصية احترافية للطبيب برابط خاص: صورته واختصاصه ونبذة عنه، وزر اتصال، وروابط التواصل والموقع على الخريطة.', points: ['رابط خاص \u2066medlink.website/dr/…\u2069', 'شارة التوثيق', 'كل روابط التواصل في مكان واحد', 'مناسبة للمشاركة وبطاقات الزيارة'] },
      erx: { alt: 'صيدلانية تراجع وصفة على جهاز لوحي', name: 'الوصفة الإلكترونية والصيدليات', body: 'يرسل الطبيب الوصفة إلى الصيدلية التي يختارها بعد موافقة المريض، فتظهر عندها فورًا. يأتي المريض ويعطي اسمه ورمز الصرف المطبوع على وصفته، أو يمسح الصيدلي رمز QR، فيستلم أدويته، ويرى الطبيب أنها صُرفت.', points: ['رمز QR ورمز صرف على كل وصفة', 'لوحة خاصة لكل صيدلية', 'صرف كامل أو جزئي', 'لا تُرسل الوصفة إلا بموافقة المريض'] },
      pharmacy: { alt: 'صيدلانية تساعد مريضًا في صيدلية', name: 'الصيدليات المناوبة', body: 'دليل محدّث للصيدليات المناوبة، يجد فيه المريض أقرب صيدلية مفتوحة الآن.', points: [] as string[] },
    } as Record<ServiceId, { alt: string; name: string; body: string; points: string[] }>,
    stats: [['5', 'خدمات في منصة واحدة'], ['2', 'لغتان: العربية والإنجليزية'], ['24/7', 'حجز إلكتروني في أي وقت'], ['QR', 'تذكرة وتسجيل حضور فوري']],
    servicesEyebrow: 'المنصة', servicesLead: 'أدوات صُممت لتعمل معًا، من أول حجز إلى آخر زيارة.',
    stepsEyebrow: 'كيف يعمل الحجز', stepsTitle: 'من الهاتف إلى غرفة الطبيب في أربع خطوات',
    steps: [['يحجز المريض', 'يفتح رابط المستشفى ويختار الطبيب والموعد، دون تطبيق.'], ['يستلم تذكرة QR', 'تصل التذكرة إلى هاتفه مع تفاصيل الموعد.'], ['يُسجَّل الحضور', 'يمسح الاستقبال التذكرة فيُسجَّل وصوله فورًا.'], ['يراه الطبيب', 'تظهر قائمة المرضى للطبيب مباشرة وبالترتيب.']],
    ctaTitle: 'جاهزون لنقل منشأتك الصحية إلى مستوى آخر؟', ctaBody: 'نجهّز النظام مع فريقك خطوة بخطوة، ونبقى معك بعد التشغيل.',
    footServices: 'الخدمات', footContact: 'تواصل', footLang: 'اللغة', credit: 'الصور من Freepik',
    whyEyebrow: 'الثقة',
    whyTitle: 'لماذا MEDLINK',
    why: [
      ['بياناتك في حساباتك', 'ملفات المرضى في سيرفر العيادة وGoogle Drive الخاص بها، ولا تختلط بيانات عيادة بأخرى.'],
      ['أمان من الأساس', 'اتصال مشفّر، وتحقق بخطوتين، وصلاحيات حسب الدور، وسجل لكل عملية.'],
      ['عربي أولًا', 'واجهات بالعربية والإنجليزية، مصممة للهاتف والكمبيوتر.'],
      ['دعم فني مباشر', 'فريقنا يجهّز النظام مع إدارة العيادة أو المستشفى ويتابع معها.'],
    ],
    contactEyebrow: 'لنبدأ',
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
    heroA: 'One digital platform', heroB: 'for hospitals, clinics and doctors',
    statement: 'Healthcare deserves tools worthy of the trust a patient places in a doctor.',
    statementBody: 'We built MEDLINK to work quietly behind every appointment and every visit: it organises booking, keeps the medical record and gives each doctor a presence that befits them, with strict security and Arabic first.',
    roles: [['Administration', 'Appointments, doctors and reports, as they happen.'], ['Reception', 'Check patients in by scanning a QR ticket in seconds.'], ['Doctors', 'The patient list in order, and the medical record at hand.']],
    show: {
      eyebrow: 'The product', title: 'Everything in your facility, on one screen', lead: 'Dashboards for admins, reception and doctors, and an elegant booking page on the patient’s phone.',
    },
    heroBody: 'Appointments without the wait, a complete medical record for every patient, and a professional online presence for every doctor, all in one platform.',
    heroCta: 'Request a demo', heroSecondary: 'Explore our services',
    nav: { services: 'Services', why: 'Why us', team: 'Team', contact: 'Contact' },
    menu: { services: 'All services', why: 'Read more', team: 'Meet the whole team', teamLead: 'The minds building MEDLINK, from leadership to the field.', open: 'Menu', close: 'Close menu' },
    heroAlt: 'A doctor reviewing patient records on a tablet',
    teamAlt: 'Two doctors reviewing medical records on a tablet',
    servicesTitle: 'Our services',
    soon: 'Coming soon',
    services: {
      booking: { alt: 'A patient booking an appointment on a phone', name: 'Appointment booking', body: 'Patients book from their phone through the hospital’s link and get a QR ticket. Reception checks them in by scanning it, and doctors see their patient list live.', points: ['Online booking, no app to install', 'QR ticket and instant check-in', 'Dashboards for admins, reception and doctors', 'Windows app for reception'] },
      records: { alt: 'A doctor reviewing an X-ray in his office', name: 'Patient Medical CV System', body: 'A complete record for every patient: visits, diagnoses, prescriptions, history, allergies, lab results and X-ray images, ready for the doctor years later.', points: ['Each clinic’s data on its own server', 'Lab results and images in the clinic’s Google Drive', 'Several doctors per clinic', 'A QR card for the patient'] },
      profile: { alt: 'A smiling doctor holding a clipboard', name: 'Doctor Digital Profile', body: 'A professional page for each doctor at their own link: photo, specialty, a short bio, a call button, social links and a map location.', points: ['Personal link medlink.website/dr/…', 'Verified badge', 'All contact links in one place', 'Easy to share and print on business cards'] },
      erx: { alt: 'A pharmacist checking a prescription on a tablet', name: 'e-Prescriptions & pharmacies', body: 'With the patient’s consent, the doctor sends the prescription to a pharmacy of their choice, where it appears at once. The patient gives their name and the pickup code printed on the prescription, or the pharmacist scans its QR code; the medicines are handed over and the doctor sees it was dispensed.', points: ['A QR code and pickup code on every prescription', 'A dedicated panel for each pharmacy', 'Dispensed in full or in part', 'Sent only with the patient’s consent'] },
      pharmacy: { alt: 'A pharmacist helping a customer', name: 'On-duty pharmacies', body: 'An up-to-date guide to on-duty pharmacies, so patients find the nearest one open now.', points: [] as string[] },
    } as Record<ServiceId, { alt: string; name: string; body: string; points: string[] }>,
    stats: [['5', 'services in one platform'], ['2', 'languages: Arabic and English'], ['24/7', 'online booking, any time'], ['QR', 'tickets and instant check-in']],
    servicesEyebrow: 'The platform', servicesLead: 'Tools designed to work together, from the first booking to the last visit.',
    stepsEyebrow: 'How booking works', stepsTitle: 'From the phone to the doctor’s room in four steps',
    steps: [['The patient books', 'Opens the hospital’s link and picks a doctor and a time, no app needed.'], ['Gets a QR ticket', 'The ticket arrives on their phone with the appointment details.'], ['Checks in', 'Reception scans the ticket and the arrival is recorded at once.'], ['The doctor sees them', 'The patient list appears on the doctor’s screen, live and in order.']],
    ctaTitle: 'Ready to take your healthcare facility further?', ctaBody: 'We set the system up with your team step by step, and stay with you after launch.',
    footServices: 'Services', footContact: 'Contact', footLang: 'Language', credit: 'Photos by Freepik',
    whyEyebrow: 'Trust',
    whyTitle: 'Why MEDLINK',
    why: [
      ['Your data, your accounts', 'Patient records live on the clinic’s own server and Google Drive. One clinic’s data never mixes with another’s.'],
      ['Secure by design', 'Encrypted connections, two-step verification, role-based access and a log of every action.'],
      ['Arabic first', 'Arabic and English interfaces, designed for phones and computers.'],
      ['Hands-on support', 'Our team sets the system up with your clinic or hospital and stays with you.'],
    ],
    contactEyebrow: 'Get started',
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

const ORDER: ServiceId[] = ['booking', 'records', 'profile', 'erx', 'pharmacy'];

export function Arrow() {
  return <svg className="hm-arrow" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>;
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

  const root = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 24);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  // Reveal sections as they scroll into view. Without IntersectionObserver, or with reduced motion, everything shows at once.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const items = Array.from(el.querySelectorAll<HTMLElement>('.rv'));
    if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      items.forEach((x) => x.classList.add('in'));
      return;
    }
    el.classList.add('hm-anim');
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
    items.forEach((x) => io.observe(x));
    return () => io.disconnect();
  }, []);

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
    <div className={'hm' + (scrolled ? ' hm-scrolled' : '')} ref={root}>
      <SiteHeader lang={lang} onLang={onLang} />

      <main>
        <section className="hm-hero">
          <img className="hm-hero-bg" src="/assets/home/hero.webp" alt={t.heroAlt} width={2000} height={1334} fetchPriority="high" />
          <div className="hm-hero-shade" aria-hidden="true" />
          <span className="hm-frame" aria-hidden="true" />
          <div className="hm-wrap hm-hero-in">
            <div className="hm-hero-text">
              <p className="hm-kicker">{t.tag}</p>
              <h1>{t.heroA} <em>{t.heroB}</em></h1>
              <span className="hm-rule" aria-hidden="true" />
              <p className="hm-lead">{t.heroBody}</p>
              <div className="hm-actions">
                <a className="hm-btn hm-btn-gold" href="#contact">{t.heroCta}<Arrow /></a>
                <a className="hm-btn hm-btn-line" href="#services">{t.heroSecondary}</a>
              </div>
            </div>
          </div>
          <div className="hm-wrap">
            <dl className="hm-facts">
              {t.stats.map(([n, l]) => <div key={l}><dt dir="ltr">{n}</dt><dd>{l}</dd></div>)}
            </dl>
          </div>
        </section>

        <section className="hm-section hm-statement">
          <div className="hm-wrap hm-statement-in rv">
            <span className="hm-qmark" aria-hidden="true">“</span>
            <p className="hm-quote">{t.statement}</p>
            <div>
              <p>{t.statementBody}</p>
              <p className="hm-sign" dir="ltr">KHATIB TECHNICAL SOLUTIONS</p>
            </div>
          </div>
        </section>

        <section id="services" className="hm-section hm-services">
          <div className="hm-wrap">
            <div className="hm-head2 rv">
              <p className="hm-eyebrow">{t.servicesEyebrow}</p>
              <h2>{t.servicesTitle}</h2>
              <p className="hm-sub">{t.servicesLead}</p>
            </div>
            <div className="hm-rows">
              {ORDER.map((id, i) => {
                const s = t.services[id];
                const soon = id === 'pharmacy';
                return (
                  <article key={id} id={`svc-${id}`} className={'hm-row rv' + (i % 2 ? ' hm-row-alt' : '') + (soon ? ' hm-soon' : '')}>
                    <div className="hm-row-media">
                      <img src={`/assets/home/${id}.webp`} alt={s.alt} width={1400} height={933} loading="lazy" />
                    </div>
                    <div className="hm-row-text">
                      <p className="hm-row-num"><span dir="ltr">{['I', 'II', 'III', 'IV', 'V'][i]}</span>{soon && <span className="hm-badge">{t.soon}</span>}</p>
                      <h3 dir={id === 'records' ? 'ltr' : undefined}>{s.name}</h3>
                      <p>{s.body}</p>
                      {s.points.length > 0 && <ul>{s.points.map((x) => <li key={x}>{x}</li>)}</ul>}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <section className="hm-section hm-product">
          <div className="hm-wrap hm-product-in">
            <div className="hm-product-media rv">
              <img src="/assets/home/tablet.webp" alt={t.heroAlt} width={1600} height={900} loading="lazy" />
            </div>
            <div className="rv">
              <p className="hm-eyebrow">{t.show.eyebrow}</p>
              <h2>{t.show.title}</h2>
              <p className="hm-sub">{t.show.lead}</p>
              <dl className="hm-roles">
                {t.roles.map(([h, b]) => <div key={h}><dt>{h}</dt><dd>{b}</dd></div>)}
              </dl>
            </div>
          </div>
        </section>

        <section className="hm-section hm-steps-sec">
          <div className="hm-wrap">
            <div className="hm-head2 rv">
              <p className="hm-eyebrow">{t.stepsEyebrow}</p>
              <h2>{t.stepsTitle}</h2>
            </div>
            <ol className="hm-steps">
              {t.steps.map(([h, b], i) => (
                <li key={h} className="rv" style={{ transitionDelay: `${i * 100}ms` }}>
                  <span className="hm-step-n" dir="ltr">{String(i + 1).padStart(2, '0')}</span>
                  <h3>{h}</h3>
                  <p>{b}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="why" className="hm-section hm-why">
          <div className="hm-wrap hm-why-in">
            <div className="rv">
              <p className="hm-eyebrow">{t.whyEyebrow}</p>
              <h2>{t.whyTitle}</h2>
              <div className="hm-why-grid">
                {t.why.map(([h, b], i) => (
                  <div key={h} className="hm-why-item">
                    <span className="hm-why-icon"><WhyIcon i={i} /></span>
                    <h3>{h}</h3>
                    <p>{b}</p>
                  </div>
                ))}
              </div>
            </div>
            <div className="hm-why-media rv">
              <img src="/assets/home/team.webp" alt={t.teamAlt} width={1200} height={800} loading="lazy" />
            </div>
          </div>
        </section>

        <section className="hm-cta-sec">
          <div className="hm-wrap hm-cta rv">
            <h2>{t.ctaTitle}</h2>
            <p>{t.ctaBody}</p>
            <a className="hm-btn hm-btn-gold" href="#contact">{t.heroCta}<Arrow /></a>
          </div>
        </section>

        <section id="contact" className="hm-section hm-contact-sec">
          <div className="hm-wrap hm-contact">
            <div className="hm-contact-side rv">
              <p className="hm-eyebrow">{t.contactEyebrow}</p>
              <h2>{t.contactTitle}</h2>
              <p>{t.contactBody}</p>
              <div className="hm-direct">
                {WHATSAPP && <a className="hm-btn hm-wa" href={`https://wa.me/${WHATSAPP}`} target="_blank" rel="noopener noreferrer">{t.whatsapp}</a>}
                <a className="hm-btn hm-mail" href={`mailto:${EMAIL}`}>{t.email}: <span dir="ltr">{EMAIL}</span></a>
              </div>
            </div>

            <form className="hm-form rv" onSubmit={submit} noValidate>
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
                  <button type="submit" className="hm-btn hm-btn-dark" disabled={state.k === 'sending'}>{state.k === 'sending' ? t.sending : t.send}</button>
                  <p className="hm-hint">{t.privacyNote} <a href="/privacy/">{t.privacy}</a></p>
                </>
              )}
            </form>
          </div>
        </section>
      </main>

      <SiteFooter lang={lang} onLang={onLang} />
    </div>
  );
}

export type SitePage = 'home' | 'team' | 'rx';

type MenuId = 'services' | 'why' | 'team' | 'contact';
const MENUS: MenuId[] = ['services', 'why', 'team', 'contact'];

/** What one of the header's menus holds: on a wide screen it opens under the header when the pointer or focus reaches its link. */
function MenuPanel({ id, lang, base, onPick }: { id: MenuId; lang: HomeLang; base: string; onPick: () => void }) {
  const t = H[lang];
  if (id === 'services') return (
    <div className="hm-wrap hm-mega-in">
      <div className="hm-mega-intro">
        <p className="hm-eyebrow">{t.servicesEyebrow}</p>
        <p className="hm-mega-title">{t.servicesTitle}</p>
        <p>{t.servicesLead}</p>
        <a className="hm-mega-more" href={base + '#services'} onClick={onPick}>{t.menu.services}<Arrow /></a>
      </div>
      <ul className="hm-mega-grid hm-mega-svc">
        {ORDER.map((sid, i) => (
          <li key={sid}>
            <a href={`${base}#svc-${sid}`} onClick={onPick}>
              <img src={`/assets/home/${sid}.webp`} alt="" width={1400} height={933} loading="lazy" />
              <span className="hm-mega-num" dir="ltr">{['I', 'II', 'III', 'IV', 'V'][i]}</span>
              <span className="hm-mega-name"><bdi>{t.services[sid].name}</bdi>{sid === 'pharmacy' && <span className="hm-badge">{t.soon}</span>}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
  if (id === 'why') return (
    <div className="hm-wrap hm-mega-in">
      <div className="hm-mega-intro">
        <p className="hm-eyebrow">{t.whyEyebrow}</p>
        <p className="hm-mega-title">{t.whyTitle}</p>
        <a className="hm-mega-more" href={base + '#why'} onClick={onPick}>{t.menu.why}<Arrow /></a>
      </div>
      <ul className="hm-mega-grid hm-mega-why">
        {t.why.map(([h, b], i) => (
          <li key={h}>
            <a href={base + '#why'} onClick={onPick}>
              <span className="hm-why-icon"><WhyIcon i={i} /></span>
              <span className="hm-mega-name">{h}</span>
              <span className="hm-mega-text">{b}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
  if (id === 'team') return (
    <div className="hm-wrap hm-mega-in">
      <div className="hm-mega-intro">
        <p className="hm-eyebrow">{t.nav.team}</p>
        <p className="hm-mega-title">MEDLINK</p>
        <p>{t.menu.teamLead}</p>
        <a className="hm-mega-more" href="/team" onClick={onPick}>{t.menu.team}<Arrow /></a>
      </div>
      <ul className="hm-mega-grid hm-mega-team">
        {PEOPLE.map((p) => (
          <li key={p.slug}>
            <a href={`/team/${p.slug}`} onClick={onPick}>
              <img src={p.photo} alt="" width={1000} height={1000} loading="lazy" />
              <span className="hm-mega-name">{p[lang].name}</span>
              <span className="hm-mega-text">{p[lang].role}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
  return (
    <div className="hm-wrap hm-mega-in">
      <div className="hm-mega-intro">
        <p className="hm-eyebrow">{t.contactEyebrow}</p>
        <p className="hm-mega-title">{t.contactTitle}</p>
        <p>{t.contactBody}</p>
      </div>
      <ul className="hm-mega-grid hm-mega-contact">
        <li><a href={`mailto:${EMAIL}`} onClick={onPick}><span className="hm-mega-text">{t.email}</span><span className="hm-mega-name" dir="ltr">{EMAIL}</span></a></li>
        {WHATSAPP && <li><a href={`https://wa.me/${WHATSAPP}`} target="_blank" rel="noopener noreferrer" onClick={onPick}><span className="hm-mega-text">{t.whatsapp}</span><span className="hm-mega-name" dir="ltr">+{WHATSAPP}</span></a></li>}
        <li className="hm-mega-demo"><a href={base + '#contact'} onClick={onPick}><span className="hm-mega-text">{t.contactEyebrow}</span><span className="hm-mega-name">{t.heroCta}<Arrow /></span></a></li>
      </ul>
    </div>
  );
}

/**
 * The site's header, shared by the home page, /team and the prescription check. On a wide screen each section link
 * opens its menu under the header; on a narrow one a menu button lists the same links. The language switch is in the footer.
 * On pages other than the home page the section links go back to the home page.
 */
export function SiteHeader({ lang, page = 'home' }: { lang: HomeLang; onLang?: (l: HomeLang) => void; page?: SitePage }) {
  const t = H[lang];
  const base = page === 'home' ? '' : '/';
  const [open, setOpen] = useState<MenuId | null>(null);
  const [drawer, setDrawer] = useState(false);
  const timer = useRef<number>();
  const close = () => { window.clearTimeout(timer.current); setOpen(null); setDrawer(false); };
  const enter = (id: MenuId) => { window.clearTimeout(timer.current); setOpen(id); };
  const leave = () => { window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setOpen(null), 140); };
  useEffect(() => {
    if (!open && !drawer) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [open, drawer]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const href: Record<MenuId, string> = { services: base + '#services', why: base + '#why', team: '/team', contact: base + '#contact' };
  return (
    <>
  <div className="hm-util">
    <div className="hm-wrap hm-util-in">
      <span dir="ltr">MEDLINK <i aria-hidden="true">◆</i> KHATIB TECHNICAL SOLUTIONS</span>
      <a href={base + '#contact'}>{t.nav.contact}</a>
    </div>
  </div>
  <header className={'hm-head' + (open ? ' hm-head-open' : '')}>
    <div className="hm-wrap hm-head-in">
      <a href="/" aria-label="MEDLINK" className="hm-brand"><img src="/assets/medlink-logo.svg" alt="MEDLINK" className="hm-logo" /></a>
      <nav className="hm-nav" aria-label={t.servicesTitle}>
        {MENUS.map((id) => (
          <div key={id} className={'hm-nav-item' + (open === id ? ' on' : '')} onMouseEnter={() => enter(id)} onMouseLeave={leave}
            onFocus={() => enter(id)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) leave(); }}>
            <a href={href[id]} aria-current={id === 'team' && page === 'team' ? 'page' : undefined} onClick={close}>
              {t.nav[id]}<svg className="hm-caret" viewBox="0 0 10 6" width="9" height="6" aria-hidden="true"><path d="m1 1 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>
            </a>
            <div className="hm-mega" hidden={open !== id}>
              <MenuPanel id={id} lang={lang} base={base} onPick={close} />
            </div>
          </div>
        ))}
      </nav>
      <a className="hm-head-cta" href={base + '#contact'}>{t.heroCta}</a>
      <button type="button" className="hm-burger" aria-expanded={drawer} aria-controls="hm-drawer" aria-label={drawer ? t.menu.close : t.menu.open} onClick={() => setDrawer(!drawer)}>
        <span aria-hidden="true" /><span aria-hidden="true" /><span aria-hidden="true" />
      </button>
    </div>
    {drawer && (
      <nav id="hm-drawer" className="hm-drawer" aria-label={t.servicesTitle}>
        <div className="hm-wrap">
          <div className="hm-drawer-group">
            <a className="hm-drawer-head" href={href.services} onClick={close}>{t.nav.services}</a>
            {ORDER.map((sid) => <a key={sid} href={`${base}#svc-${sid}`} onClick={close}><bdi>{t.services[sid].name}</bdi></a>)}
          </div>
          <div className="hm-drawer-group">
            <a className="hm-drawer-head" href={href.why} onClick={close}>{t.nav.why}</a>
          </div>
          <div className="hm-drawer-group">
            <a className="hm-drawer-head" href="/team" onClick={close}>{t.nav.team}</a>
            {PEOPLE.map((p) => <a key={p.slug} href={`/team/${p.slug}`} onClick={close}>{p[lang].name}<small>{p[lang].role}</small></a>)}
          </div>
          <div className="hm-drawer-group">
            <a className="hm-drawer-head" href={href.contact} onClick={close}>{t.nav.contact}</a>
            <a href={`mailto:${EMAIL}`} dir="ltr" onClick={close}>{EMAIL}</a>
            {WHATSAPP && <a href={`https://wa.me/${WHATSAPP}`} target="_blank" rel="noopener noreferrer" onClick={close}>{t.whatsapp}</a>}
          </div>
          <a className="hm-btn hm-btn-gold hm-drawer-cta" href={href.contact} onClick={close}>{t.heroCta}<Arrow /></a>
        </div>
      </nav>
    )}
  </header>
    </>
  );
}

export function SiteFooter({ lang, onLang, page = 'home' }: { lang: HomeLang; onLang: (l: HomeLang) => void; page?: SitePage }) {
  const t = H[lang];
  const base = page === 'home' ? '' : '/';
  return (
  <footer className="hm-foot">
    <div className="hm-wrap">
      <div className="hm-foot-top">
        <div className="hm-foot-brand">
          <span className="hm-foot-logo"><img src="/assets/medlink-logo.svg" alt="MEDLINK" /></span>
          <p>{t.heroTitle}</p>
        </div>
        <div>
          <h4>{t.footServices}</h4>
          <ul>{ORDER.map((id) => <li key={id}><a href={base + '#services'} dir={id === 'records' ? 'ltr' : undefined}>{t.services[id].name}</a></li>)}</ul>
        </div>
        <div>
          <h4>{t.footContact}</h4>
          <ul>
            <li><a href={`mailto:${EMAIL}`} dir="ltr">{EMAIL}</a></li>
            {WHATSAPP && <li><a href={`https://wa.me/${WHATSAPP}`} target="_blank" rel="noopener noreferrer">{t.whatsapp}</a></li>}
            <li><a href="/team">{t.nav.team}</a></li>
            <li><a href="/privacy/">{t.privacy}</a></li>
          </ul>
        </div>
        <div>
          <h4>{t.footLang}</h4>
          <div className="hm-foot-lang" role="group" aria-label="Language">
            <button type="button" lang="ar" aria-pressed={lang === 'ar'} onClick={() => { onLang('ar'); window.scrollTo(0, 0); }}>العربية</button>
            <button type="button" lang="en" aria-pressed={lang === 'en'} onClick={() => { onLang('en'); window.scrollTo(0, 0); }}>English</button>
          </div>
        </div>
      </div>
      <p className="hm-wordmark" aria-hidden="true">MEDLINK</p>
      <div className="hm-foot-bottom">
        <img src="/assets/khatib-logo.svg" alt="KHATIB TECHNICAL SOLUTIONS" className="hm-khatib" />
        <a className="hm-credit" href="https://www.freepik.com" target="_blank" rel="noopener noreferrer">{t.credit}</a>
        <span dir="ltr">{t.footer}</span>
      </div>
    </div>
  </footer>
  );
}

/** The visitor's language for the site: their saved choice (Turkish shows English), saved again when changed. */
export function useSiteLang(): [HomeLang, (l: HomeLang) => void] {
  const [lang, setLang] = useState<HomeLang>(() => (loadLang() === 'ar' ? 'ar' : 'en'));
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    saveLang(lang);
  }, [lang]);
  return [lang, setLang];
}

export function HomeRoot() {
  const [lang, setLang] = useSiteLang();
  return <Home lang={lang} onLang={setLang} />;
}
