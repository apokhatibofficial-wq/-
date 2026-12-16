import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '@medlink/shared/api';
import type { Lang } from './i18n';

/**
 * Pharmacies (owner's decisions, 2026-12-15): the company opens each pharmacy and its pharmacists' accounts here;
 * clinics then pick the pharmacies they work with, and doctors send prescriptions to them with the patient's consent.
 */
type Pharmacy = {
  id: string; name: string; city: string | null; address: string | null; phone: string | null; status: 'active' | 'suspended';
  createdAt: string; accounts: number; clinics: number; waiting: number;
};
type Account = { id: string; email: string; displayName: string | null; status: string; has2fa: boolean; createdAt: string; lastSeenAt: string | null };

const K = {
  ar: {
    tab: 'الصيدليات', sub: 'الوصفات الإلكترونية: الصيدليات التي تستقبل وصفات العيادات', add: 'صيدلية جديدة',
    empty: 'لا توجد صيدليات بعد.', cName: 'الصيدلية', cCity: 'المدينة', cUse: 'العيادات · الحسابات', cState: 'الحالة',
    active: 'فعّالة', suspended: 'موقوفة', waitingN: (n: number) => `${n} بانتظار الصرف`,
    newTitle: 'صيدلية جديدة', name: 'اسم الصيدلية', city: 'المدينة', address: 'العنوان', phone: 'الهاتف',
    save: 'حفظ', saving: 'جارٍ الحفظ…', saved: 'تم الحفظ.', close: 'إغلاق', readOnly: 'للعرض فقط. يدير المالك الصيدليات.',
    suspend: 'إيقاف الصيدلية…', resume: 'إعادة تفعيل الصيدلية',
    suspendConfirm: 'إيقاف هذه الصيدلية؟ يُسجَّل خروج الصيادلة فورًا، وتختفي من قوائم العيادات، ولا تصلها وصفات جديدة.',
    accTitle: 'حسابات الصيادلة', accPanel: 'عنوان لوحة الصيدلية',
    accHow: 'يصل إلى بريد الصيدلي رابط تفعيل لمرة واحدة صالح 24 ساعة. يختار كلمة المرور بنفسه ويفعّل التحقق بخطوتين.',
    accName: 'اسم الصيدلي', accEmail: 'بريد الصيدلي', accInvite: 'إرسال الدعوة', accSent: 'أُرسل رابط التفعيل إلى البريد.',
    accNotSent: 'أُنشئ الحساب لكن تعذّر إرسال البريد. أعد الإرسال.', accResend: 'إرسال رابط جديد', accNone: 'لا توجد حسابات بعد.',
    accStatus: { active: 'نشط', pending: 'بانتظار التفعيل', disabled: 'معطّل' } as Record<string, string>,
    howTitle: 'كيف تعمل', how: 'تختار العيادة هذه الصيدلية من إعداداتها. عند كتابة الوصفة يسأل الطبيب المريض، ثم يرسلها إليها. يأتي المريض ويعطي اسمه ورمز الصرف المطبوع على الوصفة (أو يمسح الصيدلي رمز QR)، فيسلّمه الصيدلي الأدوية، ويرى الطبيب ذلك في سجل المريض.',
    errors: {
      NAME_REQUIRED: 'الاسم مطلوب (حتى 120 حرفًا).', NAME_INVALID: 'الاسم طويل جدًا.', CITY_INVALID: 'اسم المدينة طويل جدًا.',
      ADDRESS_INVALID: 'العنوان طويل جدًا.', PHONE_INVALID: 'رقم الهاتف غير صالح.', EMAIL_INVALID: 'البريد الإلكتروني غير صالح.',
      EMAIL_TAKEN: 'هذا البريد مستخدم لحساب آخر.', NOT_FOUND: 'غير موجود.', NOT_CONFIGURED: 'عنوان لوحة الصيدلية غير مضبوط على الخادم بعد.',
    } as Record<string, string>,
    generic: 'حدث خطأ غير متوقع.', network: 'لا يوجد اتصال بالخادم.', loading: 'جارٍ التحميل…',
  },
  en: {
    tab: 'Pharmacies', sub: 'Electronic prescriptions: the pharmacies that receive clinics’ prescriptions', add: 'New pharmacy',
    empty: 'No pharmacies yet.', cName: 'Pharmacy', cCity: 'City', cUse: 'Clinics · accounts', cState: 'Status',
    active: 'Active', suspended: 'Suspended', waitingN: (n: number) => `${n} waiting`,
    newTitle: 'New pharmacy', name: 'Pharmacy name', city: 'City', address: 'Address', phone: 'Phone',
    save: 'Save', saving: 'Saving…', saved: 'Saved.', close: 'Close', readOnly: 'View only. The Owner manages pharmacies.',
    suspend: 'Suspend pharmacy…', resume: 'Reactivate pharmacy',
    suspendConfirm: 'Suspend this pharmacy? Its pharmacists are signed out at once, it disappears from clinics’ lists, and no new prescriptions reach it.',
    accTitle: 'Pharmacist accounts', accPanel: 'Pharmacy panel address',
    accHow: 'A one-time activation link, valid for 24 hours, is emailed to the pharmacist. They choose their own password and set up two-step sign-in.',
    accName: 'Pharmacist’s name', accEmail: 'Pharmacist’s email', accInvite: 'Send invitation', accSent: 'The activation link was emailed.',
    accNotSent: 'The account was created but the email could not be sent. Send again.', accResend: 'Send a new link', accNone: 'No accounts yet.',
    accStatus: { active: 'Active', pending: 'Awaiting activation', disabled: 'Disabled' } as Record<string, string>,
    howTitle: 'How it works', how: 'A clinic picks this pharmacy in its settings. When writing a prescription the doctor asks the patient, then sends it here. The patient comes with their name and the pickup code printed on the prescription (or the pharmacist scans its QR code), the pharmacist hands the medicines over, and the doctor sees it in the patient’s record.',
    errors: {
      NAME_REQUIRED: 'The name is required (up to 120 characters).', NAME_INVALID: 'The name is too long.', CITY_INVALID: 'The city is too long.',
      ADDRESS_INVALID: 'The address is too long.', PHONE_INVALID: 'Invalid phone number.', EMAIL_INVALID: 'Invalid email address.',
      EMAIL_TAKEN: 'This email is used by another account.', NOT_FOUND: 'Not found.', NOT_CONFIGURED: 'The pharmacy panel address is not set on the server yet.',
    } as Record<string, string>,
    generic: 'Something went wrong.', network: 'No connection to the server.', loading: 'Loading…',
  },
};
// Turkish uses the English texts until a translation is written.
const tx = (L: Lang) => (L === 'ar' ? K.ar : K.en);
export const pharmacyTabLabel = (L: Lang) => tx(L).tab;
export const pharmacyTabSub = (L: Lang) => tx(L).sub;
export const pharmacyAddLabel = (L: Lang) => tx(L).add;

