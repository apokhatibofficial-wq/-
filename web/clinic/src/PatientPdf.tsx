// The patient's whole file as a PDF, made in the browser: the clinic's letterhead on every page, the patient's details,
// allergies, medical history, every visit and every prescription. Each A4 page is drawn exactly as the browser shows
// it (Arabic included) and saved as a picture inside a small PDF written here, so no PDF library is needed.
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import type { ReactNode } from 'react';
import type { ClinicMe, PatientRecord, Payment, Prescription, Visit } from './api';
import { ageText, bmi, dateLong, dateShort, fileNo, money, phoneText, time, todayLocal, type L } from './format';
import { sig } from './Paper';
import type { CText } from './text';

const PageW = 794;   // A4 at 96 dpi
const PageH = 1123;
const Gap = 12;
const Scale = 2;     // drawn at twice the size so print and zoom stay sharp

type Unit = { whole: ReactNode; parts?: ReactNode[]; keepNext?: boolean };

export async function downloadPatientPdf(rec: PatientRecord, me: ClinicMe, t: CText, l: L): Promise<void> {
  const { toCanvas } = await import('html-to-image');
  const dir = l === 'ar' ? 'rtl' : 'ltr';
  const print = me.print ?? { printName: me.clinic.name, printSpecialty: null, printPhone: null, printAddress: null, printFooter: null };
  const units = buildUnits(rec, t, l);
  const head = <PageHead rec={rec} t={t} l={l} printName={print.printName} specialty={print.printSpecialty} />;
  const foot = (n: number, of: number) => <PageFoot t={t} l={l} n={n} of={of} address={print.printAddress} phone={print.printPhone} />;

  const host = document.createElement('div');
  host.className = 'cl-pdf-host';
  host.dir = dir;
  host.lang = l;
  document.body.appendChild(host);
  const root = createRoot(host);
  try {
    // 1. Measure: the room on a page, and the height of every block (whole, and in parts when one is taller than a page).
    flushSync(() => root.render(
      <>
        <div className="cl-pdf-page" data-probe="">{head}<div className="cl-pdf-body" data-room="" />{foot(1, 1)}</div>
        <div className="cl-pdf-measure" style={{ width: PageW }}>
          <div className="cl-pdf-col">
            {units.map((u, i) => (
              <div key={i}>
                <div data-u={i}>{u.whole}</div>
                {u.parts?.map((p, j) => <div key={j} data-p={`${i}.${j}`}>{p}</div>)}
              </div>
            ))}
          </div>
        </div>
      </>,
    ));
    if (document.fonts) await document.fonts.ready;
    const room = (host.querySelector('[data-room]') as HTMLElement).clientHeight;
    const height = (sel: string) => (host.querySelector(sel) as HTMLElement).getBoundingClientRect().height;
    const blocks: { node: ReactNode; h: number; keepNext: boolean }[] = [];
    units.forEach((u, i) => {
      const h = height(`[data-u="${i}"]`);
      if (h <= room || !u.parts?.length) blocks.push({ node: u.whole, h, keepNext: !!u.keepNext });
      else u.parts.forEach((p, j) => blocks.push({ node: p, h: height(`[data-p="${i}.${j}"]`), keepNext: j < u.parts!.length - 1 }));
    });

    // 2. Fill the pages in order; a heading stays with the block after it.
    const pages: ReactNode[][] = [[]];
    let used = 0;
    blocks.forEach((b, i) => {
      const next = b.keepNext ? blocks[i + 1] : undefined;
      const need = (used ? Gap : 0) + b.h + (next ? Gap + next.h : 0);
      if (used > 0 && used + need > room) { pages.push([]); used = 0; }
      pages[pages.length - 1].push(b.node);
      used += (used ? Gap : 0) + b.h;
    });

    // 3. Draw each page and keep it as a JPEG.
    flushSync(() => root.render(
      <>{pages.map((p, i) => (
        <div key={i} className="cl-pdf-page" data-page="">
          {head}
          <div className="cl-pdf-body"><div className="cl-pdf-col">{p.map((n, j) => <div key={j}>{n}</div>)}</div></div>
          {foot(i + 1, pages.length)}
        </div>
      ))}</>,
    ));
    if (document.fonts) await document.fonts.ready;
    const els = Array.from(host.querySelectorAll<HTMLElement>('[data-page]'));
    const fontEmbedCSS = await embeddedFonts();
    const jpegs: Uint8Array[] = [];
    for (const el of els) {
      const canvas = await toCanvas(el, { pixelRatio: Scale, backgroundColor: '#ffffff', width: PageW, height: PageH, fontEmbedCSS, cacheBust: false });
      jpegs.push(await jpegOf(canvas));
    }
    save(pdfOf(jpegs, PageW * Scale, PageH * Scale), `medlink-file-${fileNo(rec.patient.fileNo)}-${todayLocal()}.pdf`);
  } finally {
    root.unmount();
    host.remove();
  }
}

