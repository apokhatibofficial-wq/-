import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { Arrow, SiteFooter, SiteHeader, useSiteLang, type HomeLang } from './Home';
import './home.css';
import './team.css';

// medlink.website/team: the team overview. medlink.website/team/{slug}: one person's profile.
// On a profile the person's name is the page's only h1 (search engines read it as the page's subject).
// Each page also has its own HTML file (team.html, team/{slug}.html) with its title, description and schema.org data.

type IconName = 'code' | 'data' | 'shield' | 'compass' | 'target' | 'people' | 'chart' | 'network';

type PersonText = {
  title: string; kicker: string; name: string; altName: string; role: string; lead: string; card: string;
  facts: [string, string][]; photoAlt: string; ticker: string[]; quote?: string;
  storyTitle: string; chapters: [string, string][];
  expTitle: string; expertise: [IconName, string, string][];
};
/** lead: the leadership cards on /team; team: the team members below them. */
type Person = { slug: string; group: 'lead' | 'team'; photo: string; vertical: string; mono: string; ar: PersonText; en: PersonText };

export const PEOPLE: Person[] = [
  {
    slug: 'abdulrahman-khatib',
    group: 'lead',
    photo: '/assets/team/abdulrahman-khatib.webp',
    vertical: 'FOUNDER · CEO · MEDLINK',
    mono: 'AK',
    ar: {
      title: 'عبدالرحمن الخطيب (Abdulrahman Khatib) — مؤسس MEDLINK ومديرها التنفيذي',
      kicker: 'الفريق — المؤسس',
      name: 'عبدالرحمن الخطيب',
      altName: 'Abdulrahman Khatib',
      role: 'المؤسس والمدير التنفيذي',
      lead: 'مبرمج ورائد أعمال تقني يقود عدة مشاريع متخصصة في الحلول التقنية، ويبني MEDLINK ليمنح القطاع الصحي أدوات رقمية بمستوى عالمي.',
      card: 'مبرمج ورائد أعمال تقني، أسّس MEDLINK ويقود رؤيتها التقنية ومنتجاتها.',
      facts: [['المنصب', 'المؤسس والمدير التنفيذي'], ['التخصص', 'هندسة البرمجيات والحلول التقنية'], ['المجال', 'التقنية الصحية والتحول الرقمي']],
      photoAlt: 'عبدالرحمن الخطيب (Abdulrahman Khatib)، مؤسس MEDLINK ومديرها التنفيذي',
      ticker: ['هندسة البرمجيات', 'المنصات الرقمية', 'الأنظمة السحابية', 'قواعد البيانات', 'أمن المعلومات', 'خصوصية المرضى', 'قيادة المشاريع', 'التحول الرقمي'],
      quote: 'التقنية الجيدة لا تُرى. تراها فقط في مريض لم ينتظر، وطبيب وجد ما يحتاجه في لحظته.',
      storyTitle: 'مبرمج يقود، وقائد يبرمج',
      chapters: [
        ['الرؤية', 'عبدالرحمن الخطيب مبرمج ورائد أعمال تقني، أسّس MEDLINK برؤية واضحة: أن يحصل القطاع الصحي في منطقتنا على أدوات رقمية بالمستوى العالمي نفسه، مصممة بالعربية أولًا ومبنية على أعلى معايير الأمان.'],
        ['المنهج', 'يجمع بين عمق المبرمج الذي يكتب الأنظمة بنفسه ويعرف تفاصيلها سطرًا سطرًا، ورؤية المدير التنفيذي الذي يقود عدة مشاريع متخصصة في الحلول التقنية، من الفكرة والتصميم إلى الإطلاق والتشغيل والتطوير المستمر.'],
        ['الثقة', 'يؤمن أن الثقة في الأنظمة الصحية تُبنى بالتفاصيل: صلاحيات دقيقة، وبيانات محمية، وواجهات يفهمها الطبيب وموظف الاستقبال والمريض من النظرة الأولى. ولهذا يشرف بنفسه على كل منتج يحمل اسم MEDLINK قبل أن يصل إلى أي منشأة.'],
      ],
      expTitle: 'خبرة تمتد من السطر الأول إلى قرار الإدارة',
      expertise: [
        ['code', 'هندسة البرمجيات', 'بناء منصات رقمية متكاملة، من تصميم البنية إلى كتابة الكود وإطلاقه.'],
        ['data', 'الأنظمة السحابية وقواعد البيانات', 'أنظمة تعمل على مدار الساعة، وبيانات منظمة يمكن الاعتماد عليها.'],
        ['shield', 'أمن المعلومات', 'حماية خصوصية المرضى بالصلاحيات الدقيقة وتسجيل كل إجراء.'],
        ['compass', 'قيادة المشاريع التقنية', 'قيادة عدة مشاريع في الحلول التقنية وتحويل الأفكار إلى منتجات.'],
      ],
    },
    en: {
      title: 'Abdulrahman Khatib — Founder & CEO of MEDLINK | عبدالرحمن الخطيب',
      kicker: 'Team — Founder',
      name: 'Abdulrahman Khatib',
      altName: 'عبدالرحمن الخطيب',
      role: 'Founder & Chief Executive Officer',
      lead: 'A software engineer and technology entrepreneur leading several ventures in technology solutions, building MEDLINK to give healthcare world-class digital tools.',
      card: 'Software engineer and technology entrepreneur who founded MEDLINK and leads its technology and products.',
      facts: [['Role', 'Founder & CEO'], ['Discipline', 'Software engineering & technology solutions'], ['Field', 'Healthcare technology & digital transformation']],
      photoAlt: 'Abdulrahman Khatib (عبدالرحمن الخطيب), founder and CEO of MEDLINK',
      ticker: ['Software engineering', 'Digital platforms', 'Cloud systems', 'Databases', 'Information security', 'Patient privacy', 'Technology leadership', 'Digital transformation'],
      quote: 'Good technology is invisible. You only see it in a patient who did not wait, and a doctor who found what they needed the moment they needed it.',
      storyTitle: 'An engineer who leads. A leader who builds.',
      chapters: [
        ['Vision', 'Abdulrahman Khatib is a software engineer and technology entrepreneur. He founded MEDLINK with a clear vision: to give healthcare in our region digital tools of world-class quality, designed Arabic-first and built on the highest security standards.'],
        ['Method', 'He combines the depth of an engineer who writes the systems himself and knows them line by line with the perspective of a chief executive leading several ventures specialised in technology solutions, from idea and design to launch, operation and continuous improvement.'],
        ['Trust', 'He believes trust in healthcare systems is built in the details: precise permissions, protected data, and interfaces that a doctor, a receptionist and a patient understand at first glance. That is why he personally oversees every product that carries the MEDLINK name before it reaches a single facility.'],
      ],
      expTitle: 'From the first line of code to the boardroom',
      expertise: [
        ['code', 'Software engineering', 'Complete digital platforms, from architecture to code to launch.'],
        ['data', 'Cloud systems & databases', 'Systems that run around the clock, on data you can rely on.'],
        ['shield', 'Information security', 'Patient privacy protected by precise permissions and a record of every action.'],
        ['compass', 'Technology leadership', 'Leading several technology ventures and turning ideas into products.'],
      ],
    },
  },
  {
    slug: 'hussein-ez-alden',
    group: 'lead',
    photo: '/assets/team/hussein-ez-alden.webp',
    vertical: 'CO-FOUNDER · CMO · MEDLINK',
    mono: 'HE',
    ar: {
      title: 'حسين محمد عز الدين (Hussein Ez Alden) — الشريك المؤسس ومدير التسويق في MEDLINK',
      kicker: 'الفريق — الشريك المؤسس',
      name: 'حسين محمد عز الدين',
      altName: 'Hussein Ez Alden',
      role: 'الشريك المؤسس ومدير التسويق',
      lead: 'شريك ومدير التسويق في MEDLINK، مسؤول عن تطوير الهوية التسويقية والاستراتيجية الرقمية، وبناء علاقات التواصل مع الأطباء والمراكز الطبية، والعمل على تعزيز حضور المنصة وتوسيع شبكة شركائها في القطاع الصحي.',
      card: 'يطوّر الهوية التسويقية والاستراتيجية الرقمية، ويبني علاقات MEDLINK مع الأطباء والمراكز الطبية وشبكة شركائها.',
      facts: [['المنصب', 'الشريك المؤسس ومدير التسويق'], ['التخصص', 'الهوية التسويقية والاستراتيجية الرقمية'], ['المجال', 'علاقات الأطباء والمراكز الطبية والشراكات']],
      photoAlt: 'حسين محمد عز الدين (Hussein Ez Alden)، الشريك المؤسس ومدير التسويق في MEDLINK',
      ticker: ['الهوية التسويقية', 'الاستراتيجية الرقمية', 'علاقات الأطباء', 'المراكز الطبية', 'حضور المنصة', 'شبكة الشركاء', 'صناعة المحتوى', 'تجربة العملاء'],
      storyTitle: 'تقنية عظيمة تستحق أن تُروى جيدًا',
      chapters: [
        ['الرسالة', 'حسين محمد عز الدين شريك ومدير التسويق في MEDLINK، مسؤول عن تطوير الهوية التسويقية والاستراتيجية الرقمية، وبناء علاقات التواصل مع الأطباء والمراكز الطبية، والعمل على تعزيز حضور المنصة وتوسيع شبكة شركائها في القطاع الصحي.'],
        ['المنهج', 'يؤمن أن التقنية مهما بلغت قوتها لا تصنع أثرًا ما لم تُفهم، ولذلك يعمل على أن تصل قيمة MEDLINK بلغة واضحة وصادقة، وأن تُبنى علاقة كل منشأة صحية بالمنصة على الثقة والنتائج قبل الوعود.'],
        ['الشراكة', 'ويعمل جنبًا إلى جنب مع المؤسس، فيحوّل ما يُبنى تقنيًا إلى حضور يليق به في السوق: هوية متماسكة، ورسائل مدروسة، وشراكات تخدم القطاع الصحي على المدى الطويل.'],
      ],
      expTitle: 'من الفكرة إلى حضور يليق بها في السوق',
      expertise: [
        ['target', 'الهوية التسويقية', 'تطوير هوية MEDLINK التسويقية ورسائلها بما يعبّر عن قيمتها بوضوح.'],
        ['chart', 'الاستراتيجية الرقمية', 'خطط رقمية ومحتوى يعززان حضور المنصة ويشرحانها بلغة القطاع الصحي.'],
        ['people', 'علاقات الأطباء والمراكز الطبية', 'قنوات تواصل مباشرة وطويلة الأمد مع الأطباء والمراكز الطبية.'],
        ['network', 'شبكة الشركاء', 'توسيع شبكة شركاء MEDLINK في القطاع الصحي وتعزيز حضورها.'],
      ],
    },
    en: {
      title: 'Hussein Ez Alden — Co-Founder & Chief Marketing Officer of MEDLINK | حسين محمد عز الدين',
      kicker: 'Team — Co-Founder',
      name: 'Hussein Ez Alden',
      altName: 'حسين محمد عز الدين',
      role: 'Co-Founder & Chief Marketing Officer',
      lead: 'Co-founder and Chief Marketing Officer of MEDLINK, responsible for the marketing identity and digital strategy, building relationships with doctors and medical centres, and growing the platform’s presence and its network of partners across healthcare.',
      card: 'Shapes the marketing identity and digital strategy, and builds MEDLINK’s relationships with doctors, medical centres and partners.',
      facts: [['Role', 'Co-Founder & CMO'], ['Discipline', 'Marketing identity & digital strategy'], ['Field', 'Doctor, medical centre & partner relations']],
      photoAlt: 'Hussein Ez Alden (حسين محمد عز الدين), co-founder and Chief Marketing Officer of MEDLINK',
      ticker: ['Marketing identity', 'Digital strategy', 'Doctor relations', 'Medical centres', 'Platform presence', 'Partner network', 'Content', 'Customer experience'],
      storyTitle: 'Great technology deserves to be told well.',
      chapters: [
        ['Message', 'Hussein Ez Alden is a co-founder of MEDLINK and its Chief Marketing Officer. He is responsible for the marketing identity and digital strategy, for building relationships with doctors and medical centres, and for growing the platform’s presence and its network of partners across healthcare.'],
        ['Method', 'He believes that technology, however powerful, makes no difference until it is understood. So he makes sure MEDLINK’s value reaches people in clear, honest language, and that every facility’s relationship with the platform is built on trust and results before promises.'],
        ['Partnership', 'Working side by side with the founder, he turns what is built in code into a presence that matches it in the market: a coherent identity, considered messaging, and partnerships that serve healthcare for the long term.'],
      ],
      expTitle: 'From an idea to the presence it deserves',
      expertise: [
        ['target', 'Marketing identity', 'Shaping MEDLINK’s marketing identity and messaging so its value comes across clearly.'],
        ['chart', 'Digital strategy', 'Digital plans and content that grow the platform’s presence and explain it in healthcare’s own language.'],
        ['people', 'Doctor & medical centre relations', 'Direct, long-term channels with doctors and medical centres.'],
        ['network', 'Partner network', 'Growing MEDLINK’s network of partners across healthcare.'],
      ],
    },
  },
  {
    slug: 'iyas-khatib',
    group: 'team',
    photo: '/assets/team/iyas-khatib.webp',
    vertical: 'MARKETING · IDLIB & NORTHERN SYRIA · MEDLINK',
    mono: 'IK',
    ar: {
      title: 'إياس الخطيب (Iyas Khatib) — مدير التسويق في إدلب والشمال السوري | MEDLINK',
      kicker: 'الفريق — التسويق',
      name: 'إياس الخطيب',
      altName: 'Iyas Khatib',
      role: 'مدير التسويق في إدلب والشمال السوري',
      lead: 'مدير التسويق في MEDLINK لمنطقة إدلب والشمال السوري، وطالب صيدلة يجمع بين فهم العمل الصحي من الداخل والعمل الميداني مع الأطباء والعيادات والصيدليات في المنطقة.',
      card: 'يقود حضور MEDLINK في إدلب والشمال السوري، ويعرّف الأطباء والعيادات والصيدليات بالمنصة ويرافقهم في الانضمام إليها.',
      facts: [['المنصب', 'مدير التسويق'], ['النطاق', 'إدلب والشمال السوري'], ['الدراسة', 'طالب صيدلة']],
      photoAlt: 'إياس الخطيب (Iyas Khatib)، مدير التسويق في MEDLINK لإدلب والشمال السوري',
      ticker: ['إدلب', 'الشمال السوري', 'التسويق الميداني', 'الأطباء والعيادات', 'الصيدليات', 'الوصفة الإلكترونية', 'الشراكات المحلية', 'تجربة العملاء'],
      storyTitle: 'من قلب المنطقة، بلغة أهلها',
      chapters: [
        ['الدور', 'إياس الخطيب مدير التسويق في MEDLINK لمنطقة إدلب والشمال السوري، مسؤول عن تعريف الأطباء والعيادات والمراكز الطبية والصيدليات بالمنصة، وبناء حضورها في المنطقة.'],
        ['الخلفية', 'يدرس الصيدلة، فيعرف لغة الدواء والوصفة الطبية من الداخل، ويفهم ما يحتاجه الطبيب والصيدلي في يومهما، وهو ما يجعل حديثه عن MEDLINK حديث من يعرف القطاع لا من يصفه من بعيد.'],
        ['الميدان', 'يعمل على الأرض مع المنشآت الصحية في إدلب والشمال السوري، فيستمع إلى احتياجاتها، ويرافقها في الانضمام إلى المنصة، وينقل ملاحظاتها إلى الفريق لتبقى MEDLINK قريبة من واقع المنطقة.'],
      ],
      expTitle: 'حضور MEDLINK على أرض الشمال السوري',
      expertise: [
        ['target', 'التسويق الميداني', 'تعريف المنشآت الصحية في إدلب والشمال السوري بالمنصة وقيمتها.'],
        ['people', 'الأطباء والعيادات', 'تواصل مباشر مع الأطباء والعيادات ومرافقتهم في الانضمام إلى MEDLINK.'],
        ['network', 'الصيدليات والوصفة الإلكترونية', 'ربط الصيدليات بالمنصة لتصلها الوصفات الإلكترونية من الأطباء مباشرة.'],
        ['compass', 'معرفة المنطقة', 'فهم احتياجات القطاع الصحي في الشمال السوري ونقلها إلى فريق المنتج.'],
      ],
    },
    en: {
      title: 'Iyas Khatib — Marketing Manager, Idlib & Northern Syria | MEDLINK | إياس الخطيب',
      kicker: 'Team — Marketing',
      name: 'Iyas Khatib',
      altName: 'إياس الخطيب',
      role: 'Marketing Manager, Idlib & Northern Syria',
      lead: 'MEDLINK’s Marketing Manager for Idlib and Northern Syria, and a pharmacy student who pairs an insider’s understanding of healthcare with field work alongside the region’s doctors, clinics and pharmacies.',
      card: 'Leads MEDLINK’s presence in Idlib and Northern Syria, introducing doctors, clinics and pharmacies to the platform and guiding them as they join.',
      facts: [['Role', 'Marketing Manager'], ['Region', 'Idlib & Northern Syria'], ['Studies', 'Pharmacy student']],
      photoAlt: 'Iyas Khatib (إياس الخطيب), MEDLINK Marketing Manager for Idlib and Northern Syria',
      ticker: ['Idlib', 'Northern Syria', 'Field marketing', 'Doctors & clinics', 'Pharmacies', 'e-Prescriptions', 'Local partnerships', 'Customer experience'],
      storyTitle: 'From the heart of the region, in its own language.',
      chapters: [
        ['Role', 'Iyas Khatib is MEDLINK’s Marketing Manager for Idlib and Northern Syria. He introduces doctors, clinics, medical centres and pharmacies to the platform and builds its presence across the region.'],
        ['Background', 'As a pharmacy student he knows the language of medicines and prescriptions from the inside, and understands what doctors and pharmacists need in their day. When he talks about MEDLINK, he speaks as someone who knows the field, not someone describing it from afar.'],
        ['Field', 'He works on the ground with healthcare facilities in Idlib and Northern Syria: listening to what they need, guiding them as they join the platform, and bringing their feedback back to the team so MEDLINK stays close to the region’s reality.'],
      ],
      expTitle: 'MEDLINK on the ground in Northern Syria',
      expertise: [
        ['target', 'Field marketing', 'Introducing healthcare facilities in Idlib and Northern Syria to the platform and its value.'],
        ['people', 'Doctors & clinics', 'Direct contact with doctors and clinics, and guiding them as they join MEDLINK.'],
        ['network', 'Pharmacies & e-Prescriptions', 'Connecting pharmacies to the platform so prescriptions reach them from doctors directly.'],
        ['compass', 'Knowing the region', 'Understanding what healthcare in Northern Syria needs and bringing it to the product team.'],
      ],
    },
  },
];

