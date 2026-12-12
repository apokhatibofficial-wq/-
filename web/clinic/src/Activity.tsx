// Who opened or changed which file, and when. Read from the clinic's own server.
import { useEffect, useState } from 'react';
import { C, type ActivityEntry } from './api';
import { usePanel } from './App';
import { Icon } from './icons';
import { Empty, Skeleton, failure } from './ui';
import { dateDay, fileNo, time, todayLocal } from './format';

export function Activity() {
  const { t, l, go } = usePanel();
  const [rows, setRows] = useState<ActivityEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { C.activity().then(r => setRows(r.activity)).catch(e => setError(failure(t, e).text)); }, [t]);
  const groups: [string, ActivityEntry[]][] = [];
  for (const r of rows ?? []) {
    const d = todayLocal(new Date(r.at));
    const g = groups[groups.length - 1];
    if (g && g[0] === d) g[1].push(r); else groups.push([d, [r]]);
  }
  return (
    <>
      <div className="cl-head"><div><h1 className="cl-h1">{t.nav.activity}</h1><p className="cl-sub">{t.activitySub}</p></div></div>
      {error && <div className="cl-alert cl-alert-red"><Icon name="alert" />{error}</div>}
      {!rows ? <div className="cl-card"><Skeleton rows={6} /></div> : rows.length === 0 ? <div className="cl-card"><Empty icon="activity">—</Empty></div> : groups.map(([d, list]) => (
        <section key={d} className="cl-card">
          <header className="cl-card-head"><h2 className="cl-card-title"><Icon name="calendar" />{dateDay(d, l)}</h2><span className="cl-count cl-num">{list.length}</span></header>
          {list.map((r, i) => (
            <div key={i} className="cl-act">
              <time className="cl-num">{time(r.at, l)}</time>
              <div>
                <b>{r.support ? t.support : r.actor ?? '—'}</b> {t.actions[r.action] ?? r.action}
                {r.patientId && r.patientName && <> · <button className="cl-link" onClick={() => go({ page: 'patient', id: r.patientId! })}>{r.patientName}</button> <span className="cl-file">{fileNo(r.fileNo ?? 0)}</span></>}
              </div>
            </div>
          ))}
        </section>
      ))}
    </>
  );
}