// ---------------------------------------------------------------- content

function buildUnits(rec: PatientRecord, t: CText, l: L): Unit[] {
  const p = rec.patient;
  const today = todayLocal();
  const age = ageText(p.birthDate, today, l, p.birthDateEstimated);
  const u: Unit[] = [];
  const rows: [string, string | null][] = [
    [t.f.fullName, p.fullName],
    [t.rxFile, fileNo(p.fileNo)],
    [t.f.sex, p.sex ? (p.sex === 'male' ? t.f.male : t.f.female) : null],
    [t.f.birthDate, p.birthDate ? (p.birthDateEstimated ? age : `${dateLong(p.birthDate + 'T12:00:00', l)} · ${age}`) : null],
    [t.f.blood, p.bloodType],
    [t.f.phone, p.phone ? phoneText(p.phone) : null],
    [t.f.phone2, p.phone2 ? phoneText(p.phone2) : null],
    [t.f.nationalId, p.nationalId],
    [t.f.insuranceNo, p.insuranceNo],
    [t.f.marital, p.maritalStatus ? t.f[p.maritalStatus] : null],
    [t.f.occupation, p.occupation],
    [t.f.address, p.address],
    [t.fileOpened, dateLong(p.createdAt, l)],
  ];
  u.push({ whole: (
    <section className="cl-pdf-box">
      <h2 className="cl-pdf-h">{t.ux.pdfPatient}</h2>
      <dl className="cl-pdf-dl">
        {rows.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd><bdi>{v}</bdi></dd></div>)}
        {p.notes && <div className="wide"><dt>{t.f.notes}</dt><dd>{p.notes}</dd></div>}
      </dl>
    </section>
  ) });
  u.push({ whole: (
    <section className={'cl-pdf-box' + (rec.allergies.length ? ' cl-pdf-alert' : '')}>
      <h2 className="cl-pdf-h">{t.ux.pdfAllergies}</h2>
      {rec.allergies.length === 0 ? <p className="cl-pdf-muted">{t.noAllergies}</p> : (
        <ul className="cl-pdf-list">
          {rec.allergies.map(a => <li key={a.id}><b><bdi>{a.substance}</bdi></b> · {t.severity[a.severity]}{a.reaction && ` · ${a.reaction}`}</li>)}
        </ul>
      )}
    </section>
  ) });
  const conds = rec.conditions ?? [];
  const meds = rec.medications ?? [];
  u.push({ whole: (
    <div className="cl-pdf-two">
      <section className="cl-pdf-box">
        <h2 className="cl-pdf-h">{t.conditions}</h2>
        {conds.length === 0 ? <p className="cl-pdf-muted">{t.ux.pdfNone}</p> : (
          <ul className="cl-pdf-list">
            {conds.map(c => <li key={c.id}><b><bdi>{c.title}</bdi></b> · {t.kinds[c.kind]}{c.since && ` · ${t.since} ${c.since}`}{!c.active && ` · ${t.stopped}`}</li>)}
          </ul>
        )}
      </section>
      <section className="cl-pdf-box">
        <h2 className="cl-pdf-h">{t.meds}</h2>
        {meds.length === 0 ? <p className="cl-pdf-muted">{t.ux.pdfNone}</p> : (
          <ul className="cl-pdf-list">
            {meds.map(m => <li key={m.id}><b><bdi>{m.name}</bdi></b>{[m.dose, m.frequency].filter(Boolean).map(x => ` · ${x}`)}{!m.active && ` · ${t.stopped}`}</li>)}
          </ul>
        )}
      </section>
    </div>
  ) });

  const visits = rec.visits ?? [];
  u.push({ whole: <h2 className="cl-pdf-section">{t.ux.pdfVisits} <span>({visits.length})</span></h2>, keepNext: visits.length > 0 });
  if (visits.length === 0) u.push({ whole: <p className="cl-pdf-muted">{t.ux.pdfNone}</p> });
  const paid = new Map((rec.payments ?? []).filter(x => x.payment).map(x => [x.visitId, x.payment!]));
  for (const v of visits) u.push(visitUnit(v, t, l, paid.get(v.id) ?? null));

  const rxs = rec.prescriptions ?? [];
  u.push({ whole: <h2 className="cl-pdf-section">{t.ux.pdfRx} <span>({rxs.length})</span></h2>, keepNext: rxs.length > 0 });
  if (rxs.length === 0) u.push({ whole: <p className="cl-pdf-muted">{t.ux.pdfNone}</p> });
  for (const rx of rxs) u.push(rxUnit(rx, t, l));

  const tot = rec.paymentTotals;
  if (tot && paid.size > 0) {
    u.push({ whole: (
      <section className="cl-pdf-box">
        <h2 className="cl-pdf-h">{t.pay.tab}</h2>
        <dl className="cl-pdf-dl">
          <div><dt>{t.pay.totalFee}</dt><dd className="cl-amt">{money(tot.fee, l)}</dd></div>
          <div><dt>{t.pay.totalPaid}</dt><dd className="cl-amt">{money(tot.paid, l)}</dd></div>
          <div><dt>{t.pay.totalDue}</dt><dd className="cl-amt" style={tot.due > 0 ? { color: "#a3141b" } : undefined}>{money(tot.due, l)}</dd></div>
        </dl>
      </section>
    ) });
  }
  return u;
}

