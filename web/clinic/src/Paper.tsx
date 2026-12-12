// The printed prescription (A5): the clinic's letterhead, the doctor, the patient, ℞ and the medicines.
import { createPortal } from 'react-dom';
import { useEffect, useState } from 'react';
import type { Patient, PrintSettings, RxItem } from './api';
import { ageText, dateLong, fileNo, phoneText, todayLocal, type L } from './format';
import type { CText } from './text';

export type PaperData = {
  print: PrintSettings;
  doctorName: string | null; doctorTitle: string | null; licenseNo: string | null;
  patient: Pick<Patient, 'fullName' | 'birthDate' | 'birthDateEstimated' | 'fileNo'>;
  issuedAt: string; items: RxItem[]; notes: string | null;
};

export function sig(i: RxItem): string {
  return [i.dose, i.frequency, i.duration].filter(Boolean).join(' — ');
}

export function Paper({ d, t, l }: { d: PaperData; t: CText; l: L }) {
  const age = ageText(d.patient.birthDate, todayLocal(), l, d.patient.birthDateEstimated);
  return (
    <article className="cl-paper" dir={l === 'ar' ? 'rtl' : 'ltr'}>
      <header className="cl-paper-head">
        <div>
          <div className="cl-paper-clinic">{d.print.printName}</div>
          {d.print.printSpecialty && <div className="cl-paper-spec">{d.print.printSpecialty}</div>}
        </div>
        <div className="cl-paper-doc">
          {d.doctorName && <b>{d.doctorName}</b>}
          {d.doctorTitle && <div>{d.doctorTitle}</div>}
          {d.licenseNo && <div>{t.rxLicense}: <span className="cl-num">{d.licenseNo}</span></div>}
        </div>
      </header>
      <section className="cl-paper-pt">
        <div><small>{t.rxPatient}</small><b>{d.patient.fullName}</b></div>
        <div><small>{t.rxAge}</small><b>{age ?? '—'}</b></div>
        <div><small>{t.rxDate}</small><b>{dateLong(d.issuedAt, l)}</b><small>{t.rxFile} <span className="cl-num">{fileNo(d.patient.fileNo)}</span></small></div>
      </section>
      <div className="cl-paper-rx">℞</div>
      <ol className="cl-paper-items">
        {d.items.map((i, n) => (
          <li key={n}>
            <div>
              <div className="cl-paper-drug"><bdi>{i.drug}</bdi></div>
              {sig(i) && <div className="cl-paper-sig">{sig(i)}</div>}
              {i.instructions && <div className="cl-paper-sig">{i.instructions}</div>}
            </div>
          </li>
        ))}
      </ol>
      {d.notes && <div className="cl-paper-notes">{d.notes}</div>}
      <div className="cl-paper-sign"><div>{t.rxSignature}</div></div>
      <footer className="cl-paper-foot">
        <span>{d.print.printAddress}{d.print.printAddress && d.print.printPhone && ' · '}{d.print.printPhone && <span className="cl-num">{phoneText(d.print.printPhone)}</span>}</span>
        {d.print.printFooter && <span>{d.print.printFooter}</span>}
        <span className="cl-paper-brand">MEDLINK</span>
      </footer>
    </article>
  );
}

/** Prints one prescription: renders it into a print-only layer, opens the print dialog, then removes it. */
export function usePrint(t: CText, l: L): [(d: PaperData) => void, React.ReactNode] {
  const [data, setData] = useState<PaperData | null>(null);
  useEffect(() => {
    if (!data) return;
    const done = () => setData(null);
    window.addEventListener('afterprint', done, { once: true });
    const id = window.setTimeout(() => window.print(), 80);
    return () => { window.clearTimeout(id); window.removeEventListener('afterprint', done); };
  }, [data]);
  const node = data ? createPortal(<div className="cl-print-root"><Paper d={data} t={t} l={l} /></div>, document.body) : null;
  return [setData, node];
}