const errorText = (t: typeof K.ar, e: unknown) =>
  e instanceof ApiError ? (e.code === 'NETWORK' ? t.network : t.errors[e.code] ?? `${t.generic} (${e.code})`) : t.generic;

export function PharmaciesTab({ L, canEdit, flash, creating, onCreateDone }: {
  L: Lang; canEdit: boolean; flash: (s: string) => void; creating: boolean; onCreateDone: () => void;
}) {
  const t = tx(L);
  const [list, setList] = useState<Pharmacy[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<string | 'new' | null>(null);

  const load = useCallback(() => {
    setFailed(false);
    return api<{ pharmacies: Pharmacy[] }>('GET', '/admin/pharmacies').then(r => setList(r.pharmacies)).catch(() => setFailed(true));
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (creating) { setOpen('new'); onCreateDone(); } }, [creating, onCreateDone]);
  const selected = open && open !== 'new' ? list?.find(p => p.id === open) ?? null : null;

  return (
    <>
      <div className="card table">
        <div className="trow thead cols-clinic" role="row">
          <span>{t.cName}</span><span>{t.cCity}</span><span>{t.cUse}</span><span>{t.cState}</span>
        </div>
        {list === null && !failed && <div className="empty">{t.loading}</div>}
        {failed && <div className="empty">{t.generic} <button className="btn-link" onClick={() => void load()}>↻</button></div>}
        {list?.map(p => (
          <div key={p.id} role="button" tabIndex={0} className="trow cols-clinic clickable" onClick={() => setOpen(p.id)}
            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(p.id); } }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
              <span className="ellipsis" style={{ fontSize: 14, fontWeight: 600 }}>{p.name}</span>
              {p.waiting > 0 && <span className="ellipsis" style={{ fontSize: 12, color: 'var(--muted)' }}>{t.waitingN(p.waiting)}</span>}
            </div>
            <span className="ellipsis" style={{ fontSize: 13 }}>{p.city ?? '—'}</span>
            <span style={{ fontSize: 13 }}>{p.clinics} · {p.accounts}</span>
            <span><span className="chip" style={p.status === 'active' ? { background: '#e3f6ec', color: '#0f7a43' } : { background: '#fde8e8', color: '#b42318' }}>{p.status === 'active' ? t.active : t.suspended}</span></span>
          </div>
        ))}
        {list !== null && list.length === 0 && <div className="empty">{t.empty}</div>}
      </div>
      {open !== null && list && (
        <Drawer L={L} pharmacy={selected} canEdit={canEdit} flash={flash} reload={load} onCreated={id => setOpen(id)} onClose={() => setOpen(null)} />
      )}
    </>
  );
}

