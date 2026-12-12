// Every patient of the clinic, searchable as you type (names fold: أحمد = احمد, فاطمة = فاطمه).
import { useEffect, useRef, useState } from 'react';
import { C, type Patient } from './api';
import { usePanel } from './App';
import { Icon } from './icons';
import { Avatar, Empty, Skeleton, failure, useDebounced } from './ui';
import { ageText, fileNo, phoneText, relativeDay, todayLocal } from './format';

export function Patients() {
  const { t, l, go, can, newPatient } = usePanel();
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<Patient[] | null>(null);
  const [total, setTotal] = useState(0);
  const [more, setMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dq = useDebounced(q.trim(), 200);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => { input.current?.focus(); }, []);
  useEffect(() => {
    let live = true;
    setError(null);
    C.patients(dq).then(r => { if (!live) return; setRows(r.patients); setTotal(r.total); setMore(r.more); })
      .catch(e => { if (live) { setRows([]); setError(failure(t, e).text); } });
    return () => { live = false; };
  }, [dq, t]);

  async function loadMore() {
    if (!rows) return;
    const r = await C.patients(dq, rows.length);
    setRows([...rows, ...r.patients]);
    setMore(r.more);
  }
  const today = todayLocal();
  return (
    <>
      <div className="cl-head">
        <div>
          <h1 className="cl-h1">{t.nav.patients}</h1>
          <p className="cl-sub">{t.patientsSub}</p>
        </div>
        {can.write && <button className="cl-btn cl-btn-primary" onClick={() => newPatient()}><Icon name="plus" />{t.newPatient}</button>}
      </div>
      <div className="cl-searchbar">
        <Icon name="search" size={20} />
        <input ref={input} value={q} onChange={e => setQ(e.target.value)} placeholder={t.searchPh} aria-label={t.searchPh} />
        {q && <button className="cl-icon-btn" onClick={() => setQ('')} aria-label={t.cancel}><Icon name="x" /></button>}
        {rows && <span className="cl-count cl-hide-sm">{t.results(total)}</span>}
      </div>
      {error && <div className="cl-alert cl-alert-red"><Icon name="alert" />{error}</div>}
      <section className="cl-card" style={{ overflow: 'hidden' }}>
        {!rows ? <Skeleton rows={6} /> : rows.length === 0 ? (
          <Empty icon="search" action={can.write && dq ? <button className="cl-btn cl-btn-primary" onClick={() => newPatient(dq)}><Icon name="plus" />{t.createFromSearch(dq)}</button> : undefined}>
            {dq ? t.noMatch : t.noRecent}
          </Empty>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="cl-table">
              <thead>
                <tr>
                  <th>{t.cols.name}</th>
                  <th>{t.cols.file}</th>
                  <th className="cl-hide-sm">{t.cols.age}</th>
                  <th className="cl-hide-md">{t.cols.phone}</th>
                  <th className="cl-hide-sm">{t.cols.last}</th>
                  <th className="cl-hide-md" style={{ textAlign: 'end' }}>{t.cols.visits}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(p => (
                  <tr key={p.id} onClick={() => go({ page: 'patient', id: p.id })} tabIndex={0} onKeyDown={e => { if (e.key === 'Enter') go({ page: 'patient', id: p.id }); }}>
                    <td>
                      <div className="cl-who">
                        <Avatar id={p.id} name={p.fullName} size={36} />
                        <div style={{ minWidth: 0 }}>
                          <div className="cl-who-name">{p.fullName}</div>
                          {p.allergyCount > 0 && <span className="cl-badge cl-badge-red" style={{ marginTop: 3 }}><Icon name="alert" size={12} />{t.allergyBadge}</span>}
                        </div>
                      </div>
                    </td>
                    <td><span className="cl-file">{fileNo(p.fileNo)}</span></td>
                    <td className="cl-hide-sm">{ageText(p.birthDate, today, l, p.birthDateEstimated) ?? '—'}</td>
                    <td className="cl-hide-md"><span className="cl-num">{p.phone ? phoneText(p.phone) : '—'}</span></td>
                    <td className="cl-hide-sm" style={{ color: p.lastVisitAt ? undefined : 'var(--cl-faint)' }}>{p.lastVisitAt ? relativeDay(p.lastVisitAt, l) : t.never}</td>
                    <td className="cl-hide-md cl-num" style={{ textAlign: 'end' }}>{p.visitCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {more && <div style={{ padding: 14, textAlign: 'center', borderTop: '1px solid var(--cl-line-2)' }}><button className="cl-btn cl-btn-ghost" onClick={loadMore}>{t.more}</button></div>}
      </section>
    </>
  );
}