function visitUnit(v: Visit, t: CText, l: L, pay: Payment | null): Unit {
  const vt = v.vitals;
  const vit: string[] = [];
  if (vt.bpSys && vt.bpDia) vit.push(`${t.vitals.bp} ${vt.bpSys}/${vt.bpDia} ${t.units.bp}`);
  if (vt.pulse) vit.push(`${t.vitals.pulse} ${vt.pulse} ${t.units.pulse}`);
  if (vt.tempC) vit.push(`${t.vitals.temp} ${vt.tempC}${t.units.temp}`);
  if (vt.spo2) vit.push(`${t.vitals.spo2} ${vt.spo2}${t.units.spo2}`);
  if (vt.weightKg) vit.push(`${t.vitals.weight} ${vt.weightKg} ${t.units.weight}`);
  if (vt.heightCm) vit.push(`${t.vitals.height} ${vt.heightCm} ${t.units.height}`);
  const b = bmi(vt.weightKg, vt.heightCm);
  if (b) vit.push(`${t.vitals.bmi} ${b}`);
  if (vt.glucose) vit.push(`${t.vitals.glucose} ${vt.glucose} ${t.units.glucose}`);
  const head = (
    <div className="cl-pdf-visit-head">
      <b>{dateLong(v.visitAt, l)}</b>
      <span className="cl-num">{time(v.visitAt, l)}</span>
      {v.doctorName && <span>{t.ux.pdfDoctor}: {v.doctorName}</span>}
    </div>
  );
  const dx = v.diagnosis ? <div className="cl-pdf-dx"><small>{t.sections.diagnosis}</small><span>{v.diagnosis}</span></div> : null;
  const vitals = vit.length ? <div className="cl-pdf-vitals"><small>{t.ux.pdfVitals}</small>{vit.map(x => <span key={x}><bdi>{x}</bdi></span>)}</div> : null;
  const notes = ([[t.sections.complaint, v.complaint], [t.sections.history, v.history], [t.sections.examination, v.examination], [t.sections.plan, v.plan]] as [string, string | null][])
    .filter(([, x]) => x).map(([k, x]) => <div key={k} className="cl-pdf-note"><small>{k}</small><p>{x}</p></div>);
  const follow = v.followUp ? <div className="cl-pdf-note"><small>{t.followUp}</small><p>{dateLong(v.followUp + 'T12:00:00', l)}</p></div> : null;
  const payLine = pay ? (
    <div className="cl-pdf-vitals"><small>{t.pay.section}</small>
      <span>{t.pay.fee} {money(pay.fee, l)}</span><span>{t.pay.paid} {money(pay.paid, l)}</span>
      {pay.due > 0 && <span style={{ color: '#a3141b' }}>{t.pay.due} {money(pay.due, l)}</span>}
    </div>
  ) : null;
  return {
    whole: <article className="cl-pdf-box cl-pdf-visit">{head}{dx}{vitals}{payLine}{notes}{follow}</article>,
    parts: [
      <article key="h" className="cl-pdf-box cl-pdf-visit">{head}{dx}{vitals}{payLine}</article>,
      ...notes.map((n, i) => <article key={i} className="cl-pdf-box cl-pdf-visit cl-pdf-cont">{n}</article>),
      ...(follow ? [<article key="f" className="cl-pdf-box cl-pdf-visit cl-pdf-cont">{follow}</article>] : []),
    ],
  };
}