const C = {
  ar: {
    contact: 'تواصل معنا',
    story: 'اقرأ القصة',
    storyEyebrow: 'القصة',
    expEyebrow: 'مجالات الخبرة',
    profile: 'الملف الشخصي',
    teamTitle: 'فريق MEDLINK — العقول التي تبني المنصة',
    teamKicker: 'الفريق',
    teamA: 'العقول التي',
    teamB: 'تبني MEDLINK',
    teamLead: 'خلف كل موعد يُحجز بسلاسة، وكل ملف طبي يُفتح في ثانية، فريق يؤمن أن التقنية الصحية يجب أن تكون دقيقة وآمنة وعربية في روحها.',
    leadersEyebrow: 'فريق القيادة',
    leadersTitle: 'القيادة',
    crewEyebrow: 'فريق العمل',
    crewTitle: 'الفريق',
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
    contact: 'Contact us',
    story: 'Read the story',
    storyEyebrow: 'The story',
    expEyebrow: 'Expertise',
    profile: 'View profile',
    teamTitle: 'The MEDLINK team — the minds behind the platform',
    teamKicker: 'Our team',
    teamA: 'The minds',
    teamB: 'behind MEDLINK',
    teamLead: 'Behind every appointment booked without friction, and every medical record opened in a second, is a team that believes healthcare technology must be precise, secure and built for the people who use it.',
    leadersEyebrow: 'Leadership team',
    leadersTitle: 'Leadership',
    crewEyebrow: 'Our people',
    crewTitle: 'The team',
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

const ICONS: Record<IconName, ReactNode> = {
  code: <><path d="m8 7-5 5 5 5" /><path d="m16 7 5 5-5 5" /><path d="m14 4-4 16" /></>,
  data: <><ellipse cx="12" cy="5.5" rx="7.5" ry="2.8" /><path d="M4.5 5.5v6.5c0 1.6 3.4 2.8 7.5 2.8s7.5-1.2 7.5-2.8V5.5" /><path d="M4.5 12v6.5c0 1.6 3.4 2.8 7.5 2.8s7.5-1.2 7.5-2.8V12" /></>,
  shield: <><path d="M12 2.8 4.5 5.6v6c0 4.6 3.2 8.2 7.5 9.6 4.3-1.4 7.5-5 7.5-9.6v-6Z" /><path d="m8.8 12 2.3 2.3 4.3-4.6" /></>,
  compass: <><circle cx="12" cy="12" r="9" /><path d="m15.6 8.4-2 5.2-5.2 2 2-5.2Z" /></>,
  target: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.2" /></>,
  people: <><circle cx="9" cy="8" r="3.2" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /><circle cx="17" cy="9" r="2.6" /><path d="M16.2 14.1A5 5 0 0 1 21 19" /></>,
  chart: <><path d="M3.5 20.5h17" /><path d="M6 17v-4" /><path d="M10.5 17V9" /><path d="M15 17v-6" /><path d="M19.5 17V5" /></>,
  network: <><circle cx="12" cy="5" r="2.2" /><circle cx="5" cy="18" r="2.2" /><circle cx="19" cy="18" r="2.2" /><path d="M10.9 6.9 6.1 16" /><path d="m13.1 6.9 4.8 9.1" /><path d="M7.2 18h9.6" /></>,
};
function Icon({ name }: { name: IconName }) {
  return <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[name]}</svg>;
}

/** Moves the light on an expertise card to follow the pointer. */
function spot(e: React.PointerEvent<HTMLElement>) {
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`);
  e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`);
}

