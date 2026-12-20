// The printed prescription (A5): the clinic's letterhead, the doctor, the patient, ℞ and the medicines.
import { createPortal } from 'react-dom';
import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import type { Patient, Payment, PrintField, PrintSettings, RxItem } from './api';
import { ageText, dateLong, fileNo, money, phoneText, todayLocal, type L } from './format';
import type { CText } from './text';

export type PaperData = {
  print: PrintSettings;
  doctorName: string | null; doctorTitle: string | null; licenseNo: string | null;
  patient: Pick<Patient, 'fullName' | 'birthDate' | 'birthDateEstimated' | 'fileNo' | 'sex' | 'insuranceNo' | 'phone' | 'bloodType'>;
  issuedAt: string; items: RxItem[]; notes: string | null;
  /** From the visit and the file, for the details the clinic chose to print (diagnosis, weight, allergies). */
  extra?: { diagnosis: string | null; weightKg: number | null; allergies: string[] };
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

/** The prescription's artwork (from the clinic design), loaded ahead so the first print already has it. */
const Art = {
  head: '/assets/rx/medlink-head.png', cross: '/assets/rx/cross.png', foot: '/assets/rx/clinic-foot.png',
  male: '/assets/rx/patient-male.png', female: '/assets/rx/patient-female.png', pin: '/assets/rx/pin.png', phone: '/assets/rx/phone.png',
};
if (typeof window !== 'undefined') for (const src of Object.values(Art)) { const i = new Image(); i.src = src; }

function fieldValue(f: PrintField, d: PaperData, t: CText, l: L): string {
  const x = d.extra;
  switch (f) {
    case 'date': return dateLong(d.issuedAt, l);
    case 'fileNo': return fileNo(d.patient.fileNo);
    case 'phone': return d.patient.phone ? phoneText(d.patient.phone) : '—';
    case 'bloodType': return d.patient.bloodType ?? '—';
    case 'diagnosis': return x?.diagnosis ?? '—';
    case 'weight': return x?.weightKg != null ? `${x.weightKg} ${t.pf.kg}` : '—';
    case 'allergies': return !x ? '—' : x.allergies.length ? x.allergies.join(l === 'ar' ? '، ' : ', ') : t.pf.noAllergies;
  }
}

function Box({ label, children, ltr }: { label: string; children: React.ReactNode; ltr?: boolean }) {
  return <div className="cl-rxp-box"><small>{label}</small><b className={ltr ? 'cl-num' : undefined}>{children}</b></div>;
}

/** The printed prescription (A5), drawn to the clinic's design: letterhead, patient table, medicines, QR card, signature, footer. */
/** Up to 5 medicines in one column, up to 8 in two; a longer prescription continues on more sheets. */
const PerSheet = 8;
export function Paper({ d, t, l }: { d: PaperData; t: CText; l: L }) {
  const pages: RxItem[][] = [];
  for (let i = 0; i < d.items.length; i += PerSheet) pages.push(d.items.slice(i, i + PerSheet));
  if (pages.length <= 1) return <Sheet d={d} t={t} l={l} items={d.items} from={0} page={null} />;
  return <>{pages.map((items, i) => <Sheet key={i} d={d} t={t} l={l} items={items} from={i * PerSheet} page={[i + 1, pages.length]} />)}</>;
}

function Sheet({ d, t, l, items, from, page }: { d: PaperData; t: CText; l: L; items: RxItem[]; from: number; page: [number, number] | null }) {
  const age = ageText(d.patient.birthDate, todayLocal(), l, d.patient.birthDateEstimated);
  const fields = (d.print.printFields ?? ['date', 'fileNo']).slice(0, 2);
  const female = d.patient.sex === 'female';
  const gender = d.patient.sex === 'female' ? t.f.female : d.patient.sex === 'male' ? t.f.male : '—';
  const phones = (d.print.printPhone ?? '').split(/\s*[,،/|]\s*/).filter(Boolean).slice(0, 2);
  const ltrField = (f: PrintField) => f === 'fileNo' || f === 'phone' || f === 'bloodType' || f === 'weight';
  return (
    <article className={'cl-paper cl-rxp' + (items.length > 5 ? ' dense' : '')} dir={l === 'ar' ? 'rtl' : 'ltr'}>
      <header className="cl-rxp-head">
        <img className="cl-rxp-logo" src={Art.head} alt="MEDLINK" />
        <i className="cl-rxp-bar" />
        <div className="cl-rxp-clinic">
          <div className="cl-rxp-name">{d.print.printName}</div>
          {d.print.printSpecialty && <div className="cl-rxp-spec">{d.print.printSpecialty}</div>}
        </div>
        {d.print.printLogo
          ? <img className="cl-rxp-own" src={d.print.printLogo} alt="" />
          : <img className="cl-rxp-cross" src={Art.cross} alt="" />}
      </header>

      <section className="cl-rxp-table">
        <Box label={t.pf.name}>{d.patient.fullName}</Box>
        <Box label={t.pf.insurance} ltr>{d.patient.insuranceNo ? <bdi>{d.patient.insuranceNo}</bdi> : '—'}</Box>
        <Box label={t.pf.age}>{age ?? '—'}</Box>
        {fields[0] ? <Box label={t.pf[fields[0]]} ltr={ltrField(fields[0])}>{fieldValue(fields[0], d, t, l)}</Box> : <Box label="">{' '}</Box>}
        <Box label={t.pf.gender}>{gender}</Box>
        {fields[1] ? <Box label={t.pf[fields[1]]} ltr={ltrField(fields[1])}>{fieldValue(fields[1], d, t, l)}</Box> : <Box label="">{' '}</Box>}
      </section>

      {page && <div className="cl-rxp-page">{t.pf.page(page[0], page[1])}</div>}
      <ol className="cl-rxp-items" style={items.length > 5 ? { gridTemplateRows: `repeat(${Math.ceil(items.length / 2)}, auto)` } : undefined}>
        {items.map((i, n) => (
          <li key={n}>
            <span className="cl-rxp-n cl-num">{from + n + 1}.</span>
            <div>
              <div className="cl-rxp-drug"><bdi>{i.drug}</bdi></div>
              {(sig(i) || i.instructions) && (
                <div className="cl-rxp-sig">{sig(i)}{sig(i) && i.instructions && ' · '}{i.instructions}</div>
              )}
            </div>
          </li>
        ))}
      </ol>

      <div className="cl-rxp-bottom">
        <aside className="cl-rxp-card">
          <img className="cl-rxp-avatar" src={female ? Art.female : Art.male} alt="" />
          {d.verify === 'sample' || !d.verify
            ? <div className="cl-rxp-qr cl-rxp-qr-sample">{d.verify ? 'QR' : ''}</div>
            : <QrSvg text={rxCheckUrl(d.verify.qrToken)} />}
          {d.verify && <p>{t.rxScanToCheck}<br />{t.rxPickupCode}</p>}
          {d.verify && <b className="cl-num">{d.verify === 'sample' ? '0000' : d.verify.pickupCode}</b>}
        </aside>
        <div className="cl-rxp-side">
          {d.notes && <div className="cl-rxp-notes">{d.notes}</div>}
          {d.print.printFooter && <div className="cl-rxp-footnote">{d.print.printFooter}</div>}
          <div className="cl-rxp-sign">
            {d.doctorName && <b>{d.doctorName}</b>}
            {d.doctorTitle && <small>{d.doctorTitle}</small>}
            {d.licenseNo && <small>{t.rxLicense} <bdi className="cl-num">{d.licenseNo}</bdi></small>}
            {!fields.includes('date') && <small>{dateLong(d.issuedAt, l)}</small>}
            <i />
            <span>{t.pf.signature}</span>
          </div>
        </div>
      </div>

      <footer className="cl-rxp-foot">
        <img className="cl-rxp-footlogo" src={Art.foot} alt="MEDLINK CLINIC" />
        <div className="cl-rxp-footname">{d.print.printName}</div>
        <div className="cl-rxp-contact">
          {d.print.printAddress && <span><img src={Art.pin} alt="" />{d.print.printAddress}</span>}
          {phones.map((ph, i) => <span key={i}><img src={Art.phone} alt="" /><bdi className="cl-num">{phoneText(ph)}</bdi></span>)}
        </div>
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
    // The artwork must be decoded before the print dialog takes its snapshot.
    let live = true;
    const id = window.setTimeout(() => {
      const imgs = Array.from(document.querySelectorAll<HTMLImageElement>('.cl-print-root img'));
      void Promise.all(imgs.map(i => i.decode().catch(() => undefined))).then(() => { if (live) window.print(); });
    }, 80);
    return () => { live = false; window.clearTimeout(id); window.removeEventListener('afterprint', done); };
  }, [job]);
  const node = job ? createPortal(
    <div className="cl-print-root">{'rx' in job ? <Paper d={job.rx} t={t} l={l} /> : <ReceiptPaper d={job.receipt} t={t} l={l} />}</div>,
    document.body) : null;
  return [d => setJob({ rx: d }), d => setJob({ receipt: d }), node];
}
