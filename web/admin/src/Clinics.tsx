import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { api, ApiError } from '@medlink/shared/api';
import type { Lang } from './i18n';

/**
 * Clinic records, phase 1 (owner's decisions, 2026-12-09): each clinic keeps its patients' records in its OWN free
 * Supabase project and Google Drive. A company employee sits with the clinic's manager: registers the clinic, gives
 * the manager a single-use link (or QR) to approve on their own device, then creates the clinic's server here.
 */
type Clinic = {
  id: string; name: string; ownerName: string | null; phone: string | null; email: string | null; createdAt: string;
  supabase: { connected: boolean; organization: string | null; ref: string | null; region: string | null; status: string | null; schemaVersion: number; schemaCurrent: number; dashboardUrl: string | null };
  drive: { connected: boolean; folderId: string | null; folderUrl: string | null; email: string | null; usedBytes: number | null; limitBytes: number | null };
  checkedAt: string | null; lastError: string | null; ready: boolean;
};
type ListResponse = { clinics: Clinic[]; setup: { supabase: boolean; google: boolean }; regions: string[]; defaultRegion: string };

export const K = {
  ar: {
    tab: 'العيادات', sub: 'ملفات المرضى: لكل عيادة خادم Supabase وGoogle Drive خاصان بها ومجانيان',
    add: 'عيادة جديدة', empty: 'لا توجد عيادات بعد.', cClinic: 'العيادة', cServer: 'الخادم', cDrive: 'Google Drive', cState: 'الحالة',
    ready: 'جاهزة', setupNeeded: 'قيد التجهيز', problem: 'تحتاج متابعة', none: '—',
    newTitle: 'عيادة جديدة', editTitle: 'العيادة', name: 'اسم العيادة', ownerName: 'اسم مدير العيادة', phone: 'الهاتف', email: 'البريد الإلكتروني',
    save: 'حفظ', saving: 'جارٍ الحفظ…', saved: 'تم الحفظ.', close: 'إغلاق', del: 'حذف العيادة…',
    delConfirm: 'حذف هذه العيادة من القائمة؟', readOnly: 'للعرض فقط. يدير المالك العيادات.',
    step1: '١. حساب Supabase الخاص بالعيادة', step2: '٢. خادم العيادة', step3: '٣. Google Drive الخاص بالعيادة',
    linkHow: 'افتح الرابط على جهاز مدير العيادة (أو امسح الرمز بهاتفه). يدخل بحساب Supabase الخاص بالعيادة، أو ينشئ حسابًا مجانيًا ببريد العيادة، ثم يضغط «Authorize». الرابط صالح لمرة واحدة ولمدة 30 دقيقة.',
    linkHowGoogle: 'افتح الرابط على جهاز مدير العيادة. يدخل بحساب Google الخاص بالعيادة ويوافق. تحصل MEDLINK على مجلد خاص بها فقط، ولا ترى بقية ملفاته. الرابط صالح لمرة واحدة ولمدة 30 دقيقة.',
    notOnYours: 'لا تفتحه في متصفح مسجّل فيه حساب الشركة.',
    makeLink: 'إنشاء رابط الربط', copy: 'نسخ الرابط', copied: 'تم النسخ', openHere: 'فتح هنا', waiting: 'بانتظار موافقة مدير العيادة…',
    connected: 'مربوط', reconnect: 'إعادة الربط',
    org: 'المؤسسة في Supabase', region: 'موقع الخادم', regionNote: 'Frankfurt (eu-central-1) هو الأقرب إلى سوريا.',
    create: 'إنشاء الخادم', creating: 'جارٍ الإنشاء…', starting: 'يجري تشغيل الخادم. يستغرق ذلك عادة دقيقتين إلى خمس دقائق…',
    serverReady: 'الخادم جاهز', schema: 'نسخة قاعدة البيانات', status: 'حالة الخادم', openSupabase: 'فتح في Supabase',
    folder: 'فتح مجلد MEDLINK', usage: 'المساحة المستخدمة', account: 'الحساب',
    check: 'فحص الآن', checking: 'جارٍ الفحص…', lastCheck: 'آخر فحص', never: 'لم يُفحص بعد',
    notSetUp: 'ربط Supabase وGoogle غير مفعّل على الخادم بعد. راجع docs/clinic-setup.md.',
    errors: {
      NAME_REQUIRED: 'اسم العيادة مطلوب (حتى 120 حرفًا).', PHONE_INVALID: 'رقم الهاتف غير صالح.', EMAIL_INVALID: 'البريد الإلكتروني غير صالح.',
      OWNER_NAME_INVALID: 'اسم المدير طويل جدًا.', CLINIC_HAS_SERVER: 'لا يمكن حذف عيادة لها خادم.', PROJECT_EXISTS: 'للعيادة خادم بالفعل.',
      NOT_CONFIGURED: 'الربط غير مفعّل على الخادم بعد.', SUPABASE_NOT_CONNECTED: 'اربط حساب Supabase أولًا.', GOOGLE_NOT_CONNECTED: 'اربط Google Drive أولًا.',
      SUPABASE_REVOKED: 'سحبت العيادة إذن MEDLINK من Supabase. أعد الربط.', GOOGLE_REVOKED: 'سحبت العيادة إذن MEDLINK من Google. أعد الربط.',
      SUPABASE_PLAN_LIMIT: 'حساب Supabase لهذه العيادة وصل إلى حد المشروعين المجانيين. احذف أو أوقف مشروعًا آخر فيه، أو استخدم حسابًا جديدًا.',
      SUPABASE_FORBIDDEN: 'Supabase رفض الطلب: تأكد أن الحساب المربوط يملك صلاحية على هذه المؤسسة.',
      SUPABASE_RATE_LIMITED: 'طلبات كثيرة إلى Supabase. أعد المحاولة بعد دقيقة.', GOOGLE_RATE_LIMITED: 'طلبات كثيرة إلى Google. أعد المحاولة بعد دقيقة.',
      SUPABASE_UNREACHABLE: 'تعذّر الوصول إلى Supabase.', GOOGLE_UNREACHABLE: 'تعذّر الوصول إلى Google.',
      SCHEMA_FAILED: 'فشل تحديث قاعدة بيانات العيادة.', DRIVE_FOLDER_MISSING: 'مجلد MEDLINK حُذف من Drive. أعد ربط Google لإنشاء مجلد جديد.',
      DRIVE_ALMOST_FULL: 'مساحة Google Drive للعيادة ممتلئة تقريبًا (أكثر من 90٪).', SECRET_UNREADABLE: 'تعذّر قراءة بيانات الربط المحفوظة. أعد الربط.',
      SUPABASE_INIT_FAILED: 'فشل إنشاء الخادم في Supabase.', SUPABASE_REMOVED: 'حُذف خادم العيادة من Supabase.',
      EMAIL_TAKEN: 'هذا البريد مستخدم لحساب آخر.', CLINIC_HAS_ACCOUNTS: 'لا يمكن حذف عيادة لها حسابات.', NOT_FOUND: 'غير موجود.',
      CLINIC_DB_UNREACHABLE: 'تعذّر الاتصال بقاعدة بيانات العيادة. أعد الفحص بعد قليل.', CLINIC_NOT_READY: 'خادم العيادة غير جاهز بعد.',
    } as Record<string, string>,
    generic: 'حدث خطأ غير متوقع.', network: 'لا يوجد اتصال بالخادم.', loading: 'جارٍ التحميل…',
    step4: '٤. حساب مدير العيادة في لوحة العيادة',
    accHow: 'يصل إلى بريد المدير رابط تفعيل لمرة واحدة صالح 24 ساعة. يختار كلمة المرور بنفسه ويفعّل التحقق بخطوتين، ثم يضيف أطباء العيادة والاستقبال من لوحته.',
    accName: 'اسم المدير كما يظهر على الوصفات', accEmail: 'بريد المدير', accInvite: 'إرسال الدعوة', accSent: 'أُرسل رابط التفعيل إلى البريد.',
    accNotSent: 'أُنشئ الحساب لكن تعذّر إرسال البريد. أعد الإرسال.', accResend: 'إرسال رابط جديد', accPanel: 'عنوان لوحة العيادة',
    accStatus: { active: 'نشط', pending: 'بانتظار التفعيل', disabled: 'معطّل' } as Record<string, string>,
    accRoles: { clinic_manager: 'مدير العيادة', clinic_doctor: 'طبيب', clinic_reception: 'استقبال' } as Record<string, string>,
    accNeedsServer: 'تُفعَّل الحسابات بعد أن يصبح خادم العيادة جاهزًا.',
  },
  en: {
    tab: 'Clinics', sub: 'Patient records: every clinic has its own free Supabase server and Google Drive',
    add: 'New clinic', empty: 'No clinics yet.', cClinic: 'Clinic', cServer: 'Server', cDrive: 'Google Drive', cState: 'Status',
    ready: 'Ready', setupNeeded: 'Being set up', problem: 'Needs attention', none: '—',
    newTitle: 'New clinic', editTitle: 'Clinic', name: 'Clinic name', ownerName: 'Clinic manager', phone: 'Phone', email: 'Email',
    save: 'Save', saving: 'Saving…', saved: 'Saved.', close: 'Close', del: 'Delete clinic…',
    delConfirm: 'Remove this clinic from the list?', readOnly: 'View only. The Owner manages clinics.',
    step1: '1. The clinic’s Supabase account', step2: '2. The clinic’s server', step3: '3. The clinic’s Google Drive',
    linkHow: 'Open the link on the clinic manager’s device (or scan the code with their phone). They sign in to the clinic’s Supabase account, or create a free one with the clinic’s email, then press “Authorize”. Single use, valid for 30 minutes.',
    linkHowGoogle: 'Open the link on the clinic manager’s device. They sign in to the clinic’s Google account and approve. MEDLINK only gets a folder of its own and cannot see their other files. Single use, valid for 30 minutes.',
    notOnYours: 'Do not open it in a browser signed in to the company’s account.',
    makeLink: 'Create connection link', copy: 'Copy link', copied: 'Copied', openHere: 'Open here', waiting: 'Waiting for the clinic manager to approve…',
    connected: 'Connected', reconnect: 'Connect again',
    org: 'Supabase organization', region: 'Server location', regionNote: 'Frankfurt (eu-central-1) is the closest to Syria.',
    create: 'Create server', creating: 'Creating…', starting: 'The server is starting. This usually takes two to five minutes…',
    serverReady: 'Server ready', schema: 'Database version', status: 'Server status', openSupabase: 'Open in Supabase',
    folder: 'Open the MEDLINK folder', usage: 'Storage used', account: 'Account',
    check: 'Check now', checking: 'Checking…', lastCheck: 'Last check', never: 'Not checked yet',
    notSetUp: 'Supabase and Google connections are not enabled on the server yet. See docs/clinic-setup.md.',
    errors: {
      NAME_REQUIRED: 'The clinic name is required (up to 120 characters).', PHONE_INVALID: 'Invalid phone number.', EMAIL_INVALID: 'Invalid email address.',
      OWNER_NAME_INVALID: 'The manager’s name is too long.', CLINIC_HAS_SERVER: 'A clinic with a server cannot be deleted.', PROJECT_EXISTS: 'The clinic already has a server.',
      NOT_CONFIGURED: 'Connections are not enabled on the server yet.', SUPABASE_NOT_CONNECTED: 'Connect the Supabase account first.', GOOGLE_NOT_CONNECTED: 'Connect Google Drive first.',
      SUPABASE_REVOKED: 'The clinic withdrew MEDLINK’s access in Supabase. Connect again.', GOOGLE_REVOKED: 'The clinic withdrew MEDLINK’s access in Google. Connect again.',
      SUPABASE_PLAN_LIMIT: 'This clinic’s Supabase account already has its two free projects. Delete or pause one there, or use a new account.',
      SUPABASE_FORBIDDEN: 'Supabase refused: make sure the connected account has access to this organization.',
      SUPABASE_RATE_LIMITED: 'Too many requests to Supabase. Try again in a minute.', GOOGLE_RATE_LIMITED: 'Too many requests to Google. Try again in a minute.',
      SUPABASE_UNREACHABLE: 'Supabase could not be reached.', GOOGLE_UNREACHABLE: 'Google could not be reached.',
      SCHEMA_FAILED: 'Updating the clinic’s database failed.', DRIVE_FOLDER_MISSING: 'The MEDLINK folder was deleted from Drive. Connect Google again to make a new one.',
      DRIVE_ALMOST_FULL: 'The clinic’s Google Drive is almost full (over 90%).', SECRET_UNREADABLE: 'The stored connection cannot be read. Connect again.',
      SUPABASE_INIT_FAILED: 'Supabase failed to create the server.', SUPABASE_REMOVED: 'The clinic’s server was deleted in Supabase.',
      EMAIL_TAKEN: 'This email is used by another account.', CLINIC_HAS_ACCOUNTS: 'A clinic with accounts cannot be deleted.', NOT_FOUND: 'Not found.',
      CLINIC_DB_UNREACHABLE: 'The clinic database could not be reached. Check again shortly.', CLINIC_NOT_READY: 'The clinic server is not ready yet.',
    } as Record<string, string>,
    generic: 'Something went wrong.', network: 'No connection to the server.', loading: 'Loading…',
    step4: '4. The clinic manager’s panel account',
    accHow: 'A one-time activation link, valid for 24 hours, is emailed to the manager. They choose their own password and set up two-step sign-in, then add the clinic’s doctors and reception from their panel.',
    accName: 'Manager’s name as printed on prescriptions', accEmail: 'Manager’s email', accInvite: 'Send invitation', accSent: 'The activation link was emailed.',
    accNotSent: 'The account was created but the email could not be sent. Send again.', accResend: 'Send a new link', accPanel: 'Clinic panel address',
    accStatus: { active: 'Active', pending: 'Awaiting activation', disabled: 'Disabled' } as Record<string, string>,
    accRoles: { clinic_manager: 'Clinic manager', clinic_doctor: 'Doctor', clinic_reception: 'Reception' } as Record<string, string>,
    accNeedsServer: 'Accounts can be activated once the clinic’s server is ready.',
  },
};
// Turkish uses the English texts until a translation is written.
const tx = (L: Lang) => (L === 'ar' ? K.ar : K.en);
export const clinicTabLabel = (L: Lang) => tx(L).tab;
export const clinicTabSub = (L: Lang) => tx(L).sub;
export const clinicAddLabel = (L: Lang) => tx(L).add;