/** Reads the person's slug from /team/{slug}; null on /team itself or an unknown name. */
export function personFromPath(path: string): Person | null {
  const m = /^\/team\/([a-z0-9-]+)\/?$/.exec(path);
  return (m && PEOPLE.find((p) => p.slug === m[1])) || null;
}

/** Scroll state shared by the team pages: header shadow, reading progress, section reveals. */
function usePageMotion(onScroll?: (vh: number, still: boolean) => void) {
  const root = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const [progress, setProgress] = useState(0);
  const cb = useRef(onScroll);
  cb.current = onScroll;
  useEffect(() => {
    const on = () => {
      setScrolled(window.scrollY > 24);
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(max > 0 ? Math.min(1, window.scrollY / max) : 0);
      cb.current?.(window.innerHeight, window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    };
    on();
    window.addEventListener('scroll', on, { passive: true });
    window.addEventListener('resize', on);
    return () => { window.removeEventListener('scroll', on); window.removeEventListener('resize', on); };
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
  return { root, scrolled, progress };
}

function Words({ text }: { text: string }) {
  return <>{text.split(' ').map((w, i) => <Fragment key={i}>{i > 0 && ' '}<span className="tm-w"><span style={{ animationDelay: `${0.12 + i * 0.12}s` }}>{w}</span></span></Fragment>)}</>;
}

function Values({ lang }: { lang: HomeLang }) {
  const c = C[lang];
  return (
    <section className="hm-section tm-values-sec">
      <div className="hm-wrap">
        <div className="hm-head2 rv">
          <p className="hm-eyebrow">{c.valuesEyebrow}</p>
          <h2>{c.valuesTitle}</h2>
        </div>
        <ol className="tm-values rv">
          {c.values.map(([h, p], i) => (
            <li key={h}>
              <span className="tm-num" dir="ltr">{ROMAN[i]}</span>
              <h3>{h}</h3>
              <p>{p}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Cta({ lang }: { lang: HomeLang }) {
  const c = C[lang];
  return (
    <section className="hm-cta-sec tm-cta">
      <div className="hm-wrap hm-cta rv">
        <h2>{c.ctaTitle}</h2>
        <p>{c.ctaBody}</p>
        <a className="hm-btn hm-btn-gold" href="/#contact">{c.contact}<Arrow /></a>
      </div>
    </section>
  );
}

/** A person's card on the overview, linking to their profile. */
function MemberCard({ p, lang }: { p: Person; lang: HomeLang }) {
  const t = p[lang];
  return (
    <a className="tm-card tm-card-big rv" href={`/team/${p.slug}`} onPointerMove={spot}>
      <span className="tm-card-photo"><img src={p.photo} alt={t.photoAlt} width={1000} height={1000} loading="lazy" /></span>
      <span className="tm-card-body">
        <span className="tm-card-role">{t.role}</span>
        <span className="tm-card-name">{t.name}</span>
        <span className="tm-card-alt" lang={lang === 'ar' ? 'en' : 'ar'} dir={lang === 'ar' ? 'ltr' : 'rtl'}>{t.altName}</span>
        <span className="tm-card-line">{t.card}</span>
        <span className="tm-card-link">{C[lang].profile}<Arrow /></span>
      </span>
    </a>
  );
}

export function TeamPage({ lang, onLang }: { lang: HomeLang; onLang: (l: HomeLang) => void }) {
  const c = C[lang];
  useEffect(() => { document.title = c.teamTitle; }, [c.teamTitle]);
  const { root, scrolled, progress } = usePageMotion();

  return (
    <div className={'hm tm' + (scrolled ? ' hm-scrolled' : '')} ref={root}>
      <span className="tm-progress" style={{ transform: `scaleX(${progress})` }} aria-hidden="true" />
      <SiteHeader lang={lang} onLang={onLang} page="team" />
      <main>
        <section className="tm-hero tm-hero-team">
          <span className="tm-grid" aria-hidden="true" />
          <span className="hm-frame" aria-hidden="true" />
          <div className="hm-wrap tm-team-in">
            <p className="hm-kicker">{c.teamKicker}</p>
            <h1><Words text={c.teamA} /> <em><Words text={c.teamB} /></em></h1>
            <span className="hm-rule" aria-hidden="true" />
            <p className="hm-lead">{c.teamLead}</p>
          </div>
        </section>

        <section className="hm-section tm-leaders-sec">
          <div className="hm-wrap">
            <div className="hm-head2 rv">
              <p className="hm-eyebrow">{c.leadersEyebrow}</p>
              <h2>{c.leadersTitle}</h2>
            </div>
            <div className="tm-cards">
              {PEOPLE.filter((p) => p.group === 'lead').map((p) => <MemberCard key={p.slug} p={p} lang={lang} />)}
            </div>
          </div>
        </section>

        <section className="hm-section tm-crew-sec">
          <div className="hm-wrap">
            <div className="hm-head2 rv">
              <p className="hm-eyebrow">{c.crewEyebrow}</p>
              <h2>{c.crewTitle}</h2>
            </div>
            <div className="tm-cards tm-cards-crew">
              {PEOPLE.filter((p) => p.group === 'team').map((p) => <MemberCard key={p.slug} p={p} lang={lang} />)}
            </div>
          </div>
        </section>

        <Values lang={lang} />
        <Cta lang={lang} />
      </main>
      <SiteFooter lang={lang} onLang={onLang} page="team" />
    </div>
  );
}

export function PersonPage({ person, lang, onLang }: { person: Person; lang: HomeLang; onLang: (l: HomeLang) => void }) {
  const t = person[lang];
  const c = C[lang];
  useEffect(() => { document.title = t.title; }, [t.title]);

  const [shift, setShift] = useState(0);
  const [lit, setLit] = useState(0);
  const [chapter, setChapter] = useState(0);
  const quoteRef = useRef<HTMLElement>(null);
  const chapterRefs = useRef<(HTMLLIElement | null)[]>([]);
  const words = t.quote ? t.quote.split(' ') : [];
  const { root, scrolled, progress } = usePageMotion((vh, still) => {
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
  });

  return (
    <div className={'hm tm' + (scrolled ? ' hm-scrolled' : '')} ref={root}>
      <span className="tm-progress" style={{ transform: `scaleX(${progress})` }} aria-hidden="true" />
      <SiteHeader lang={lang} onLang={onLang} page="team" />

      <main>
        <section className="tm-hero">
          <span className="tm-grid" aria-hidden="true" />
          <span className="hm-frame" aria-hidden="true" />
          <span className="tm-mono" aria-hidden="true">{person.mono}</span>
          <div className="hm-wrap tm-hero-in">
            <div className="tm-hero-text">
              <p className="hm-kicker"><a className="tm-crumb" href="/team">{t.kicker}</a></p>
              <h1><Words text={t.name} /></h1>
              <p className="tm-alt" lang={lang === 'ar' ? 'en' : 'ar'} dir={lang === 'ar' ? 'ltr' : 'rtl'}>{t.altName}</p>
              <p className="tm-role"><span aria-hidden="true" />{t.role}</p>
              <p className="hm-lead">{t.lead}</p>
              <div className="hm-actions">
                <a className="hm-btn hm-btn-gold" href="#story">{c.story}<Arrow /></a>
                <a className="hm-btn hm-btn-line" href="/#contact">{c.contact}</a>
              </div>
            </div>
            <figure className="tm-portrait">
              <span className="tm-corner tm-c1" aria-hidden="true" /><span className="tm-corner tm-c2" aria-hidden="true" />
              <span className="tm-photo"><img src={person.photo} alt={t.photoAlt} width={1000} height={1000} fetchPriority="high" style={{ transform: `translateY(${shift}px) scale(1.08)` }} /></span>
              <figcaption className="tm-vertical" dir="ltr">{person.vertical}</figcaption>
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

        {t.quote && (
          <section className="hm-section tm-manifesto" ref={quoteRef}>
            <div className="hm-wrap tm-manifesto-in rv">
              <span className="tm-qmark" aria-hidden="true">“</span>
              <blockquote>{words.map((w, i) => <span key={i} className={i < Math.round(lit * words.length) ? 'on' : undefined}>{w} </span>)}</blockquote>
              <p className="tm-sign"><span aria-hidden="true" />{t.name}</p>
            </div>
          </section>
        )}

        <section id="story" className="hm-section tm-story-sec">
          <div className="hm-wrap tm-story">
            <div className="tm-story-head rv">
              <p className="hm-eyebrow">{c.storyEyebrow}</p>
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
              <p className="hm-eyebrow">{c.expEyebrow}</p>
              <h2>{t.expTitle}</h2>
            </div>
            <ul className="tm-exp rv">
              {t.expertise.map(([icon, h, p], i) => (
                <li key={h} onPointerMove={spot}>
                  <span className="tm-exp-top"><Icon name={icon} /><span dir="ltr">{ROMAN[i]}</span></span>
                  <h3>{h}</h3>
                  <p>{p}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <Values lang={lang} />
        <Cta lang={lang} />
      </main>

      <SiteFooter lang={lang} onLang={onLang} page="team" />
    </div>
  );
}

export function TeamRoot() {
  const [lang, setLang] = useSiteLang();
  return <TeamPage lang={lang} onLang={setLang} />;
}

export function PersonRoot({ person }: { person: Person }) {
  const [lang, setLang] = useSiteLang();
  return <PersonPage person={person} lang={lang} onLang={setLang} />;
}
