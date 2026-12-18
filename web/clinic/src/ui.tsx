// Small building blocks shared by the clinic panel's screens.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ApiError } from '@medlink/shared/api';
import { Icon, type IconName } from './icons';
import { avatarTone, initials } from './format';
import type { CText } from './text';

export function Avatar({ id, name, size = 40 }: { id: string; name: string; size?: number }) {
  return <span className="cl-avatar" data-tone={avatarTone(id)} style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }} aria-hidden="true">{initials(name)}</span>;
}

export function Sheet({ title, sub, onClose, children, foot, small }: { title: string; sub?: string; onClose: () => void; children: ReactNode; foot?: ReactNode; small?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', k); document.body.style.overflow = prev; };
  }, [onClose]);
  return (
    <>
      <div className="cl-scrim" onClick={onClose} />
      <section className={'cl-sheet' + (small ? ' cl-sheet-sm' : '')} role="dialog" aria-modal="true" aria-label={title}>
        <header className="cl-sheet-head">
          <div>
            <h2>{title}</h2>
            {sub && <p>{sub}</p>}
          </div>
          <button className="cl-icon-btn" onClick={onClose} aria-label="×"><Icon name="x" /></button>
        </header>
        <div className="cl-sheet-body">{children}</div>
        {foot && <footer className="cl-sheet-foot">{foot}</footer>}
      </section>
    </>
  );
}

export function Confirm({ title, body, confirm, danger, onConfirm, onCancel, cancel, children }: {
  title: string; body: string; confirm: string; cancel: string; danger?: boolean; onConfirm: () => void; onCancel: () => void; children?: ReactNode;
}) {
  return (
    <>
      <div className="cl-scrim" onClick={onCancel} />
      <div className="cl-dialog-wrap" onClick={onCancel}>
        <div className="cl-dialog" role="alertdialog" aria-modal="true" onClick={e => e.stopPropagation()}>
          <div className="cl-confirm">
            <h3>{title}</h3>
            <p>{body}</p>
            {children}
            <div className="cl-confirm-actions">
              <button className="cl-btn cl-btn-ghost" onClick={onCancel}>{cancel}</button>
              <button className={'cl-btn ' + (danger ? 'cl-btn-danger' : 'cl-btn-primary')} onClick={onConfirm}>{confirm}</button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

export function useToast(): [string | null, (s: string) => void] {
  const [msg, setMsg] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  return [msg, (s: string) => {
    setMsg(s);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMsg(null), 3200);
  }];
}

export function Toast({ msg }: { msg: string | null }) {
  if (!msg) return null;
  return <div className="cl-toast" role="status"><Icon name="check" />{msg}</div>;
}

export function Empty({ icon, children, action }: { icon: IconName; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="cl-empty">
      <span className="cl-empty-icon"><Icon name={icon} size={22} /></span>
      <div>{children}</div>
      {action}
    </div>
  );
}

export function Skeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }} aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <div className="cl-skel" style={{ width: 38, height: 38, borderRadius: '50%' }} />
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div className="cl-skel" style={{ height: 12, width: `${50 + ((i * 17) % 35)}%` }} />
            <div className="cl-skel" style={{ height: 10, width: '30%' }} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** The API's refusal as a sentence, and the field it points at. */
export function failure(t: CText, e: unknown): { text: string; field: string | null } {
  if (!(e instanceof ApiError)) return { text: t.errors.generic, field: null };
  const d = e.detail as { field?: string } | undefined;
  const field = d && typeof d.field === 'string' ? d.field : null;
  switch (e.code) {
    case 'NETWORK': return { text: t.errors.network, field };
    case 'FORBIDDEN': return { text: t.errors.forbidden, field };
    case 'NOT_AUTHOR': return { text: t.errors.notAuthor, field };
    case 'EMAIL_TAKEN': return { text: t.errors.emailTaken, field: 'email' };
    case 'CANNOT_CHANGE_SELF': return { text: t.errors.self, field };
    case 'REQUIRED': return { text: t.errors.required, field };
    case 'TOO_LONG': return { text: t.errors.tooLong, field };
    case 'INVALID': return { text: t.errors.invalid, field };
    case 'CLINIC_DB_UNREACHABLE': return { text: t.unreachableBody, field };
    case 'CLINIC_NOT_READY': return { text: t.notReadyBody, field };
    default: return { text: t.errors.generic, field };
  }
}

export function Field({ label, hint, error, children, style }: { label: string; hint?: string; error?: string | null; children: ReactNode; style?: React.CSSProperties }) {
  return (
    <label className="cl-field" style={style}>
      <span className="cl-label">{label}{hint && <small>{hint}</small>}</span>
      {children}
      {error && <span className="cl-field-err">{error}</span>}
    </label>
  );
}

/** Debounced value (search as you type). */
export function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(id);
  }, [value, ms]);
  return v;
}

/**
 * The clinic logo screen (clinic.medlink): while the panel opens or reloads, and over the screen during a major action
 * (saving a visit, a prescription or a patient, sending to a pharmacy, making a PDF).
 */
export function BrandLoader({ label, overlay }: { label?: string | null; overlay?: boolean }) {
  return (
    <div className={'cl-loader' + (overlay ? ' cl-loader-overlay' : '')} role="status" aria-live="polite">
      <div className="cl-loader-in">
        <span className="cl-loader-logo"><img src="/assets/clinic-medlink-logo.svg" alt="clinic.medlink" width={300} height={121} /></span>
        <span className="cl-loader-bar" aria-hidden="true"><i /></span>
        {label && <p>{label}</p>}
      </div>
    </div>
  );
}

/** True once `ms` have passed since the first render: the logo screen stays long enough to be seen. */
export function useAfter(ms: number): boolean {
  const [done, setDone] = useState(false);
  useEffect(() => { const id = window.setTimeout(() => setDone(true), ms); return () => window.clearTimeout(id); }, [ms]);
  return done;
}