const gb = (n: number) => (n / 1024 ** 3).toFixed(n < 10 * 1024 ** 3 ? 2 : 1) + ' GB';

function stateOf(c: Clinic): 'ready' | 'problem' | 'setup' {
  return c.ready ? 'ready' : c.lastError ? 'problem' : 'setup';
}

export function ClinicsTab({ L, canEdit, flash, creating, onCreateDone }: {
  L: Lang; canEdit: boolean; flash: (s: string) => void; creating: boolean; onCreateDone: () => void;
}) {
  const t = tx(L);
  const [data, setData] = useState<ListResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<string | 'new' | null>(null);

  const load = useCallback(() => {
    setFailed(false);
    return api<ListResponse>('GET', '/admin/clinics').then(setData).catch(() => setFailed(true));
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (creating) { setOpen('new'); onCreateDone(); } }, [creating, onCreateDone]);

  const chip = (s: ReturnType<typeof stateOf>) => {
    const style = s === 'ready' ? { background: '#e3f6ec', color: '#0f7a43' } : s === 'problem' ? { background: '#fde8e8', color: '#b42318' } : { background: '#fff4e0', color: '#9a5b00' };
    return <span className="chip" style={style}>{s === 'ready' ? t.ready : s === 'problem' ? t.problem : t.setupNeeded}</span>;
  };
  const selected = open && open !== 'new' ? data?.clinics.find(c => c.id === open) ?? null : null;

  return (
    <>
      {data && (!data.setup.supabase || !data.setup.google) && <div className="alert alert-warn">{t.notSetUp}</div>}
      <div className="card table">
        <div className="trow thead cols-clinic" role="row">
          <span>{t.cClinic}</span><span>{t.cServer}</span><span>{t.cDrive}</span><span>{t.cState}</span>
        </div>
        {data === null && !failed && <div className="empty">{t.loading}</div>}
        {failed && <div className="empty">{t.generic} <button className="btn-link" onClick={() => void load()}>↻</button></div>}
        {data?.clinics.map(c => (
          <div key={c.id} role="button" tabIndex={0} className="trow cols-clinic clickable" onClick={() => setOpen(c.id)}
            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(c.id); } }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
              <span className="ellipsis" style={{ fontSize: 14, fontWeight: 600 }}>{c.name}</span>
              <span className="ellipsis" style={{ fontSize: 12, color: 'var(--muted)' }}>{c.ownerName ?? ''}</span>
            </div>
            <span dir="ltr" className="ellipsis" style={{ fontSize: 13 }}>{c.supabase.ref ? `${c.supabase.region} · ${c.supabase.status ?? ''}` : c.supabase.connected ? t.connected : t.none}</span>
            <span className="ellipsis" style={{ fontSize: 13 }}>{c.drive.usedBytes !== null && c.drive.limitBytes ? `${gb(c.drive.usedBytes)} / ${gb(c.drive.limitBytes)}` : c.drive.connected ? t.connected : t.none}</span>
            <span>{chip(stateOf(c))}</span>
          </div>
        ))}
        {data !== null && data.clinics.length === 0 && <div className="empty">{t.empty}</div>}
      </div>
      {open !== null && data && (
        <Drawer L={L} clinic={selected} list={data} canEdit={canEdit} flash={flash} reload={load}
          onCreated={id => setOpen(id)} onClose={() => setOpen(null)} />
      )}
    </>
  );
}

