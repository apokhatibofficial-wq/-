import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { Arrow, SiteFooter, SiteHeader, useSiteLang, type HomeLang } from './Home';
import './home.css';
import './team.css';

// medlink.website/team: the founder's profile, in the home page's visual identity.
// The founder's name is the page's only h1 (search engines read it as the subject of the page).
const T = {
  ar: {
    title: 'عبدالرحمن الخطيب (Abdulrahman Khatib) — مؤسس MEDLINK ومديرها التنفيذي',
    kicker: 'الفريق — المؤسس',
    name: 'عبدالرحمن الخطيب',
    altName: 'Abdulrahman Khatib',
    role: 'المؤسس والمدير التنفيذي',
    lead: 'مبرمج ورائد أعمال تقني يقود عدة مشاريع متخصصة في الحلول التقنية، ويبني MEDLINK ليمنح القطاع الصحي أدوات رقمية بمستوى عالمي.',
    story: 'اقرأ القصة',
    contact: 'تواصل معنا',
    facts: [['المنصب', 'المؤسس والمدير التنفيذي'], ['التخصص', 'هندسة البرمجيات والحلول التقنية'], ['المجال', 'التقنية الصحية والتحول الرقمي']] as [string, string][],
    photoAlt: 'عبدالرحمن الخطيب (Abdulrahman Khatib)، مؤسس MEDLINK ومديرها التنفيذي',
    vertical: 'FOUNDER · CEO · MEDLINK',
    ticker: ['هندسة البرمجيات', 'المنصات الرقمية', 'الأنظمة السحابية', 'قواعد البيانات', 'أمن المعلومات', 'خصوصية المرضى', 'قيادة المشاريع', 'التحول الرقمي'],
    quote: 'التقنية الجيدة لا تُرى. تراها فقط في مريض لم ينتظر، وطبيب وجد ما يحتاجه في لحظته.',
    storyEyebrow: 'القصة',
    storyTitle: 'مبرمج يقود، وقائد يبرمج',
    chapters: [
      ['الرؤية', 'عبدالرحمن الخطيب مبرمج ورائد أعمال تقني، أسّس MEDLINK برؤية واضحة: أن يحصل القطاع الصحي في منطقتنا على أدوات رقمية بالمستوى العالمي نفسه، مصممة بالعربية أولًا ومبنية على أعلى معايير الأمان.'],
      ['المنهج', 'يجمع بين عمق المبرمج الذي يكتب الأنظمة بنفسه ويعرف تفاصيلها سطرًا سطرًا، ورؤية المدير التنفيذي الذي يقود عدة مشاريع متخصصة في الحلول التقنية، من الفكرة والتصميم إلى الإطلاق والتشغيل والتطوير المستمر.'],
      ['الثقة', 'يؤمن أن الثقة في الأنظمة الصحية تُبنى بالتفاصيل: صلاحيات دقيقة، وبيانات محمية، وواجهات يفهمها الطبيب وموظف الاستقبال والمريض من النظرة الأولى. ولهذا يشرف بنفسه على كل منتج يحمل اسم MEDLINK قبل أن يصل إلى أي منشأة.'],
    ] as [string, string][],
    expEyebrow: 'مجالات الخبرة',
    expTitle: 'خبرة تمتد من السطر الأول إلى قرار الإدارة',
    expertise: [
      ['هندسة البرمجيات', 'بناء منصات رقمية متكاملة، من تصميم البنية إلى كتابة الكود وإطلاقه.'],
      ['الأنظمة السحابية وقواعد البيانات', 'أنظمة تعمل على مدار الساعة، وبيانات منظمة يمكن الاعتماد عليها.'],
      ['أمن المعلومات', 'حماية خصوصية المرضى بالصلاحيات الدقيقة وتسجيل كل إجراء.'],
      ['قيادة المشاريع التقنية', 'قيادة عدة مشاريع في الحلول التقنية وتحويل الأفكار إلى منتجات.'],
    ] as [string, string][],
    partnerEyebrow: 'فريق القيادة',
    partner: {
      name: 'حسين محمد عز الدين',
      altName: 'Hussein Ez Alden',
      role: 'المدير التسويقي والشريك',
      photoAlt: 'حسين محمد عز الدين (Hussein Ez Alden)، المدير التسويقي والشريك في MEDLINK',
      bio: [
        'حسين محمد عز الدين شريك في MEDLINK ومديرها التسويقي، يقود استراتيجية العلامة التجارية ويحمل رسالتها إلى المستشفيات والعيادات والأطباء.',
        'يؤمن أن التقنية مهما بلغت قوتها لا تصنع أثرًا ما لم تُفهم، ولذلك يعمل على أن تصل قيمة MEDLINK بلغة واضحة وصادقة، وأن تُبنى علاقة كل منشأة صحية بالمنصة على الثقة والنتائج قبل الوعود.',
        'ويعمل جنبًا إلى جنب مع المؤسس، فيحوّل ما يُبنى تقنيًا إلى حضور يليق به في السوق: هوية متماسكة، ورسائل مدروسة، وشراكات تخدم القطاع الصحي على المدى الطويل.',
      ],
      focusTitle: 'مجالات التركيز',
      focus: ['استراتيجية التسويق والعلامة التجارية', 'تطوير الأعمال والشراكات', 'التسويق الرقمي والمحتوى', 'تجربة العملاء وعلاقات المنشآت الصحية'],
    },
    valuesEyebrow: 'ما نلتزم به',
    valuesTitle: 'مبادئ تقود كل سطر نكتبه',
    values: [
      ['الأمان أولًا', 'بيانات المرضى أمانة. نصمم كل نظام على أن يرى كل مستخدم ما يحتاجه فقط، وأن يبقى كل إجراء مسجلًا وقابلًا للمراجعة.'],
      ['العربية أولًا', 'نبني منتجاتنا للغة العربية من البداية، لا كترجمة لاحقة، مع دعم كامل للإنجليزية لمن يحتاجها.'],
      ['الإتقان في التفاصيل', 'من سرعة الصفحة إلى وضوح الوصفة المطبوعة، نعامل كل تفصيل صغير كأنه الانطباع الأول عن المنشأة الصحية.'],
    ] as [string, string][],
    ctaTitle: 'لنبنِ معًا مستقبل منشأتك الصحية',
    ctaBody: 'حدّثنا عن مستشفاك أو عيادتك، وسيتواصل معك فريقنا لاقتراح الحل الأنسب.',
  },
  en: {
    title: 'Abdulrahman Khatib — Founder & CEO of MEDLINK | عبدالرحمن الخطيب',
    kicker: 'Team — Founder',
    name: 'Abdulrahman Khatib',
    altName: 'عبدالرحمن الخطيب',
    role: 'Founder & Chief Executive Officer',
    lead: 'A software engineer and technology entrepreneur leading several ventures in technology solutions, building MEDLINK to give healthcare world-class digital tools.',
    story: 'Read the story',
    contact: 'Contact us',
    facts: [['Role', 'Founder & CEO'], ['Discipline', 'Software engineering & technology solutions'], ['Field', 'Healthcare technology & digital transformation']] as [string, string][],
    photoAlt: 'Abdulrahman Khatib (عبدالرحمن الخطيب), founder and CEO of MEDLINK',
    vertical: 'FOUNDER · CEO · MEDLINK',
    ticker: ['Software engineering', 'Digital platforms', 'Cloud systems', 'Databases', 'Information security', 'Patient privacy', 'Technology leadership', 'Digital transformation'],
    quote: 'Good technology is invisible. You only see it in a patient who did not wait, and a doctor who found what they needed the moment they needed it.',
    storyEyebrow: 'The story',
    storyTitle: 'An engineer who leads. A leader who builds.',
    chapters: [
      ['Vision', 'Abdulrahman Khatib is a software engineer and technology entrepreneur. He founded MEDLINK with a clear vision: to give healthcare in our region digital tools of world-class quality, designed Arabic-first and built on the highest security standards.'],
      ['Method', 'He combines the depth of an engineer who writes the systems himself and knows them line by line with the perspective of a chief executive leading several ventures specialised in technology solutions, from idea and design to launch, operation and continuous improvement.'],
      ['Trust', 'He believes trust in healthcare systems is built in the details: precise permissions, protected data, and interfaces that a doctor, a receptionist and a patient understand at first glance. That is why he personally oversees every product that carries the MEDLINK name before it reaches a single facility.'],
    ] as [string, string][],
    expEyebrow: 'Expertise',
    expTitle: 'From the first line of code to the boardroom',
    expertise: [
      ['Software engineering', 'Complete digital platforms, from architecture to code to launch.'],
      ['Cloud systems & databases', 'Systems that run around the clock, on data you can rely on.'],
      ['Information security', 'Patient privacy protected by precise permissions and a record of every action.'],
      ['Technology leadership', 'Leading several technology ventures and turning ideas into products.'],
    ] as [string, string][],
    partnerEyebrow: 'Leadership team',
    partner: {
      name: 'Hussein Ez Alden',
      altName: 'حسين محمد عز الدين',
      role: 'Chief Marketing Officer & Partner',
      photoAlt: 'Hussein Ez Alden (حسين محمد عز الدين), Chief Marketing Officer and partner at MEDLINK',
      bio: [
        'Hussein Ez Alden is a partner at MEDLINK and its Chief Marketing Officer. He leads the brand strategy and carries its message to hospitals, clinics and doctors.',
        'He believes that technology, however powerful, makes no difference until it is understood. So he makes sure MEDLINK’s value reaches people in clear, honest language, and that every facility’s relationship with the platform is built on trust and results before promises.',
        'Working side by side with the founder, he turns what is built in code into a presence that matches it in the market: a coherent identity, considered messaging, and partnerships that serve healthcare for the long term.',
      ],
      focusTitle: 'Focus areas',
      focus: ['Marketing and brand strategy', 'Business development and partnerships', 'Digital marketing and content', 'Customer experience and facility relationships'],
    },
    valuesEyebrow: 'What we stand for',
    valuesTitle: 'Principles behind every line we write',
    values: [
      ['Security first', 'Patient data is a trust. Every system we design shows each user only what they need, and keeps every action recorded and reviewable.'],
      ['Arabic first', 'Our products are built for Arabic from day one, not translated afterwards, with full English support for those who need it.'],
      ['Craft in the details', 'From page speed to the clarity of a printed prescription, we treat every small detail as the first impression of a healthcare facility.'],
    ] as [string, string][],
    ctaTitle: 'Let’s build the future of your facility together',
    ctaBody: 'Tell us about your hospital or clinic, and our team will get back to you with the right solution.',
  },
} satisfies Record<HomeLang, unknown>;

