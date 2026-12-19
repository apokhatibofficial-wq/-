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

/** The letterhead both papers share: the clinic's name, its specialty, then a ruled band (doctor, or receipt details). */
function Letterhead({ print, children }: { print: PrintSettings; children: React.ReactNode }) {
  return (
    <header className="cl-paper-head">
      <div className="cl-paper-clinic">{print.printName}</div>
      {print.printSpecialty && <div className="cl-paper-spec">{print.printSpecialty}</div>}
      <div className="cl-paper-band">{children}</div>
    </header>
  );
}

function Foot({ print, extra }: { print: PrintSettings; extra: string | null }) {
  return (
    <footer className="cl-paper-foot">
      <div className="cl-paper-foot-main">
        {print.printAddress && <span>{print.printAddress}</span>}
        {print.printPhone && <span><span className="cl-num">{phoneText(print.printPhone)}</span></span>}
      </div>
      {extra && <div className="cl-paper-foot-extra">{extra}</div>}
      <div className="cl-paper-brand">MEDLINK</div>
    </footer>
  );
}

function Field({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return <div className={'cl-paper-field' + (wide ? ' wide' : '')}><small>{label}</small><b>{children}</b></div>;
}

export function Paper({ d, t, l }: { d: PaperData; t: CText; l: L }) {
  const age = ageText(d.patient.birthDate, todayLocal(), l, d.patient.birthDateEstimated);
  return (
    <article className="cl-paper" dir={l === 'ar' ? 'rtl' : 'ltr'}>
      <Letterhead print={d.print}>
        {d.doctorName && <b>{d.doctorName}</b>}
        {d.doctorTitle && <span>{d.doctorTitle}</span>}
        {d.licenseNo && <span>{t.rxLicense} <span className="cl-num">{d.licenseNo}</span></span>}
      </Letterhead>
      <section className="cl-paper-pt">
        <Field label={t.rxPatient} wide>{d.patient.fullName}</Field>
        <Field label={t.rxAge}>{age ?? '—'}</Field>
        <Field label={t.rxDate}>{dateLong(d.issuedAt, l)}</Field>
        <Field label={t.rxFile}><span className="cl-num">{fileNo(d.patient.fileNo)}</span></Field>
      </section>
      <div className="cl-paper-title"><span className="cl-paper-rx">℞</span><span className="cl-paper-title-t">{t.rxPaperTitle}</span><i /></div>
      <ol className="cl-paper-items">
        {d.items.map((i, n) => (
          <li key={n}>
            <span className="cl-paper-n cl-num">{n + 1}.</span>
            <div>
              <div className="cl-paper-drug"><bdi>{i.drug}</bdi></div>
              {(sig(i) || i.instructions) && (
                <div className="cl-paper-sig">
                  {sig(i)}{sig(i) && i.instructions && ' · '}{i.instructions && <span className="cl-paper-ins">{i.instructions}</span>}
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>
      {d.notes && <div className="cl-paper-notes">{d.notes}</div>}
      <div className="cl-paper-sign">
        {d.verify ? (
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
        ) : <span />}
        <div className="cl-paper-seal">
          <div className="cl-paper-stamp">{t.rxStamp}</div>
          <div className="cl-paper-sigline">{t.rxSignature}</div>
        </div>
      </div>
      <Foot print={d.print} extra={d.print.printFooter || null} />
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
      <Letterhead print={d.print}>
        <b>{t.pay.receipt}</b>
        <span>{t.pay.receiptNo} <span className="cl-num">{String(p.receiptNo).padStart(6, '0')}</span></span>
        <span>{dateLong(p.updatedAt, l)}</span>
      </Letterhead>
      <section className="cl-paper-pt">
        <Field label={t.pay.receivedFrom} wide>{d.patient.fullName}</Field>
        <Field label={t.rxFile}><span className="cl-num">{fileNo(d.patient.fileNo)}</span></Field>
        <Field label={t.pay.visitDate}>{dateLong(d.visitAt, l)}</Field>
        <Field label={t.pay.doctor}>{d.doctorName ?? '—'}</Field>
        {d.patient.insuranceNo && <Field label={t.f.insuranceNo} wide><bdi className="cl-num">{d.patient.insuranceNo}</bdi></Field>}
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
        {p.updatedBy ? <div className="cl-receipt-by"><small>{t.pay.receivedBy}</small><b>{p.updatedBy}</b></div> : <span />}
        <div className="cl-paper-seal">
          <div className="cl-paper-stamp">{t.rxStamp}</div>
          <div className="cl-paper-sigline">{t.pay.stamp}</div>
        </div>
      </div>
      <Foot print={d.print} extra={t.pay.thanks} />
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
