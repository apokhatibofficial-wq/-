// The clinic's day at a glance: counts, today's visits, follow-ups due, recent files.
import { useEffect, useState } from 'react';
import { C, type Overview as O } from './api';
import { usePanel } from './App';
import { Icon, type IconName } from './icons';
import { Avatar, Empty, Skeleton, failure } from './ui';
import { ageText, dateDay, fileNo, phoneText, relativeDay, time, todayLocal } from './format';

export function Overview() {
  const { t, l, me, go, can, newPatient, search } = usePanel();
  const [o, setO] = useState<O | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { C.overview().then(setO).catch(e => setError(failure(t, e).text)); }, [t]);
  const today = todayLocal();
  const first = me.me.displayName.split(/\s+/).slice(0, 2).join(' ');
  const kpis: { k: keyof O['counts']; label: string; icon: IconName }[] = [
    { k: 'visitsToday', label: t.kpi.today, icon: 'stethoscope' },
    { k: 'patients', label: t.kpi.patients, icon: 'users' },
    { k: 'visitsWeek', label: t.kpi.week, icon: 'activity' },
    { k: 'newPatientsMonth', label: t.kpi.month, icon: 'sparkle' },
  ];
  return (
    <>
      <div className="cl-head">
        <div>
          <div className="cl-eyebrow"><Icon name="calendar" size={14} />{dateDay(today, l)}</div>
          <h1 className="cl-h1">{t.greeting(new Date().getHours())}{l === 'ar' ? '، ' : ', '}{first}</h1>
        </div>
      </div>
      {error && <div className="cl-alert cl-alert-red"><Icon name="alert" />{error}</div>}
      <div className="cl-quick" aria-label={t.ux.quickTitle}>
        {can.write && (
          <button className="cl-quick-tile cl-quick-primary" onClick={() => newPatient()}>
            <span className="cl-quick-ico"><Icon name="plus" size={22} /></span>
            <span><b>{t.ux.qNew}</b><small>{t.ux.qNewSub}</small></span>
          </button>
        )}
        <button className="cl-quick-tile" onClick={search}>
          <span className="cl-quick-ico"><Icon name="search" size={22} /></span>
          <span><b>{t.ux.qFind}</b><small>{t.ux.qFindSub}</small></span>
        </button>
        <button className="cl-quick-tile" onClick={() => go({ page: 'patients' })}>
          <span className="cl-quick-ico"><Icon name="users" size={22} /></span>
          <span><b>{t.ux.qList}</b><small>{t.ux.qListSub}</small></span>
        </button>
      </div>
      <div className="cl-kpis">
        {kpis.map((k, i) => (
          <div key={k.k} className={'cl-card cl-kpi' + (i === 0 ? ' cl-kpi-hero' : '')}>
            <div className="cl-kpi-top">{k.label}<span className="cl-kpi-ico"><Icon name={k.icon} /></span></div>
            {o ? <b className="cl-num">{o.counts[k.k].toLocaleString('en')}</b> : <div className="cl-skel" style={{ height: 38, width: 70 }} />}
          </div>
        ))}
      </div>
      <div className="cl-cols">
        <section className="cl-card">
          <header className="cl-card-head">
            <h2 className="cl-card-title"><Icon name="clock" />{t.todayVisits}</h2>
            {o && <span className="cl-count cl-num">{o.today.length}</span>}
          </header>
          {!o ? <Skeleton rows={3} /> : o.today.length === 0 ? <Empty icon="stethoscope">{t.noVisitsToday}</Empty> : (
            <ul className="cl-list">
              {o.today.map(v => (
                <li key={v.visitId}>
                  <button className="cl-row" onClick={() => go({ page: 'patient', id: v.patientId })}>
                    <Avatar id={v.patientId} name={v.fullName} size={38} />
                    <span className="cl-row-main">
                      <span className="cl-row-title">{v.fullName}</span>
                      <span className="cl-row-meta"><span className="cl-file">{fileNo(v.fileNo)}</span>{v.doctorName && <span>{t.by} {v.doctorName}</span>}</span>
                    </span>
                    <span className="cl-row-side cl-num">{time(v.visitAt, l)}</span>
                    <Icon name="chevron" className="chev" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="cl-card">
          <header className="cl-card-head">
            <h2 className="cl-card-title"><Icon name="calendar" />{t.followUps}</h2>
            {o && <span className="cl-count cl-num">{o.followUps.length}</span>}
          </header>
          {!o ? <Skeleton rows={3} /> : o.followUps.length === 0 ? <Empty icon="calendar">{t.noFollowUps}</Empty> : (
            <ul className="cl-list">
              {o.followUps.map(f => (
                <li key={f.patientId + f.followUp}>
                  <button className="cl-row" onClick={() => go({ page: 'patient', id: f.patientId })}>
                    <Avatar id={f.patientId} name={f.fullName} size={38} />
                    <span className="cl-row-main">
                      <span className="cl-row-title">{f.fullName}</span>
                      <span className="cl-row-meta">{f.phone ? <span className="cl-num"><Icon name="phone" size={12} /> {phoneText(f.phone)}</span> : <span className="cl-file">{fileNo(f.fileNo)}</span>}</span>
                    </span>
                    <span className={'cl-badge ' + (f.followUp === today ? 'cl-badge-amber' : 'cl-badge-blue')}>{dateDay(f.followUp, l)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <section className="cl-card">
        <header className="cl-card-head">
          <h2 className="cl-card-title"><Icon name="folder" />{t.recent}</h2>
          <button className="cl-btn cl-btn-quiet cl-btn-sm" onClick={() => go({ page: 'patients' })}>{t.nav.patients}<Icon name="chevron" size={15} className="cl-flip" /></button>
        </header>
        {!o ? <Skeleton rows={4} /> : o.recent.length === 0 ? (
          <Empty icon="users" action={can.write ? <button className="cl-btn cl-btn-primary" onClick={() => newPatient()}><Icon name="plus" />{t.newPatient}</button> : undefined}>{t.noRecent}</Empty>
        ) : (
          <ul className="cl-list">
            {o.recent.map(p => (
              <li key={p.id}>
                <button className="cl-row" onClick={() => go({ page: 'patient', id: p.id })}>
                  <Avatar id={p.id} name={p.fullName} size={38} />
                  <span className="cl-row-main">
                    <span className="cl-row-title">{p.fullName}</span>
                    <span className="cl-row-meta">
                      <span className="cl-file">{fileNo(p.fileNo)}</span>
                      {p.birthDate && <span>{ageText(p.birthDate, today, l, p.birthDateEstimated)}</span>}
                      {p.allergyCount > 0 && <span className="cl-badge cl-badge-red"><Icon name="alert" size={12} />{t.allergyBadge}</span>}
                    </span>
                  </span>
                  <span className="cl-row-side">{p.lastVisitAt ? relativeDay(p.lastVisitAt, l) : t.never}</span>
                  <Icon name="chevron" className="chev" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