const ROMAN = ['I', 'II', 'III', 'IV'];

function Icon({ i }: { i: number }) {
  const p: ReactNode[] = [
    <><path d="m8 7-5 5 5 5" /><path d="m16 7 5 5-5 5" /><path d="m14 4-4 16" /></>,
    <><ellipse cx="12" cy="5.5" rx="7.5" ry="2.8" /><path d="M4.5 5.5v6.5c0 1.6 3.4 2.8 7.5 2.8s7.5-1.2 7.5-2.8V5.5" /><path d="M4.5 12v6.5c0 1.6 3.4 2.8 7.5 2.8s7.5-1.2 7.5-2.8V12" /></>,
    <><path d="M12 2.8 4.5 5.6v6c0 4.6 3.2 8.2 7.5 9.6 4.3-1.4 7.5-5 7.5-9.6v-6Z" /><path d="m8.8 12 2.3 2.3 4.3-4.6" /></>,
    <><circle cx="12" cy="12" r="9" /><path d="m15.6 8.4-2 5.2-5.2 2 2-5.2Z" /></>,
  ];
  return <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{p[i]}</svg>;
}

/** Moves the light on an expertise card to follow the pointer. */
function spot(e: React.PointerEvent<HTMLLIElement>) {
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`);
  e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`);
}

