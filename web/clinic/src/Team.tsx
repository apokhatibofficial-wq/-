// The clinic's team: doctors and reception, each with their own sign-in and mandatory two-step verification.
import { useCallback, useEffect, useState } from 'react';
import { C, type Member } from './api';
import { usePanel } from './App';
import { Icon } from './icons';
import { Avatar, Field, Sheet, Skeleton, failure } from './ui';
import { relativeDay } from './format';

const Roles = ['clinic_doctor', 'clinic_reception', 'clinic_manager'] as const;

export function Team() {
  const { t, l, me, toast } = usePanel();
  const [team, setTeam] = useState<Member[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);
  const [editing, setEditing] = useState<Member | null>(null);
  const load = useCallback(() => C.team().then(r => setTeam(r.team)).catch(e => setError(failure(t, e).text)), [t]);
  useEffect(() => { void load(); }, [load]);

  async function link(m: Member) {
    try { const r = await C.sendLink(m.id); toast(r.emailSent ? t.sent : t.notSent); } catch (e) { toast(failure(t, e).text); }
  }
  async function toggle(m: Member) {
    try { await C.editMember(m.id, { disabled: m.status !== 'disabled' }); await load(); } catch (e) { toast(failure(t, e).text); }
  }
  return (
    <>
      <div className="cl-head">
        <div><h1 className="cl-h1">{t.nav.team}</h1><p className="cl-sub">{t.teamSub}</p></div>
        <button className="cl-btn cl-btn-primary" onClick={() => setInviting(true)}><Icon name="plus" />{t.invite}</button>
      </div>
      {error && <div className="cl-alert cl-alert-red"><Icon name="alert" />{error}</div>}
      <section className="cl-card">
        {!team ? <Skeleton rows={3} /> : team.map(m => {
          const self = m.id === me.me.id;
          return (
            <div key={m.id} className="cl-member" style={{ opacity: m.status === 'disabled' ? .6 : 1 }}>
              <Avatar id={m.id} name={m.displayName} size={44} />
              <div style={{ minWidth: 0, flex: '1 1 220px' }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <b style={{ color: 'var(--cl-ink)', fontSize: 15 }}>{m.displayName}</b>
                  {self && <span className="cl-badge cl-badge-blue">{t.you}</span>}
                </div>
                <div className="cl-row-meta" style={{ marginTop: 3 }}>
                  <span>{t.roles[m.role] ?? m.role}</span>
                  {m.title && <span>· {m.title}</span>}
                  <span className="cl-num">· {m.email}</span>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <span className={'cl-badge ' + (m.status === 'active' ? 'cl-badge-green' : m.status === 'pending' ? 'cl-badge-amber' : 'cl-badge-grey')}><span className="cl-dot" />{t.status[m.status]}</span>
                {m.has2fa && <span className="cl-badge cl-badge-blue"><Icon name="shield" size={12} />2FA</span>}
                {m.lastSeenAt && <span className="cl-row-meta cl-hide-sm">{t.lastSeen}: {relativeDay(m.lastSeenAt, l)}</span>}
              </div>
              {!self && (
                <div className="cl-member-actions">
                  <button className="cl-btn cl-btn-ghost cl-btn-sm" onClick={() => link(m)}><Icon name="mail" size={15} />{m.status === 'pending' ? t.resend : t.reset}</button>
                  <button className="cl-btn cl-btn-quiet cl-btn-sm" onClick={() => setEditing(m)}><Icon name="edit" size={15} />{t.edit}</button>
                  <button className={'cl-btn cl-btn-sm ' + (m.status === 'disabled' ? 'cl-btn-ghost' : 'cl-btn-danger')} onClick={() => toggle(m)}>{m.status === 'disabled' ? t.enable : t.disable}</button>
                </div>
              )}
            </div>
          );
        })}
      </section>
      {inviting && <MemberSheet onClose={() => setInviting(false)} onDone={msg => { setInviting(false); toast(msg); void load(); }} />}
      {editing && <MemberSheet member={editing} onClose={() => setEditing(null)} onDone={msg => { setEditing(null); toast(msg); void load(); }} />}
    </>
  );
}

function MemberSheet({ member, onClose, onDone }: { member?: Member; onClose: () => void; onDone: (msg: string) => void }) {
  const { t } = usePanel();
  const [v, setV] = useState({ email: member?.email ?? '', displayName: member?.displayName ?? '', role: member?.role ?? 'clinic_doctor', title: member?.title ?? '', licenseNo: member?.licenseNo ?? '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ text: string; field: string | null } | null>(null);
  const n = (x: string) => (x.trim() ? x.trim() : null);
  async function save() {
    setBusy(true); setErr(null);
    try {
      if (member) { await C.editMember(member.id, { displayName: v.displayName.trim(), role: v.role, title: n(v.title), licenseNo: n(v.licenseNo) }); onDone(t.saved); }
      else { const r = await C.invite({ email: v.email.trim(), displayName: v.displayName.trim(), role: v.role, title: n(v.title), licenseNo: n(v.licenseNo) }); onDone(r.emailSent ? t.sent : t.notSent); }
    } catch (e) { setErr(failure(t, e)); } finally { setBusy(false); }
  }
  const bad = (f: string) => (err?.field === f ? err.text : null);
  return (
    <Sheet small title={member ? t.edit : t.inviteTitle} sub={member ? member.email : t.inviteSub} onClose={onClose}
      foot={<>
        {err && !err.field && <span className="grow" style={{ color: 'var(--cl-red)' }}>{err.text}</span>}
        <button className="cl-btn cl-btn-ghost" onClick={onClose}>{t.cancel}</button>
        <button className="cl-btn cl-btn-primary" disabled={busy || !v.displayName.trim() || (!member && !v.email.trim())} onClick={save}>
          <Icon name={member ? 'check' : 'mail'} size={16} />{busy ? t.saving : member ? t.save : t.invite}
        </button>
      </>}>
      <div className="cl-section">
        {!member && <Field label={t.email} error={bad('email')}><input className="cl-input" type="email" dir="ltr" value={v.email} onChange={e => setV({ ...v, email: e.target.value })} autoFocus aria-invalid={!!bad('email')} /></Field>}
        <Field label={t.displayName} error={bad('displayName')}><input className="cl-input" value={v.displayName} onChange={e => setV({ ...v, displayName: e.target.value })} maxLength={120} /></Field>
        <div className="cl-field">
          <span className="cl-label">{t.role}</span>
          <div className="cl-roles">
            {Roles.map(r => (
              <button key={r} type="button" className="cl-role" aria-pressed={v.role === r} onClick={() => setV({ ...v, role: r })}>
                <span className="cl-radio" />
                <span><b>{t.roles[r]}</b><small>{t.roleHelp[r]}</small></span>
              </button>
            ))}
          </div>
        </div>
        {v.role !== 'clinic_reception' && (
          <div className="cl-grid cl-grid-2">
            <Field label={t.memberTitle} hint={t.f.optional}><input className="cl-input" value={v.title} onChange={e => setV({ ...v, title: e.target.value })} placeholder={t.memberTitlePh} maxLength={120} /></Field>
            <Field label={t.license} hint={t.f.optional}><input className="cl-input cl-num" value={v.licenseNo} onChange={e => setV({ ...v, licenseNo: e.target.value })} maxLength={60} style={{ textAlign: 'start' }} /></Field>
          </div>
        )}
        <div className="cl-alert cl-alert-blue" style={{ fontSize: 13 }}><Icon name="shield" size={16} />{t.inviteSub}</div>
      </div>
    </Sheet>
  );
}
