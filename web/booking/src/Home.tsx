import { useEffect, useRef, useState } from 'react';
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
    heroA: 'منصة رقمية متكاملة', heroB: 'للمستشفيات والعيادات والأطباء',
    show: {
      eyebrow: 'المنتج', title: 'كل ما يحدث في منشأتك، على شاشة واحدة', lead: 'لوحة للإدارة والاستقبال والطبيب، وصفحة حجز أنيقة للمريض على هاتفه.',
      caption: 'صورة توضيحية للوحة التحكم وصفحة الحجز.',
      nav: ['لوحة اليوم', 'المواعيد', 'الأطباء', 'التقارير', 'الإعدادات'],
      today: 'مواعيد اليوم', kpis: [['48', 'موعدًا اليوم'], ['31', 'حضروا'], ['9', 'في الانتظار'], ['6', 'أطباء متاحون']],
      cols: ['التذكرة', 'الوقت', 'العيادة', 'الحالة'],
      rows: [['A-031', '09:30', 'الباطنية', 'in'], ['A-032', '09:45', 'الأطفال', 'wait'], ['B-014', '10:00', 'العظام', 'in'], ['A-033', '10:15', 'الباطنية', 'booked'], ['C-007', '10:30', 'الجلدية', 'wait']],
      states: { in: 'حضر', wait: 'في الانتظار', booked: 'محجوز' } as Record<string, string>,
      phoneTitle: 'احجز موعدك', phoneDept: 'العيادة', depts: ['الباطنية', 'الأطفال', 'العظام'], phoneTime: 'الوقت المتاح',
      slots: ['09:30', '10:00', '10:30', '11:00', '11:30', '12:00'], phoneBtn: 'تأكيد الحجز',
    },
    heroBody: 'مواعيد بلا انتظار، وملف طبي كامل لكل مريض، وحضور رقمي احترافي للطبيب. كل ذلك في منصة واحدة.',
    heroCta: 'اطلب عرضًا تجريبيًا', heroSecondary: 'تعرّف على الخدمات',
    nav: { services: 'الخدمات', why: 'لماذا نحن', contact: 'تواصل معنا' },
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
    stats: [['4', 'خدمات في منصة واحدة'], ['2', 'لغتان: العربية والإنجليزية'], ['24/7', 'حجز إلكتروني في أي وقت'], ['QR', 'تذكرة وتسجيل حضور فوري']],
    servicesEyebrow: 'المنصة', servicesLead: 'أدوات صُممت لتعمل معًا، من أول حجز إلى آخر زيارة.',
    stepsEyebrow: 'كيف يعمل الحجز', stepsTitle: 'من الهاتف إلى غرفة الطبيب في أربع خطوات',
    steps: [['يحجز المريض', 'يفتح رابط المستشفى ويختار الطبيب والموعد، دون تطبيق.'], ['يستلم تذكرة QR', 'تصل التذكرة إلى هاتفه مع تفاصيل الموعد.'], ['يُسجَّل الحضور', 'يمسح الاستقبال التذكرة فيُسجَّل وصوله فورًا.'], ['يراه الطبيب', 'تظهر قائمة المرضى للطبيب مباشرة وبالترتيب.']],
    marquee: ['حجز إلكتروني', 'تذكرة QR', 'ملف طبي كامل', 'Google Drive', 'تحقق بخطوتين', 'صلاحيات حسب الدور', 'العربية والإنجليزية', 'برنامج Windows', 'صفحة الطبيب الرقمية'],
    ticket: { label: 'تذكرة موعد', no: 'A-014', time: '10:30', state: 'تم تسجيل الحضور' },
    verified: 'طبيب موثّق', verifiedSub: 'Digital Profile',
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
    show: {
      eyebrow: 'The product', title: 'Everything in your facility, on one screen', lead: 'Dashboards for admins, reception and doctors, and an elegant booking page on the patient’s phone.',
      caption: 'An illustration of the dashboard and the booking page.',
      nav: ['Today', 'Appointments', 'Doctors', 'Reports', 'Settings'],
      today: 'Today’s appointments', kpis: [['48', 'booked today'], ['31', 'checked in'], ['9', 'waiting'], ['6', 'doctors on duty']],
      cols: ['Ticket', 'Time', 'Clinic', 'Status'],
      rows: [['A-031', '09:30', 'Internal medicine', 'in'], ['A-032', '09:45', 'Paediatrics', 'wait'], ['B-014', '10:00', 'Orthopaedics', 'in'], ['A-033', '10:15', 'Internal medicine', 'booked'], ['C-007', '10:30', 'Dermatology', 'wait']],
      states: { in: 'Checked in', wait: 'Waiting', booked: 'Booked' } as Record<string, string>,
      phoneTitle: 'Book your visit', phoneDept: 'Clinic', depts: ['Internal', 'Paediatrics', 'Ortho'], phoneTime: 'Available times',
      slots: ['09:30', '10:00', '10:30', '11:00', '11:30', '12:00'], phoneBtn: 'Confirm booking',
    },
    heroBody: 'Appointments without the wait, a complete medical record for every patient, and a professional online presence for every doctor, all in one platform.',
    heroCta: 'Request a demo', heroSecondary: 'Explore our services',
    nav: { services: 'Services', why: 'Why us', contact: 'Contact' },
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
    stats: [['4', 'services in one platform'], ['2', 'languages: Arabic and English'], ['24/7', 'online booking, any time'], ['QR', 'tickets and instant check-in']],
    servicesEyebrow: 'The platform', servicesLead: 'Tools designed to work together, from the first booking to the last visit.',
    stepsEyebrow: 'How booking works', stepsTitle: 'From the phone to the doctor’s room in four steps',
    steps: [['The patient books', 'Opens the hospital’s link and picks a doctor and a time, no app needed.'], ['Gets a QR ticket', 'The ticket arrives on their phone with the appointment details.'], ['Checks in', 'Reception scans the ticket and the arrival is recorded at once.'], ['The doctor sees them', 'The patient list appears on the doctor’s screen, live and in order.']],
    marquee: ['Online booking', 'QR tickets', 'Complete medical records', 'Google Drive', 'Two-step verification', 'Role-based access', 'Arabic & English', 'Windows app', 'Doctor digital profile'],
    ticket: { label: 'Appointment ticket', no: 'A-014', time: '10:30', state: 'Checked in' },
    verified: 'Verified doctor', verifiedSub: 'Digital Profile',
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