export function TeamPage({ lang, onLang }: { lang: HomeLang; onLang: (l: HomeLang) => void }) {
  const t = T[lang];
  useEffect(() => { document.title = t.title; }, [t.title]);

  const root = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const [progress, setProgress] = useState(0);
  const [shift, setShift] = useState(0);
  const [lit, setLit] = useState(0);
  const [chapter, setChapter] = useState(0);
  const quoteRef = useRef<HTMLElement>(null);
  const chapterRefs = useRef<(HTMLLIElement | null)[]>([]);
  const words = t.quote.split(' ');
  useEffect(() => {
    const on = () => {
      setScrolled(window.scrollY > 24);
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(max > 0 ? Math.min(1, window.scrollY / max) : 0);
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const vh = window.innerHeight;
      // The photo drifts slowly inside its frame.
      setShift(still ? 0 : Math.round(Math.min(window.scrollY, 900) * 0.05));
      // The quote lights up word by word as it crosses the screen.
      const q = quoteRef.current?.getBoundingClientRect();
      setLit(still || !q ? 1 : Math.max(0, Math.min(1, (vh * 0.9 - q.top) / (q.height + vh * 0.35))));
      // The chapter nearest the middle of the screen is the active one.
      let best = 0, dist = Infinity;
      chapterRefs.current.forEach((el, i) => {
        if (!el) return;
        const r = el.getBoundingClientRect();
        const d = Math.abs(r.top + r.height / 2 - vh / 2);
        if (d < dist) { dist = d; best = i; }
      });
      setChapter(best);
    };
    on();
    window.addEventListener('scroll', on, { passive: true });
    window.addEventListener('resize', on);
    return () => { window.removeEventListener('scroll', on); window.removeEventListener('resize', on); };
  }, [lang]);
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
    <div className={'hm tm' + (scrolled ? ' hm-scrolled' : '')} ref={root}>
      <span className="tm-progress" style={{ transform: `scaleX(${progress})` }} aria-hidden="true" />
      <SiteHeader lang={lang} onLang={onLang} page="team" />

      <main>
        <section className="tm-hero">
          <span className="tm-grid" aria-hidden="true" />
          <span className="hm-frame" aria-hidden="true" />
          <span className="tm-mono" aria-hidden="true">AK</span>
          <div className="hm-wrap tm-hero-in">
            <div className="tm-hero-text">
              <p className="hm-kicker">{t.kicker}</p>
              <h1>{t.name.split(' ').map((w, i) => <Fragment key={w}>{i > 0 && ' '}<span className="tm-w"><span style={{ animationDelay: `${0.12 + i * 0.12}s` }}>{w}</span></span></Fragment>)}</h1>
              <p className="tm-alt" lang={lang === 'ar' ? 'en' : 'ar'} dir={lang === 'ar' ? 'ltr' : 'rtl'}>{t.altName}</p>
              <p className="tm-role"><span aria-hidden="true" />{t.role}</p>
              <p className="hm-lead">{t.lead}</p>
              <div className="hm-actions">
                <a className="hm-btn hm-btn-gold" href="#story">{t.story}<Arrow /></a>
                <a className="hm-btn hm-btn-line" href="/#contact">{t.contact}</a>
              </div>
            </div>
            <figure className="tm-portrait">
              <span className="tm-corner tm-c1" aria-hidden="true" /><span className="tm-corner tm-c2" aria-hidden="true" />
              <span className="tm-photo"><img src="/assets/team/abdulrahman-khatib.webp" alt={t.photoAlt} width={1000} height={1000} fetchPriority="high" style={{ transform: `translateY(${shift}px) scale(1.08)` }} /></span>
              <figcaption className="tm-vertical" dir="ltr">{t.vertical}</figcaption>
            </figure>
          </div>
          <div className="hm-wrap">
            <dl className="tm-facts">
              {t.facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
            </dl>
          </div>
        </section>

        <div className="tm-ticker" aria-hidden="true">
          <div className="tm-ticker-track">
            {[0, 1].map((r) => <span key={r}>{t.ticker.map((x) => <span key={x} className="tm-tick">{x}<i>◆</i></span>)}</span>)}
          </div>
        </div>

        <section className="hm-section tm-manifesto" ref={quoteRef}>
          <div className="hm-wrap tm-manifesto-in rv">
            <span className="tm-qmark" aria-hidden="true">“</span>
            <blockquote>{words.map((w, i) => <span key={i} className={i < Math.round(lit * words.length) ? 'on' : undefined}>{w} </span>)}</blockquote>
            <p className="tm-sign"><span aria-hidden="true" />{t.name}</p>
          </div>
        </section>

        <section id="story" className="hm-section tm-story-sec">
          <div className="hm-wrap tm-story">
            <div className="tm-story-head rv">
              <p className="hm-eyebrow">{t.storyEyebrow}</p>
              <h2>{t.storyTitle}</h2>
              <p className="tm-count" dir="ltr" aria-hidden="true"><b>0{chapter + 1}</b><span><i style={{ transform: `scaleX(${(chapter + 1) / t.chapters.length})` }} /></span>0{t.chapters.length}</p>
            </div>
            <ol className="tm-chapters">
              {t.chapters.map(([h, p], i) => (
                <li key={h} className={'rv' + (i === chapter ? ' on' : '')} ref={(el) => { chapterRefs.current[i] = el; }}>
                  <span className="tm-ch-num" dir="ltr">0{i + 1}</span>
                  <div>
                    <h3>{h}</h3>
                    <p>{p}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="hm-section tm-exp-sec">
          <div className="hm-wrap">
            <div className="hm-head2 rv">
              <p className="hm-eyebrow">{t.expEyebrow}</p>
              <h2>{t.expTitle}</h2>
            </div>
            <ul className="tm-exp rv">
              {t.expertise.map(([h, p], i) => (
                <li key={h} onPointerMove={spot}>
                  <span className="tm-exp-top"><Icon i={i} /><span dir="ltr">{ROMAN[i]}</span></span>
                  <h3>{h}</h3>
                  <p>{p}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="hm-section tm-partner-sec">
          <div className="hm-wrap">
            <p className="hm-eyebrow tm-partner-eyebrow rv">{t.partnerEyebrow}</p>
            <article className="tm-partner">
              <figure className="tm-portrait tm-portrait-light rv">
                <span className="tm-corner tm-c1" aria-hidden="true" /><span className="tm-corner tm-c2" aria-hidden="true" />
                <span className="tm-photo"><img src="/assets/team/hussein-ez-alden.webp" alt={t.partner.photoAlt} width={1000} height={1000} loading="lazy" /></span>
              </figure>
              <div className="tm-partner-text rv">
                <h2>{t.partner.name}</h2>
                <p className="tm-alt tm-alt-dark" lang={lang === 'ar' ? 'en' : 'ar'} dir={lang === 'ar' ? 'ltr' : 'rtl'}>{t.partner.altName}</p>
                <p className="tm-role tm-role-dark"><span aria-hidden="true" />{t.partner.role}</p>
                {t.partner.bio.map((x) => <p key={x} className="tm-p">{x}</p>)}
                <h3 className="tm-focus-title">{t.partner.focusTitle}</h3>
                <ul className="tm-focus">{t.partner.focus.map((x) => <li key={x}>{x}</li>)}</ul>
              </div>
            </article>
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
                  <span className="tm-num" dir="ltr">{ROMAN[i]}</span>
                  <h3>{h}</h3>
                  <p>{p}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="hm-cta-sec tm-cta">
          <div className="hm-wrap hm-cta rv">
            <h2>{t.ctaTitle}</h2>
            <p>{t.ctaBody}</p>
            <a className="hm-btn hm-btn-gold" href="/#contact">{t.contact}<Arrow /></a>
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
