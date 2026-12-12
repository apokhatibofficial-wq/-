import { useEffect, useRef, useState } from 'react';
import { Arrow, SiteFooter, SiteHeader, useSiteLang, type HomeLang } from './Home';
import './home.css';
import './team.css';

// medlink.website/team: the people behind MEDLINK, in the home page's visual identity.
const T = {
  ar: {
    title: 'عبدالرحمن الخطيب (Abdulrahman Khatib) — مؤسس MEDLINK ومديرها التنفيذي',
    eyebrow: 'الفريق',
    heroA: 'العقول التي',
    heroB: 'تبني MEDLINK',
    lead: 'خلف كل موعد يُحجز بسلاسة، وكل ملف طبي يُفتح في ثانية، فريق يؤمن أن التقنية الصحية يجب أن تكون دقيقة وآمنة وعربية في روحها.',
    founderEyebrow: 'المؤسس',
    name: 'عبدالرحمن الخطيب',
    role: 'المؤسس والمدير التنفيذي',
    photoAlt: 'عبدالرحمن الخطيب (Abdulrahman Khatib)، مؤسس MEDLINK ومديرها التنفيذي',
    quote: 'التقنية الجيدة لا تُرى. تراها فقط في مريض لم ينتظر، وطبيب وجد ما يحتاجه في لحظته.',
    bio: [
      'عبدالرحمن الخطيب مبرمج ورائد أعمال تقني، أسّس MEDLINK برؤية واضحة: أن يحصل القطاع الصحي في منطقتنا على أدوات رقمية بالمستوى العالمي نفسه، مصممة بالعربية أولًا ومبنية على أعلى معايير الأمان.',
      'يجمع بين عمق المبرمج الذي يكتب الأنظمة بنفسه ويعرف تفاصيلها سطرًا سطرًا، ورؤية المدير التنفيذي الذي يقود عدة مشاريع متخصصة في الحلول التقنية، من الفكرة والتصميم إلى الإطلاق والتشغيل والتطوير المستمر.',
      'يؤمن أن الثقة في الأنظمة الصحية تُبنى بالتفاصيل: صلاحيات دقيقة، وبيانات محمية، وواجهات يفهمها الطبيب وموظف الاستقبال والمريض من النظرة الأولى. ولهذا يشرف بنفسه على كل منتج يحمل اسم MEDLINK قبل أن يصل إلى أي منشأة.',
    ],
    expertiseTitle: 'مجالات الخبرة',
    expertise: [
      'هندسة البرمجيات وبناء المنصات الرقمية',
      'الأنظمة السحابية وقواعد البيانات',
      'أمن المعلومات وحماية خصوصية المرضى',
      'قيادة المشاريع التقنية والتحول الرقمي',
    ],
    valuesEyebrow: 'ما نلتزم به',
    valuesTitle: 'مبادئ تقود كل سطر نكتبه',
    values: [
      ['الأمان أولًا', 'بيانات المرضى أمانة. نصمم كل نظام على أن يرى كل مستخدم ما يحتاجه فقط، وأن يبقى كل إجراء مسجلًا وقابلًا للمراجعة.'],
      ['العربية أولًا', 'نبني منتجاتنا للغة العربية من البداية، لا كترجمة لاحقة، مع دعم كامل للإنجليزية لمن يحتاجها.'],
      ['الإتقان في التفاصيل', 'من سرعة الصفحة إلى وضوح الوصفة المطبوعة، نعامل كل تفصيل صغير كأنه الانطباع الأول عن المنشأة الصحية.'],
    ] as [string, string][],
    ctaTitle: 'لنبنِ معًا مستقبل منشأتك الصحية',
    ctaBody: 'حدّثنا عن مستشفاك أو عيادتك، وسيتواصل معك فريقنا لاقتراح الحل الأنسب.',
    cta: 'تواصل معنا',
  },
  en: {
    title: 'Abdulrahman Khatib — Founder & CEO of MEDLINK | عبدالرحمن الخطيب',
    eyebrow: 'Our team',
    heroA: 'The minds',
    heroB: 'behind MEDLINK',
    lead: 'Behind every appointment booked without friction, and every medical record opened in a second, is a team that believes healthcare technology must be precise, secure and built for the people who use it.',
    founderEyebrow: 'Founder',
    name: 'Abdulrahman Khatib',
    role: 'Founder & Chief Executive Officer',
    photoAlt: 'Abdulrahman Khatib (عبدالرحمن الخطيب), founder and CEO of MEDLINK',
    quote: 'Good technology is invisible. You only see it in a patient who did not wait, and a doctor who found what they needed the moment they needed it.',
    bio: [
      'Abdulrahman Khatib is a software engineer and technology entrepreneur. He founded MEDLINK with a clear vision: to give healthcare in our region digital tools of world-class quality, designed Arabic-first and built on the highest security standards.',
      'He combines the depth of an engineer who writes the systems himself and knows them line by line with the perspective of a chief executive leading several ventures specialised in technology solutions, from idea and design to launch, operation and continuous improvement.',
      'He believes trust in healthcare systems is built in the details: precise permissions, protected data, and interfaces that a doctor, a receptionist and a patient understand at first glance. That is why he personally oversees every product that carries the MEDLINK name before it reaches a single facility.',
    ],
    expertiseTitle: 'Areas of expertise',
    expertise: [
      'Software engineering and digital platforms',
      'Cloud systems and databases',
      'Information security and patient privacy',
      'Technology leadership and digital transformation',
    ],
    valuesEyebrow: 'What we stand for',
    valuesTitle: 'Principles behind every line we write',
    values: [
      ['Security first', 'Patient data is a trust. Every system we design shows each user only what they need, and keeps every action recorded and reviewable.'],
      ['Arabic first', 'Our products are built for Arabic from day one, not translated afterwards, with full English support for those who need it.'],
      ['Craft in the details', 'From page speed to the clarity of a printed prescription, we treat every small detail as the first impression of a healthcare facility.'],
    ] as [string, string][],
    ctaTitle: 'Let’s build the future of your facility together',
    ctaBody: 'Tell us about your hospital or clinic, and our team will get back to you with the right solution.',
    cta: 'Contact us',
  },
} satisfies Record<HomeLang, unknown>;

