// The printed prescription (A5): the clinic's letterhead, the doctor, the patient, ℞ and the medicines.
import { createPortal } from 'react-dom';
import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import type { Patient, Payment, PrintSettings, RxItem } from './api';
import { ageText, dateLong, fileNo, money, phoneText, todayLocal, type L } from './format';
import type { CText } from './text';

export type PaperData = {
  print: PrintSettings;
  doctorName: string | null; doctorTitle: string | null; licenseNo: string | null;
  patient: Pick<Patient, 'fullName' | 'birthDate' | 'birthDateEstimated' | 'fileNo'>;
  issuedAt: string; items: RxItem[]; notes: string | null;
  /** The saved prescription's codes; 'sample' draws a placeholder (settings preview); absent prints none. */
  verify?: { qrToken: string; pickupCode: string } | 'sample' | null;
};

/** Where the QR code points: the public site next to this panel (clinic.medlink.website → medlink.website). */
export function rxCheckUrl(token: string): string {
  const h = window.location.hostname;
  const site = h.startsWith('clinic.') ? h.slice(7) : 'medlink.website';
  return `https://${site}/rx/${token}`;
}

/** The QR code as SVG squares: drawn at once (no image to wait for before printing) and sharp at any print size. */
function QrSvg({ text }: { text: string }) {
  const path = useMemo(() => {
    const m = QRCode.create(text, { errorCorrectionLevel: 'M' }).modules;
    let d = '';
    for (let y = 0; y < m.size; y++) for (let x = 0; x < m.size; x++) if (m.get(x, y)) d += `M${x + 2} ${y + 2}h1v1h-1z`;
    return { d, n: m.size + 4 };
  }, [text]);
  return (
    <svg className="cl-paper-qr" viewBox={`0 0 ${path.n} ${path.n}`} shapeRendering="crispEdges" role="img" aria-label="QR">
      <rect width={path.n} height={path.n} fill="#fff" /><path d={path.d} fill="#101038" />
    </svg>
  );
}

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
      <div className="cl-paper-sign">
        {d.verify && (
          <div className="cl-paper-verify">
            {d.verify === 'sample'
              ? <div className="cl-paper-qr cl-paper-qr-sample">QR</div>
              : <QrSvg text={rxCheckUrl(d.verify.qrToken)} />}
            <div>
              <small>{t.rxPickupCode}</small>
              <b className="cl-num">{d.verify === 'sample' ? '••••' : d.verify.pickupCode}</b>
              <small>{t.rxScanToCheck}</small>
            </div>
          </div>
        )}
        <div className="cl-paper-sigline">{t.rxSignature}</div>
      </div>
      <footer className="cl-paper-foot">
        <span>{d.print.printAddress}{d.print.printAddress && d.print.printPhone && ' · '}{d.print.printPhone && <span className="cl-num">{phoneText(d.print.printPhone)}</span>}</span>
        {d.print.printFooter && <span>{d.print.printFooter}</span>}
        <span className="cl-paper-brand">MEDLINK</span>
      </footer>
    </article>
  );
}

/** What a payment receipt prints. */
export type ReceiptData = {
  print: PrintSettings;
  patient: Pick<Patient, 'fullName' | 'fileNo' | 'insuranceNo'>;
  visitAt: string; doctorName: string | null;
  payment: Payment;
};

/** The payment receipt (A5, the same letterhead as the prescription): what the visit cost, what was paid, what is left. */
export function ReceiptPaper({ d, t, l }: { d: ReceiptData; t: CText; l: L }) {
  const p = d.payment;
  return (
    <article className="cl-paper cl-receipt" dir={l === 'ar' ? 'rtl' : 'ltr'}>
      <header className="cl-paper-head">
        <div>
          <div className="cl-paper-clinic">{d.print.printName}</div>
          {d.print.printSpecialty && <div className="cl-paper-spec">{d.print.printSpecialty}</div>}
        </div>
        <div className="cl-paper-doc">
          <b>{t.pay.receipt}</b>
          <div>{t.pay.receiptNo}: <span className="cl-num">{String(p.receiptNo).padStart(6, '0')}</span></div>
          <div>{dateLong(p.updatedAt, l)}</div>
        </div>
      </header>
      <section className="cl-paper-pt">
        <div><small>{t.pay.receivedFrom}</small><b>{d.patient.fullName}</b><small>{t.rxFile} <span className="cl-num">{fileNo(d.patient.fileNo)}</span></small></div>
        <div><small>{t.pay.visitDate}</small><b>{dateLong(d.visitAt, l)}</b></div>
        <div><small>{t.pay.doctor}</small><b>{d.doctorName ?? '—'}</b>{d.patient.insuranceNo && <small>{t.f.insuranceNo}: <bdi className="cl-num">{d.patient.insuranceNo}</bdi></small>}</div>
      </section>
      <table className="cl-receipt-table">
        <tbody>
          <tr><th>{t.pay.fee}</th><td className="cl-amt">{money(p.fee, l)}</td></tr>
          <tr className="paid"><th>{t.pay.paid}</th><td className="cl-amt">{money(p.paid, l)}</td></tr>
          <tr className={p.due > 0 ? 'due' : 'zero'}><th>{t.pay.due}</th><td className="cl-amt">{money(p.due, l)}</td></tr>
        </tbody>
      </table>
      {p.note && <div className="cl-paper-notes">{t.pay.note}: {p.note}</div>}
      <div className="cl-paper-sign">
        {p.updatedBy && <div className="cl-receipt-by"><small>{t.pay.receivedBy}</small><b>{p.updatedBy}</b></div>}
        <div className="cl-paper-sigline">{t.pay.stamp}</div>
      </div>
      <footer className="cl-paper-foot">
        <span>{d.print.printAddress}{d.print.printAddress && d.print.printPhone && ' · '}{d.print.printPhone && <span className="cl-num">{phoneText(d.print.printPhone)}</span>}</span>
        <span>{t.pay.thanks}</span>
        <span className="cl-paper-brand">MEDLINK</span>
      </footer>
    </article>
  );
}

/** Prints one prescription or receipt: renders it into a print-only layer, opens the print dialog, then removes it. */
export function usePrint(t: CText, l: L): [(d: PaperData) => void, (d: ReceiptData) => void, React.ReactNode] {
  const [job, setJob] = useState<{ rx: PaperData } | { receipt: ReceiptData } | null>(null);
  useEffect(() => {
    if (!job) return;
    const done = () => setJob(null);
    window.addEventListener('afterprint', done, { once: true });
    const id = window.setTimeout(() => window.print(), 80);
    return () => { window.clearTimeout(id); window.removeEventListener('afterprint', done); };
  }, [job]);
  const node = job ? createPortal(
    <div className="cl-print-root">{'rx' in job ? <Paper d={job.rx} t={t} l={l} /> : <ReceiptPaper d={job.receipt} t={t} l={l} />}</div>,
    document.body) : null;
  return [d => setJob({ rx: d }), d => setJob({ receipt: d }), node];
}