function Drawer({ L, clinic, list, canEdit, flash, reload, onCreated, onClose }: {
  L: Lang; clinic: Clinic | null; list: ListResponse; canEdit: boolean; flash: (s: string) => void;
  reload: () => Promise<unknown>; onCreated: (id: string) => void; onClose: () => void;
}) {
  const t = tx(L);
  const blank = { name: '', ownerName: '', phone: '', email: '' };
  const [f, setF] = useState(blank);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [link, setLink] = useState<{ provider: 'supabase' | 'google'; url: string; qr: string } | null>(null);
  const [orgs, setOrgs] = useState<{ slug: string; name: string }[] | null>(null);
  const [org, setOrg] = useState('');
  const [region, setRegion] = useState(list.defaultRegion);
  const [copied, setCopied] = useState(false);
  const ro = !canEdit;
  const id = clinic?.id ?? null;

  useEffect(() => {
    setF(clinic ? { name: clinic.name, ownerName: clinic.ownerName ?? '', phone: clinic.phone ?? '', email: clinic.email ?? '' } : blank);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  const errorText = (e: unknown) => {
    if (!(e instanceof ApiError)) return t.generic;
    const base = t.errors[e.code] ?? (e.code === 'NETWORK' ? t.network : `${t.generic} (${e.code})`);
    // The provider's own reason (Supabase's message), when the API passes one on.
    // (shared/api passes the body's "detail" on as ApiError.detail.)
    return typeof e.detail === 'string' && e.detail ? `${base} — Supabase: ${e.detail}` : base;
  };

  // While a link is out, watch for the manager's approval.
  const connectedNow = link && clinic ? (link.provider === 'supabase' ? clinic.supabase.connected : clinic.drive.connected && clinic.drive.folderId !== null) : false;
  const linkAt = useRef(0);
  useEffect(() => {
    if (!link) return;
    if (connectedNow && Date.now() - linkAt.current > 1500) { setLink(null); flash(t.connected); return; }
    const h = setInterval(() => void reload(), 4000);
    return () => clearInterval(h);
  }, [link, connectedNow, reload, flash, t.connected]);

  // A new server takes a few minutes: check it every 10 seconds until the clinic schema is in.
  const starting = !!clinic?.supabase.ref && clinic.supabase.schemaVersion < clinic.supabase.schemaCurrent && !clinic.lastError;
  useEffect(() => {
    if (!starting || !id || ro) return;
    const h = setInterval(() => { void api('POST', `/admin/clinics/${id}/check`, {}).then(() => reload()).catch(() => undefined); }, 10000);
    return () => clearInterval(h);
  }, [starting, id, ro, reload]);

  useEffect(() => {
    if (!id || ro || !clinic?.supabase.connected || clinic.supabase.ref) { setOrgs(null); return; }
    api<{ organizations: { slug: string; name: string }[] }>('GET', `/admin/clinics/${id}/supabase/organizations`)
      .then(r => { setOrgs(r.organizations); setOrg(o => o || r.organizations[0]?.slug || ''); })
      .catch(e => setErr(errorText(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, ro, clinic?.supabase.connected, clinic?.supabase.ref]);

  async function run(what: string, work: () => Promise<void>) {
    setBusy(what); setErr('');
    try { await work(); } catch (e) { setErr(errorText(e)); } finally { setBusy(null); }
  }

  const save = () => run('save', async () => {
    const body = { name: f.name, ownerName: f.ownerName || null, phone: f.phone || null, email: f.email || null };
    if (clinic) await api('PATCH', `/admin/clinics/${clinic.id}`, body);
    else { const r = await api<{ clinic: Clinic }>('POST', '/admin/clinics', body); await reload(); onCreated(r.clinic.id); }
    await reload();
    flash(t.saved);
  });
  const del = () => clinic && window.confirm(t.delConfirm) && run('del', async () => {
    await api('DELETE', `/admin/clinics/${clinic.id}`, {});
    await reload();
    onClose();
  });
  const makeLink = (provider: 'supabase' | 'google') => clinic && run('link-' + provider, async () => {
    const r = await api<{ url: string }>('POST', `/admin/clinics/${clinic.id}/connect/${provider}`, {});
    const qr = await QRCode.toDataURL(r.url, { margin: 1, width: 360, color: { dark: '#0f1a4a', light: '#ffffff' } });
    linkAt.current = Date.now();
    setLink({ provider, url: r.url, qr });
  });
  const createServer = () => clinic && run('create', async () => {
    await api('POST', `/admin/clinics/${clinic.id}/supabase/project`, { organization: org, region });
    await reload();
  });
  const check = () => clinic && run('check', async () => {
    await api('POST', `/admin/clinics/${clinic.id}/check`, {});
    await reload();
  });

  const linkBox = (provider: 'supabase' | 'google') => link?.provider === provider && (
    <div className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}>
      <img src={link.qr} alt="" width={180} height={180} />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
        <button type="button" className="btn btn-secondary" onClick={() => {
          navigator.clipboard?.writeText(link.url).catch(() => undefined);
          setCopied(true); setTimeout(() => setCopied(false), 1500);
        }}>{copied ? t.copied : t.copy}</button>
        <a className="btn btn-secondary" href={link.url} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center' }}>{t.openHere}</a>
      </div>
      <span className="note">{t.waiting}</span>
    </div>
  );

  const ok = (s: string) => <span className="chip" style={{ background: '#e3f6ec', color: '#0f7a43', alignSelf: 'flex-start' }}>✓ {s}</span>;
  const section = (title: string, body: React.ReactNode) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, borderTop: '1px solid var(--line, #e6e9f2)', paddingTop: 14 }}>
      <div style={{ fontSize: 15, fontWeight: 600 }}>{title}</div>
      {body}
    </div>
  );

  return (
    <div className="scrim" onClick={onClose}>
      <div className="drawer" role="dialog" aria-modal="true" aria-label={clinic ? clinic.name : t.newTitle} onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          <div style={{ flex: 1, fontSize: 19, fontWeight: 600, color: 'var(--ink)' }}>{clinic ? clinic.name : t.newTitle}</div>
          <button type="button" className="icon-btn" aria-label={t.close} onClick={onClose}>×</button>
        </div>
        {ro && <div className="alert alert-warn">{t.readOnly}</div>}

        <label className="field"><span>{t.name}</span>
          <input className="input" value={f.name} readOnly={ro} maxLength={120} onChange={e => setF({ ...f, name: e.target.value })} />
        </label>
        <div className="grid-2">
          <label className="field"><span>{t.ownerName}</span>
            <input className="input" value={f.ownerName} readOnly={ro} maxLength={120} onChange={e => setF({ ...f, ownerName: e.target.value })} />
          </label>
          <label className="field"><span>{t.phone}</span>
            <input className="input" dir="ltr" inputMode="tel" value={f.phone} readOnly={ro} maxLength={24} onChange={e => setF({ ...f, phone: e.target.value })} />
          </label>
        </div>
        <label className="field"><span>{t.email}</span>
          <input className="input" dir="ltr" type="email" value={f.email} readOnly={ro} maxLength={254} onChange={e => setF({ ...f, email: e.target.value })} />
        </label>
        {!ro && (
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-primary" disabled={!f.name.trim() || busy !== null} onClick={() => void save()}>{busy === 'save' ? t.saving : t.save}</button>
          </div>
        )}

        {clinic && section(t.step1, clinic.supabase.connected && !link ? (
          <>
            {ok(t.connected)}
            {!ro && !clinic.supabase.ref && <button type="button" className="btn-link" style={{ alignSelf: 'flex-start' }} onClick={() => void makeLink('supabase')}>{t.reconnect}</button>}
          </>
        ) : (
          <>
            <span className="note">{t.linkHow} <b>{t.notOnYours}</b></span>
            {!ro && !link && <button type="button" className="btn btn-primary" style={{ alignSelf: 'flex-start' }} disabled={!list.setup.supabase || busy !== null} onClick={() => void makeLink('supabase')}>{t.makeLink}</button>}
            {linkBox('supabase')}
          </>
        ))}

        {clinic && clinic.supabase.connected && section(t.step2, clinic.supabase.ref ? (
          <>
            {starting ? <div className="alert alert-warn">{t.starting}</div> : clinic.supabase.schemaVersion >= clinic.supabase.schemaCurrent && ok(t.serverReady)}
            <div className="note" dir="auto">
              {t.status}: <bdi dir="ltr">{clinic.supabase.status ?? t.none}</bdi> · {t.region}: <bdi dir="ltr">{clinic.supabase.region}</bdi> · {t.schema}: {clinic.supabase.schemaVersion}/{clinic.supabase.schemaCurrent}
            </div>
            {clinic.supabase.dashboardUrl && <a className="btn-link" href={clinic.supabase.dashboardUrl} target="_blank" rel="noopener noreferrer">{t.openSupabase}</a>}
          </>
        ) : !ro && (
          <>
            <label className="field"><span>{t.org}</span>
              <select className="input" value={org} onChange={e => setOrg(e.target.value)} disabled={orgs === null}>
                {(orgs ?? []).map(o => <option key={o.slug} value={o.slug}>{o.name}</option>)}
              </select>
            </label>
            <label className="field"><span>{t.region}</span>
              <select className="input" dir="ltr" value={region} onChange={e => setRegion(e.target.value)}>
                {list.regions.map(r => <option key={r} value={r}>{r}</option>)}
              </select>
              <span className="note" style={{ fontWeight: 400 }}>{t.regionNote}</span>
            </label>
            <button type="button" className="btn btn-primary" style={{ alignSelf: 'flex-start' }} disabled={!org || busy !== null} onClick={() => void createServer()}>{busy === 'create' ? t.creating : t.create}</button>
          </>
        ))}

        {clinic && section(t.step3, clinic.drive.connected && clinic.drive.folderId && !link ? (
          <>
            {ok(t.connected)}
            <div className="note">
              {clinic.drive.email && <>{t.account}: <bdi dir="ltr">{clinic.drive.email}</bdi><br /></>}
              {clinic.drive.usedBytes !== null && clinic.drive.limitBytes !== null && <>{t.usage}: <bdi dir="ltr">{gb(clinic.drive.usedBytes)} / {gb(clinic.drive.limitBytes)}</bdi></>}
            </div>
            {clinic.drive.folderUrl && <a className="btn-link" href={clinic.drive.folderUrl} target="_blank" rel="noopener noreferrer">{t.folder}</a>}
            {!ro && <button type="button" className="btn-link" style={{ alignSelf: 'flex-start' }} onClick={() => void makeLink('google')}>{t.reconnect}</button>}
          </>
        ) : (
          <>
            <span className="note">{t.linkHowGoogle} <b>{t.notOnYours}</b></span>
            {!ro && !link && <button type="button" className="btn btn-primary" style={{ alignSelf: 'flex-start' }} disabled={!list.setup.google || busy !== null} onClick={() => void makeLink('google')}>{t.makeLink}</button>}
            {linkBox('google')}
          </>
        ))}

        {clinic && section(t.step4, <Accounts L={L} clinicId={clinic.id} ready={clinic.ready} ro={ro} defaults={{ name: clinic.ownerName ?? '', email: clinic.email ?? '' }} />)}

        {clinic && clinic.lastError && <div role="alert" className="alert alert-danger">{t.errors[clinic.lastError] ?? clinic.lastError}</div>}
        {err && <div role="alert" className="alert alert-danger">{err}</div>}

        {clinic && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {!ro && (clinic.supabase.ref || clinic.drive.connected) && <button type="button" className="btn btn-secondary" disabled={busy !== null} onClick={() => void check()}>{busy === 'check' ? t.checking : t.check}</button>}
            <span className="note">{t.lastCheck}: {clinic.checkedAt ? new Date(clinic.checkedAt).toLocaleString(L === 'ar' ? 'ar-SY' : 'en-GB') : t.never}</span>
            <div style={{ flex: 1 }} />
            {!ro && !clinic.supabase.ref && <button type="button" className="btn btn-danger" disabled={busy !== null} onClick={() => void del()}>{t.del}</button>}
          </div>
        )}
      </div>
    </div>
  );
}