function rxUnit(rx: Prescription, t: CText, l: L): Unit {
  const head = (
    <div className="cl-pdf-visit-head">
      <span className="cl-pdf-rx">℞</span>
      <b>{dateShort(rx.issuedAt, l)}</b>
      {rx.doctorName && <span>{t.ux.pdfDoctor}: {rx.doctorName}</span>}
      {rx.voided && <span className="cl-pdf-void">{t.voided}{rx.voidReason && `: ${rx.voidReason}`}</span>}
      {!rx.voided && rx.sent && <span className="cl-pdf-sent">{t.ux.pdfPharmacy}: {rx.sent.pharmacyName ?? '—'} · {t.ph.status[rx.sent.status]}</span>}
    </div>
  );
  const items = rx.items.map((i, n) => (
    <li key={n} className={rx.voided ? 'void' : undefined}>
      <b><bdi>{i.drug}</bdi></b>
      {sig(i) && <span> · {sig(i)}</span>}
      {i.instructions && <span> · {i.instructions}</span>}
    </li>
  ));
  const notes = rx.notes ? <p className="cl-pdf-muted">{rx.notes}</p> : null;
  return {
    whole: <article className="cl-pdf-box">{head}<ol className="cl-pdf-items">{items}</ol>{notes}</article>,
    parts: [<article key="h" className="cl-pdf-box">{head}<ol className="cl-pdf-items">{items}</ol></article>, ...(notes ? [<article key="n" className="cl-pdf-box cl-pdf-cont">{notes}</article>] : [])],
  };
}

function PageHead({ rec, t, l, printName, specialty }: { rec: PatientRecord; t: CText; l: L; printName: string; specialty: string | null }) {
  return (
    <header className="cl-pdf-head">
      <div>
        <div className="cl-pdf-clinic">{printName}</div>
        {specialty && <div className="cl-pdf-spec">{specialty}</div>}
      </div>
      <div className="cl-pdf-who">
        <small>{t.ux.pdfTitle}</small>
        <b>{rec.patient.fullName}</b>
        <span>{t.rxFile} <span className="cl-num">{fileNo(rec.patient.fileNo)}</span> · {t.ux.pdfGenerated} {dateLong(new Date().toISOString(), l)}</span>
      </div>
    </header>
  );
}