const ORDER: ServiceId[] = ['booking', 'records', 'profile', 'pharmacy'];

/** Counts a whole number up from 0 once on load; anything else (24/7, QR) is shown as is. */
function Count({ v }: { v: string }) {
  const n = /^\d+$/.test(v) ? Number(v) : null;
  const [x, setX] = useState(n === null ? v : '0');
  useEffect(() => {
    if (n === null || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setX(v); return; }
    let raf = 0; const t0 = performance.now();
    const step = (t: number) => { const k = Math.min(1, (t - t0) / 1400); setX(String(Math.round(n * (1 - Math.pow(1 - k, 3))))); if (k < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [n, v]);
  return <>{x}</>;
}

function Arrow() {
  return <svg className="hm-arrow" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>;
}

/** A decorative QR-style pattern for the sample ticket in the hero; it encodes nothing. */
function Qr() {
  const n = 21;
  const cells: string[] = [];
  const finder = (x: number, y: number) => x < 7 && y < 7 || x >= n - 7 && y < 7 || x < 7 && y >= n - 7;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (finder(x, y)) continue;
    if (((x * 7 + y * 13 + x * y) % 5) < 2) cells.push(`M${x} ${y}h1v1h-1z`);
  }
  const ring = (x: number, y: number) => `M${x} ${y}h7v7h-7zM${x + 1} ${y + 1}v5h5v-5z M${x + 2} ${y + 2}h3v3h-3z`;
  return <svg className="hm-qr" viewBox={`-1 -1 ${n + 2} ${n + 2}`} aria-hidden="true"><path fillRule="evenodd" d={ring(0, 0) + ring(n - 7, 0) + ring(0, n - 7) + cells.join('')} /></svg>;
}

function Seal() {
  return <svg className="hm-seal" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 1.5l2.6 2 3.2-.4 1.2 3 3 1.2-.4 3.2 2 2.6-2 2.6.4 3.2-3 1.2-1.2 3-3.2-.4-2.6 2-2.6-2-3.2.4-1.2-3-3-1.2.4-3.2-2-2.6 2-2.6-.4-3.2 3-1.2 1.2-3 3.2.4z" /><path d="M7.5 12.3l3 3 6-6.3" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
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
  const spot = (e: React.MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`);
  };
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
      <header className="hm-head">
        <div className="hm-wrap hm-head-in">
          <a href="/" aria-label="MEDLINK" className="hm-brand"><img src="/assets/medlink-logo.svg" alt="MEDLINK" className="hm-logo" /></a>
          <nav className="hm-nav" aria-label={t.servicesTitle}>
            <a href="#services">{t.nav.services}</a>
            <a href="#why">{t.nav.why}</a>
            <a href="#contact">{t.nav.contact}</a>
          </nav>
          <div className="langs" role="group" aria-label="Language">
            <button type="button" lang="ar" aria-pressed={lang === 'ar'} onClick={() => onLang('ar')}>عربي</button>
            <button type="button" lang="en" aria-pressed={lang === 'en'} onClick={() => onLang('en')}>EN</button>
          </div>
          <a className="hm-head-cta" href="#contact">{t.heroCta}</a>
        </div>
      </header>

      <main>
        <section className="hm-hero">
          <div className="hm-aurora" aria-hidden="true"><span /><span /><span /></div>
          <div className="hm-grid-lines" aria-hidden="true" />
          <div className="hm-wrap hm-hero-in">
            <div className="hm-hero-text">
              <p className="hm-tag"><span className="hm-dot" aria-hidden="true" />{t.tag}</p>
              <h1>{t.heroA} <em>{t.heroB}</em></h1>
              <p className="hm-lead">{t.heroBody}</p>
              <div className="hm-actions">
                <a className="hm-btn hm-btn-gold" href="#contact">{t.heroCta}<Arrow /></a>
                <a className="hm-btn hm-btn-ghost" href="#services">{t.heroSecondary}</a>
              </div>
            </div>
            <div className="hm-visual">
              <div className="hm-arch">
                <img src="/assets/home/hero.webp" alt={t.heroAlt} width={1600} height={1067} fetchPriority="high" />
              </div>
              <div className="hm-ticket" aria-hidden="true">
                <div className="hm-ticket-top"><span>{t.ticket.label}</span><b dir="ltr">{t.ticket.no}</b></div>
                <div className="hm-ticket-mid"><Qr /><div><small>MEDLINK</small><strong dir="ltr">{t.ticket.time}</strong></div></div>
                <div className="hm-ticket-state"><span className="hm-ok-dot" />{t.ticket.state}</div>
              </div>
              <div className="hm-verified" aria-hidden="true">
                <img src="/assets/home/profile.webp" alt="" width={1000} height={667} />
                <div><strong>{t.verified}<Seal /></strong><small dir="ltr">{t.verifiedSub}</small></div>
              </div>
            </div>
          </div>
          <div className="hm-wrap">
            <dl className="hm-stats">
              {t.stats.map(([n, l]) => <div key={l}><dt dir="ltr"><Count v={n} /></dt><dd>{l}</dd></div>)}
            </dl>
          </div>
        </section>

        <div className="hm-marquee" aria-label={t.servicesTitle}>
          <div className="hm-marquee-track">
            {[0, 1].map((k) => (
              <ul key={k} aria-hidden={k === 1 ? true : undefined}>
                {t.marquee.map((m) => <li key={m}><span className="hm-star" aria-hidden="true">✦</span>{m}</li>)}
              </ul>
            ))}
          </div>
        </div>

        <section id="services" className="hm-section">
          <div className="hm-wrap">
            <div className="hm-head2 rv">
              <p className="hm-eyebrow">{t.servicesEyebrow}</p>
              <h2>{t.servicesTitle}</h2>
              <p className="hm-sub">{t.servicesLead}</p>
            </div>
            <div className="hm-bento">
              {ORDER.map((id, i) => {
                const s = t.services[id];
                const soon = id === 'pharmacy';
                return (
                  <article key={id} className={'hm-tile rv hm-tile-' + id + (soon ? ' hm-soon' : '')} style={{ transitionDelay: `${(i % 2) * 90}ms` }} onMouseMove={spot}>
                    <img src={`/assets/home/${id}.webp`} alt={s.alt} width={1000} height={667} loading="lazy" />
                    <div className="hm-tile-body">
                      <div className="hm-tile-top">
                        <span className="hm-num" dir="ltr">0{i + 1}</span>
                        {soon && <span className="hm-badge">{t.soon}</span>}
                      </div>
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

        <section className="hm-section hm-show">
          <div className="hm-wrap">
            <div className="hm-head2 rv">
              <p className="hm-eyebrow">{t.show.eyebrow}</p>
              <h2>{t.show.title}</h2>
              <p className="hm-sub">{t.show.lead}</p>
            </div>
            <figure className="hm-stage rv">
              <div className="hm-laptop" aria-hidden="true">
                <div className="hm-win-bar"><i /><i /><i /><span dir="ltr">admin.medlink.website</span></div>
                <div className="hm-app">
                  <aside className="hm-app-side">
                    <img src="/assets/medlink-logo.svg" alt="" />
                    {t.show.nav.map((x, i) => <span key={x} className={i === 0 ? 'on' : undefined}>{x}</span>)}
                  </aside>
                  <div className="hm-app-main">
                    <div className="hm-app-head"><b>{t.show.today}</b><span dir="ltr">10 Dec 2026</span></div>
                    <div className="hm-kpis">{t.show.kpis.map(([n, l]) => <div key={l}><strong dir="ltr">{n}</strong><small>{l}</small></div>)}</div>
                    <div className="hm-chart">{[38, 52, 46, 70, 64, 82, 58, 90, 74, 66, 88, 96].map((h, i) => <span key={i} style={{ height: h + '%' }} />)}</div>
                    <table className="hm-tbl">
                      <thead><tr>{t.show.cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
                      <tbody>{t.show.rows.map(([a, b, c, d]) => <tr key={a}><td dir="ltr">{a}</td><td dir="ltr">{b}</td><td>{c}</td><td><span className={'hm-pill hm-pill-' + d}>{t.show.states[d]}</span></td></tr>)}</tbody>
                    </table>
                  </div>
                </div>
              </div>
              <div className="hm-phone" aria-hidden="true">
                <div className="hm-phone-notch" />
                <div className="hm-phone-screen">
                  <img src="/assets/medlink-logo.svg" alt="" className="hm-phone-logo" />
                  <b>{t.show.phoneTitle}</b>
                  <small>{t.show.phoneDept}</small>
                  <div className="hm-chips2">{t.show.depts.map((d, i) => <span key={d} className={i === 0 ? 'on' : undefined}>{d}</span>)}</div>
                  <small>{t.show.phoneTime}</small>
                  <div className="hm-slots">{t.show.slots.map((x, i) => <span key={x} dir="ltr" className={i === 2 ? 'on' : undefined}>{x}</span>)}</div>
                  <span className="hm-phone-btn">{t.show.phoneBtn}</span>
                </div>
              </div>
              <figcaption className="hm-sr">{t.show.caption}</figcaption>
            </figure>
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
                <li key={h} className="rv" style={{ transitionDelay: `${i * 110}ms` }}>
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
            <div className="hm-why-media rv">
              <img src="/assets/home/team.webp" alt={t.teamAlt} width={1200} height={800} loading="lazy" />
            </div>
            <div>
              <div className="rv">
                <p className="hm-eyebrow">{t.whyEyebrow}</p>
                <h2>{t.whyTitle}</h2>
              </div>
              <div className="hm-why-grid">
                {t.why.map(([h, b], i) => (
                  <div key={h} className="hm-why-item rv" style={{ transitionDelay: `${i * 80}ms` }}>
                    <span className="hm-why-icon"><WhyIcon i={i} /></span>
                    <h3>{h}</h3>
                    <p>{b}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="hm-cta-sec">
          <div className="hm-wrap">
            <div className="hm-cta rv">
              <h2>{t.ctaTitle}</h2>
              <p>{t.ctaBody}</p>
              <a className="hm-btn hm-btn-gold" href="#contact">{t.heroCta}<Arrow /></a>
            </div>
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

      <footer className="hm-foot">
        <div className="hm-wrap">
          <div className="hm-foot-top">
            <div className="hm-foot-brand">
              <span className="hm-foot-logo"><img src="/assets/medlink-logo.svg" alt="MEDLINK" /></span>
              <p>{t.heroTitle}</p>
            </div>
            <div>
              <h4>{t.footServices}</h4>
              <ul>{ORDER.map((id) => <li key={id}><a href="#services" dir={id === 'records' ? 'ltr' : undefined}>{t.services[id].name}</a></li>)}</ul>
            </div>
            <div>
              <h4>{t.footContact}</h4>
              <ul>
                <li><a href={`mailto:${EMAIL}`} dir="ltr">{EMAIL}</a></li>
                {WHATSAPP && <li><a href={`https://wa.me/${WHATSAPP}`} target="_blank" rel="noopener noreferrer">{t.whatsapp}</a></li>}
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
