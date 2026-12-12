// Ctrl+K: find any patient from anywhere, or jump to a page.
import { useEffect, useRef, useState } from 'react';
import { C, type Patient } from './api';
import { usePanel } from './App';
import { Icon } from './icons';
import { Avatar, useDebounced } from './ui';
import { ageText, fileNo, phoneText, todayLocal } from './format';

export function CommandPalette({ onClose }: { onClose: () => void }) {
  const { t, l, go, can, newPatient } = usePanel();
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<Patient[]>([]);
  const [active, setActive] = useState(0);
  const dq = useDebounced(q.trim(), 160);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => { input.current?.focus(); }, []);
  useEffect(() => {
    let live = true;
    C.patients(dq).then(r => { if (live) { setRows(r.patients.slice(0, 8)); setActive(0); } }).catch(() => { if (live) setRows([]); });
    return () => { live = false; };
  }, [dq]);

  const create = can.write && dq.length > 1;
  const count = rows.length + (create ? 1 : 0);
  function pick(i: number) {
    if (i < rows.length) go({ page: 'patient', id: rows[i].id });
    else if (create) newPatient(dq);
    onClose();
  }
  function key(e: React.KeyboardEvent) {
    if (e.key === 'Escape') onClose();
    else if (e.key === 'ArrowDown') { e.preventDefault(); setActive(a => Math.min(count - 1, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => Math.max(0, a - 1)); }
    else if (e.key === 'Enter' && count > 0) { e.preventDefault(); pick(active); }
  }
  const today = todayLocal();
  return (
    <>
      <div className="cl-scrim" onClick={onClose} />
      <div className="cl-dialog-wrap" onClick={onClose}>
        <div className="cl-dialog" role="dialog" aria-modal="true" aria-label={t.searchPh} onClick={e => e.stopPropagation()}>
          <div className="cl-cmd-input">
            <Icon name="search" size={20} />
            <input ref={input} value={q} onChange={e => setQ(e.target.value)} onKeyDown={key} placeholder={t.searchPh} aria-label={t.searchPh} />
            <kbd className="cl-kbd">Esc</kbd>
          </div>
          <div className="cl-cmd-list" role="listbox">
            {rows.map((p, i) => (
              <button key={p.id} className="cl-row" role="option" aria-selected={i === active} data-active={i === active} onMouseEnter={() => setActive(i)} onClick={() => pick(i)}>
                <Avatar id={p.id} name={p.fullName} size={36} />
                <span className="cl-row-main">
                  <span className="cl-row-title">{p.fullName}</span>
                  <span className="cl-row-meta">
                    <span className="cl-file">{fileNo(p.fileNo)}</span>
                    {p.birthDate && <span>{ageText(p.birthDate, today, l, p.birthDateEstimated)}</span>}
                    {p.phone && <span className="cl-num">{phoneText(p.phone)}</span>}
                    {p.allergyCount > 0 && <span className="cl-badge cl-badge-red"><Icon name="alert" size={12} />{t.allergyBadge}</span>}
                  </span>
                </span>
                <Icon name="chevron" className="chev" />
              </button>
            ))}
            {rows.length === 0 && dq && <div className="cl-empty" style={{ padding: 24 }}>{t.noMatch}</div>}
            {create && (
              <button className="cl-row" role="option" aria-selected={active === rows.length} data-active={active === rows.length} onMouseEnter={() => setActive(rows.length)} onClick={() => pick(rows.length)}>
                <span className="cl-kpi-ico"><Icon name="plus" /></span>
                <span className="cl-row-main"><span className="cl-row-title" style={{ color: 'var(--cl-royal)' }}>{t.createFromSearch(dq)}</span></span>
              </button>
            )}
          </div>
          <div className="cl-cmd-hint"><span>↑ ↓</span><span>Enter</span><span>{t.searchHint}</span></div>
        </div>
      </div>
    </>
  );
}