function PageFoot({ t, n, of, address, phone }: { t: CText; l: L; n: number; of: number; address: string | null; phone: string | null }) {
  return (
    <footer className="cl-pdf-foot">
      <span>{t.ux.pdfConfidential}{address && ` · ${address}`}{phone && <> · <span className="cl-num">{phoneText(phone)}</span></>}</span>
      <span className="cl-pdf-pageno">{t.ux.pdfPage(n, of)}</span>
      <img src="/assets/clinic-medlink-logo.svg" alt="clinic.medlink" />
    </footer>
  );
}

// ---------------------------------------------------------------- fonts

/** The page's own fonts (served from this site), inlined so the drawn pages use them. Done here rather than by
 *  html-to-image, whose way of reading stylesheets is blocked by the site's security policy (base-uri 'none'). */
async function embeddedFonts(): Promise<string> {
  const wanted = /IBM Plex Sans|Amiri|Playfair/i;
  const rules: { css: string; urls: string[] }[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    let list: CSSRuleList;
    try { list = sheet.cssRules; } catch { continue; }
    for (const r of Array.from(list)) {
      if (!(r instanceof CSSFontFaceRule) || !wanted.test(r.style.getPropertyValue('font-family'))) continue;
      const base = sheet.href ?? location.href;
      const src = r.style.getPropertyValue('src');
      const woff2 = Array.from(src.matchAll(/url\(["']?([^"')]+)["']?\)\s*format\(["']?woff2/g)).map(m => new URL(m[1], base).href);
      if (!woff2.length) continue;
      rules.push({ css: r.cssText, urls: woff2 });
    }
  }
  const out = await Promise.all(rules.map(async ({ css, urls }) => {
    try {
      const buf = new Uint8Array(await (await fetch(urls[0])).arrayBuffer());
      let bin = '';
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      return css.replace(/src:[^;]+;/, `src: url(data:font/woff2;base64,${btoa(bin)}) format("woff2");`);
    } catch { return ''; }
  }));
  return out.join('\n');
}

// ---------------------------------------------------------------- PDF bytes

function jpegOf(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => canvas.toBlob(b => {
    if (!b) { reject(new Error('jpeg')); return; }
    b.arrayBuffer().then(x => resolve(new Uint8Array(x)), reject);
  }, 'image/jpeg', 0.9));
}

/** A minimal PDF: one A4 page per JPEG, each picture filling its page. */
export function pdfOf(jpegs: Uint8Array[], w: number, h: number): Blob {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let size = 0;
  const put = (x: string | Uint8Array) => { const b = typeof x === 'string' ? enc.encode(x) : x; chunks.push(b); size += b.length; };
  const obj = (n: number, body: () => void) => { offsets[n] = size; put(`${n} 0 obj\n`); body(); put('\nendobj\n'); };
  const pageCount = jpegs.length;
  const pageObj = (i: number) => 3 + i * 3;
  put('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  obj(1, () => put('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => put(`<< /Type /Pages /Count ${pageCount} /Kids [${jpegs.map((_, i) => `${pageObj(i)} 0 R`).join(' ')}] >>`));
  const A4W = 595.28, A4H = 841.89;
  jpegs.forEach((jpg, i) => {
    const p = pageObj(i);
    obj(p, () => put(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4W} ${A4H}] /Resources << /XObject << /Im0 ${p + 2} 0 R >> >> /Contents ${p + 1} 0 R >>`));
    const draw = `q ${A4W} 0 0 ${A4H} 0 0 cm /Im0 Do Q`;
    obj(p + 1, () => { put(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`); });
    obj(p + 2, () => {
      put(`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`);
      put(jpg);
      put('\nendstream');
    });
  });
  const info = 3 + pageCount * 3;
  obj(info, () => put('<< /Producer (MEDLINK clinic.medlink) /Title (Patient medical file) >>'));
  const xref = size;
  const count = info + 1;
  let table = `xref\n0 ${count}\n0000000000 65535 f \n`;
  for (let n = 1; n < count; n++) table += `${String(offsets[n]).padStart(10, '0')} 00000 n \n`;
  put(table);
  put(`trailer\n<< /Size ${count} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(chunks as BlobPart[], { type: 'application/pdf' });
}

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