function Drawer({ L, pharmacy, canEdit, flash, reload, onCreated, onClose }: {
  L: Lang; pharmacy: Pharmacy | null; canEdit: boolean; flash: (s: string) => void;
  reload: () => Promise<unknown>; onCreated: (id: string) => void; onClose: () => void;
}) {
  const t = tx(L);
  const blank = { name: '', city: '', address: '', phone: '' };
  const [f, setF] = useState(blank);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const ro = !canEdit;
  const id = pharmacy?.id ?? null;

  useEffect(() => {
    setF(pharmacy ? { name: pharmacy.name, city: pharmacy.city ?? '', address: pharmacy.address ?? '', phone: pharmacy.phone ?? '' } : blank);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);

  async function save(status?: 'active' | 'suspended') {
    setBusy(true); setErr('');
    try {
      const body = { name: f.name, city: f.city || null, address: f.address || null, phone: f.phone || null, status: status ?? pharmacy?.status ?? 'active' };
      if (pharmacy) await api('PATCH', `/admin/pharmacies/${pharmacy.id}`, body);
      else { const r = await api<{ pharmacy: Pharmacy }>('POST', '/admin/pharmacies', body); await reload(); onCreated(r.pharmacy.id); }
      await reload();
      flash(t.saved);
    } catch (e) { setErr(errorText(t, e)); } finally { setBusy(false); }
  }

  const section = (title: string, body: React.ReactNode) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, borderTop: '1px solid var(--line, #e6e9f2)', paddingTop: 14 }}>
      <div style={{ fontSize: 15, fontWeight: 600 }}>{title}</div>
      {body}
    </div>
  );

  return (
    <div className="scrim" onClick={onClose}>
      <div className="drawer" role="dialog" aria-modal="true" aria-label={pharmacy ? pharmacy.name : t.newTitle} onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          <div style={{ flex: 1, fontSize: 19, fontWeight: 600, color: 'var(--ink)' }}>{pharmacy ? pharmacy.name : t.newTitle}</div>
          <button type="button" className="icon-btn" aria-label={t.close} onClick={onClose}>×</button>
        </div>
        {ro && <div className="alert alert-warn">{t.readOnly}</div>}
        {pharmacy?.status === 'suspended' && <div className="alert alert-danger">{t.suspended}</div>}

        <label className="field"><span>{t.name}</span>
          <input className="input" value={f.name} readOnly={ro} maxLength={120} onChange={e => setF({ ...f, name: e.target.value })} />
        </label>
        <div className="grid-2">
          <label className="field"><span>{t.city}</span>
            <input className="input" value={f.city} readOnly={ro} maxLength={80} onChange={e => setF({ ...f, city: e.target.value })} />
          </label>
          <label className="field"><span>{t.phone}</span>
            <input className="input" dir="ltr" inputMode="tel" value={f.phone} readOnly={ro} maxLength={30} onChange={e => setF({ ...f, phone: e.target.value })} />
          </label>
        </div>
        <label className="field"><span>{t.address}</span>
          <input className="input" value={f.address} readOnly={ro} maxLength={200} onChange={e => setF({ ...f, address: e.target.value })} />
        </label>
        {!ro && (
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-primary" disabled={!f.name.trim() || busy} onClick={() => void save()}>{busy ? t.saving : t.save}</button>
          </div>
        )}
        {err && <div role="alert" className="alert alert-danger">{err}</div>}

        {!pharmacy && <div className="note">{t.how}</div>}
        {pharmacy && section(t.accTitle, <Accounts L={L} pharmacyId={pharmacy.id} ro={ro || pharmacy.status === 'suspended'} />)}
        {pharmacy && section(t.howTitle, <span className="note">{t.how}</span>)}

        {pharmacy && !ro && (
          <div style={{ display: 'flex', gap: 8 }}>
            <div style={{ flex: 1 }} />
            {pharmacy.status === 'active'
              ? <button type="button" className="btn btn-danger" disabled={busy} onClick={() => window.confirm(t.suspendConfirm) && void save('suspended')}>{t.suspend}</button>
              : <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void save('active')}>{t.resume}</button>}
          </div>
        )}
      </div>
    </div>
  );
}