export function TeamPage({ lang, onLang }: { lang: HomeLang; onLang: (l: HomeLang) => void }) {
  const t = T[lang];
  useEffect(() => { document.title = t.title; }, [t.title]);

  const root = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 24);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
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

  return (
    <div className={'hm' + (scrolled ? ' hm-scrolled' : '')} ref={root}>
      <SiteHeader lang={lang} onLang={onLang} page="team" />

      <main>
        <section className="tm-hero">
          <span className="hm-frame" aria-hidden="true" />
          <div className="hm-wrap tm-hero-in">
            <p className="hm-kicker">{t.eyebrow}</p>
            <p className="tm-title">{t.heroA} <em>{t.heroB}</em></p>
            <span className="hm-rule" aria-hidden="true" />
            <p className="hm-lead">{t.lead}</p>
          </div>
        </section>

        <section className="hm-section tm-founder-sec">
          <div className="hm-wrap tm-founder">
            <figure className="tm-portrait rv">
              <img src="/assets/team/abdulrahman-khatib.webp" alt={t.photoAlt} width={1000} height={1000} />
              <figcaption>
                <span className="tm-cap-name">{t.name}</span>
                <span className="tm-cap-role">{t.role}</span>
              </figcaption>
            </figure>
            <div className="tm-bio rv">
              <p className="hm-eyebrow">{t.founderEyebrow}</p>
              <h1 className="tm-name">{t.name}</h1>
              <p className="tm-alt-name" lang={lang === 'ar' ? 'en' : 'ar'} dir={lang === 'ar' ? 'ltr' : 'rtl'}>{lang === 'ar' ? 'Abdulrahman Khatib' : 'عبدالرحمن الخطيب'}</p>
              <p className="tm-role">{t.role}</p>
              <blockquote className="tm-quote">{t.quote}</blockquote>
              {t.bio.map((p) => <p key={p} className="tm-p">{p}</p>)}
              <h3 className="tm-exp-title">{t.expertiseTitle}</h3>
              <ul className="tm-exp">{t.expertise.map((x) => <li key={x}>{x}</li>)}</ul>
            </div>
          </div>
        </section>

        <section className="hm-section tm-values-sec">
          <div className="hm-wrap">
            <div className="hm-head2 rv">
              <p className="hm-eyebrow">{t.valuesEyebrow}</p>
              <h2>{t.valuesTitle}</h2>
            </div>
            <ol className="tm-values rv">
              {t.values.map(([h, p], i) => (
                <li key={h}>
                  <span className="tm-num" dir="ltr">{['I', 'II', 'III'][i]}</span>
                  <h3>{h}</h3>
                  <p>{p}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="hm-cta-sec">
          <div className="hm-wrap hm-cta rv">
            <h2>{t.ctaTitle}</h2>
            <p>{t.ctaBody}</p>
            <a className="hm-btn hm-btn-gold" href="/#contact">{t.cta}<Arrow /></a>
          </div>
        </section>
      </main>

      <SiteFooter lang={lang} onLang={onLang} page="team" />
    </div>
  );
}

export function TeamRoot() {
  const [lang, setLang] = useSiteLang();
  return <TeamPage lang={lang} onLang={setLang} />;
}