type Account = { id: string; email: string; displayName: string | null; role: string; status: string; has2fa: boolean; createdAt: string; lastSeenAt: string | null };

/** Phase 2: the clinic manager's account for clinic.medlink.website. The manager adds the rest of the team there. */
function Accounts({ L, clinicId, ready, ro, defaults }: { L: Lang; clinicId: string; ready: boolean; ro: boolean; defaults: { name: string; email: string } }) {
  const t = tx(L);
  const [data, setData] = useState<{ accounts: Account[]; panelUrl: string | null } | null>(null);
  const [f, setF] = useState(defaults);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = useCallback(() => api<{ accounts: Account[]; panelUrl: string | null }>('GET', `/admin/clinics/${clinicId}/accounts`).then(setData).catch(() => undefined), [clinicId]);
  useEffect(() => { void load(); }, [load]);
  const fail = (e: unknown) => setMsg({ ok: false, text: e instanceof ApiError ? (e.code === 'NETWORK' ? t.network : t.errors[e.code] ?? t.generic) : t.generic });
  async function invite() {
    setBusy(true); setMsg(null);
    try {
      const r = await api<{ emailSent: boolean }>('POST', `/admin/clinics/${clinicId}/accounts`, { email: f.email.trim(), displayName: f.name.trim() });
      setMsg({ ok: r.emailSent, text: r.emailSent ? t.accSent : t.accNotSent }); await load();
    } catch (e) { fail(e); } finally { setBusy(false); }
  }
  async function resend(a: Account) {
    setBusy(true); setMsg(null);
    try {
      const r = await api<{ emailSent: boolean }>('POST', `/admin/clinics/${clinicId}/accounts/${a.id}/link`, {});
      setMsg({ ok: r.emailSent, text: r.emailSent ? t.accSent : t.accNotSent });
    } catch (e) { fail(e); } finally { setBusy(false); }
  }
  if (!data) return <span className="note">{t.loading}</span>;
  return (
    <>
      {data.panelUrl && <div className="note">{t.accPanel}: <a className="btn-link" href={data.panelUrl} target="_blank" rel="noopener noreferrer"><bdi dir="ltr">{data.panelUrl.replace(/^https?:\/\//, '')}</bdi></a></div>}
      {data.accounts.map(a => (
        <div key={a.id} className="card" style={{ padding: 12, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 160 }}>
            <div style={{ fontWeight: 600 }}>{a.displayName ?? a.email}</div>
            <div className="note"><bdi dir="ltr">{a.email}</bdi> · {t.accRoles[a.role] ?? a.role}</div>
          </div>
          <span className="chip">{t.accStatus[a.status] ?? a.status}{a.has2fa ? ' · 2FA' : ''}</span>
          {!ro && a.status !== 'disabled' && <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void resend(a)}>{t.accResend}</button>}
        </div>
      ))}
      {!ro && !data.accounts.some(a => a.role === 'clinic_manager') && (
        <>
          <span className="note">{t.accHow}</span>
          {!ready && <div className="alert alert-warn">{t.accNeedsServer}</div>}
          <div className="grid-2">
            <label className="field"><span>{t.accName}</span><input className="input" value={f.name} maxLength={120} onChange={e => setF({ ...f, name: e.target.value })} /></label>
            <label className="field"><span>{t.accEmail}</span><input className="input" dir="ltr" type="email" value={f.email} maxLength={254} onChange={e => setF({ ...f, email: e.target.value })} /></label>
          </div>
          <button type="button" className="btn btn-primary" style={{ alignSelf: 'flex-start' }} disabled={busy || !f.email.trim() || f.name.trim().length < 2} onClick={() => void invite()}>{t.accInvite}</button>
        </>
      )}
      {msg && <div role="status" className={'alert ' + (msg.ok ? 'alert-ok' : 'alert-danger')}>{msg.text}</div>}
    </>
  );
}