function Accounts({ L, pharmacyId, ro }: { L: Lang; pharmacyId: string; ro: boolean }) {
  const t = tx(L);
  const [data, setData] = useState<{ accounts: Account[]; panelUrl: string | null } | null>(null);
  const [f, setF] = useState({ name: '', email: '' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = useCallback(() => api<{ accounts: Account[]; panelUrl: string | null }>('GET', `/admin/pharmacies/${pharmacyId}/accounts`).then(setData).catch(() => undefined), [pharmacyId]);
  useEffect(() => { void load(); }, [load]);
  async function invite() {
    setBusy(true); setMsg(null);
    try {
      const r = await api<{ emailSent: boolean }>('POST', `/admin/pharmacies/${pharmacyId}/accounts`, { email: f.email.trim(), displayName: f.name.trim() });
      setMsg({ ok: r.emailSent, text: r.emailSent ? t.accSent : t.accNotSent });
      setF({ name: '', email: '' });
      await load();
    } catch (e) { setMsg({ ok: false, text: errorText(t, e) }); } finally { setBusy(false); }
  }
  async function resend(a: Account) {
    setBusy(true); setMsg(null);
    try {
      const r = await api<{ emailSent: boolean }>('POST', `/admin/pharmacies/${pharmacyId}/accounts/${a.id}/link`, {});
      setMsg({ ok: r.emailSent, text: r.emailSent ? t.accSent : t.accNotSent });
    } catch (e) { setMsg({ ok: false, text: errorText(t, e) }); } finally { setBusy(false); }
  }
  if (!data) return <span className="note">{t.loading}</span>;
  return (
    <>
      {data.panelUrl && <div className="note">{t.accPanel}: <a className="btn-link" href={data.panelUrl} target="_blank" rel="noopener noreferrer"><bdi dir="ltr">{data.panelUrl.replace(/^https?:\/\//, '')}</bdi></a></div>}
      {data.accounts.length === 0 && <span className="note">{t.accNone}</span>}
      {data.accounts.map(a => (
        <div key={a.id} className="card" style={{ padding: 12, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 160 }}>
            <div style={{ fontWeight: 600 }}>{a.displayName ?? a.email}</div>
            <div className="note"><bdi dir="ltr">{a.email}</bdi></div>
          </div>
          <span className="chip">{t.accStatus[a.status] ?? a.status}{a.has2fa ? ' · 2FA' : ''}</span>
          {!ro && a.status !== 'disabled' && <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void resend(a)}>{t.accResend}</button>}
        </div>
      ))}
      {!ro && (
        <>
          <span className="note">{t.accHow}</span>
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
