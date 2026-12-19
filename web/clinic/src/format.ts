// Dates, ages, names and numbers as the clinic panel shows them. Pure functions (tested in format.test.ts).
export type L = 'ar' | 'en';

const locale = (l: L) => (l === 'ar' ? 'ar-SY-u-nu-latn' : 'en-GB');

/** Whole years between a birth date (YYYY-MM-DD) and today (YYYY-MM-DD). */
export function ageYears(birth: string, today: string): number {
  const [by, bm, bd] = birth.split('-').map(Number);
  const [ty, tm, td] = today.split('-').map(Number);
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
}

/** Arabic counted nouns: 1 → "سنة واحدة", 2 → "سنتان", 3–10 → "3 سنوات", 11+ → "11 سنة". */
export function arCount(n: number, w: { one: string; two: string; few: string; many: string }): string {
  if (n === 1) return w.one;
  if (n === 2) return w.two;
  return `${n} ${n >= 3 && n <= 10 ? w.few : w.many}`;
}
const Years = { one: 'سنة واحدة', two: 'سنتان', few: 'سنوات', many: 'سنة' };
const Months = { one: 'شهر واحد', two: 'شهران', few: 'أشهر', many: 'شهرًا' };
const Days = { one: 'يوم واحد', two: 'يومان', few: 'أيام', many: 'يومًا' };

/** "46 سنة", "8 أشهر", "10 أيام" — months and days for babies. */
export function ageText(birth: string | null, today: string, l: L, estimated = false): string | null {
  if (!birth) return null;
  const y = ageYears(birth, today);
  const prefix = estimated ? '≈ ' : '';
  if (y >= 2) return prefix + (l === 'ar' ? arCount(y, Years) : `${y} y`);
  const b = new Date(birth + 'T00:00:00Z'), t = new Date(today + 'T00:00:00Z');
  const months = (t.getUTCFullYear() - b.getUTCFullYear()) * 12 + t.getUTCMonth() - b.getUTCMonth() - (t.getUTCDate() < b.getUTCDate() ? 1 : 0);
  if (months >= 1) return prefix + (l === 'ar' ? arCount(months, Months) : `${months} mo`);
  const days = Math.max(0, Math.round((t.getTime() - b.getTime()) / 86400000));
  return prefix + (l === 'ar' ? arCount(days, Days) : `${days} d`);
}

export const todayLocal = (d = new Date()) => {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
};

export const addDaysIso = (iso: string, n: number) => {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export function dateLong(iso: string, l: L): string {
  return new Date(iso).toLocaleDateString(locale(l), { day: 'numeric', month: 'long', year: 'numeric' });
}
export function dateDay(isoDate: string, l: L): string {
  return new Date(isoDate + 'T12:00:00').toLocaleDateString(locale(l), { weekday: 'long', day: 'numeric', month: 'long' });
}
export function dateShort(iso: string, l: L): string {
  return new Date(iso).toLocaleDateString(locale(l), { day: 'numeric', month: 'short', year: 'numeric' });
}
export function time(iso: string, l: L): string {
  return new Date(iso).toLocaleTimeString(locale(l), { hour: 'numeric', minute: '2-digit' });
}

/** "اليوم"، "أمس"، "قبل 5 أيام", or the date. */
export function relativeDay(iso: string, l: L, now = new Date()): string {
  const a = todayLocal(new Date(iso)), b = todayLocal(now);
  const days = Math.round((new Date(b + 'T00:00:00Z').getTime() - new Date(a + 'T00:00:00Z').getTime()) / 86400000);
  if (days === 0) return l === 'ar' ? 'اليوم' : 'Today';
  if (days === 1) return l === 'ar' ? 'أمس' : 'Yesterday';
  if (days === 2) return l === 'ar' ? 'قبل يومين' : '2 days ago';
  if (days > 2 && days < 7) return l === 'ar' ? `قبل ${days} أيام` : `${days} days ago`;
  return dateShort(iso, l);
}

/** File numbers are shown with leading zeros: 000123. */
export const fileNo = (n: number) => String(n).padStart(6, '0');

/** Up to two letters for the avatar: first letters of the first and last names. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(p => !/^(د\.?|dr\.?)$/i.test(p));
  if (parts.length === 0) return '·';
  const first = parts[0][0] ?? '';
  const last = parts.length > 1 ? parts[parts.length - 1][0] ?? '' : '';
  return (first + last).toUpperCase();
}

/** A stable hue per patient for the avatar, from the brand's blue family. */
export function avatarTone(id: string): number {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % 5;
}

/** Body-mass index from kg and cm, one decimal; null if either is missing. */
export function bmi(weightKg: number | null, heightCm: number | null): number | null {
  if (!weightKg || !heightCm) return null;
  const m = heightCm / 100;
  return Math.round((weightKg / (m * m)) * 10) / 10;
}

/** Phone numbers in groups for reading: 0944 123 456. */
export function phoneText(p: string | null): string {
  if (!p) return '';
  const plus = p.startsWith('+');
  const d = p.replace(/\D/g, '');
  if (!plus && d.length === 10) return `${d.slice(0, 4)} ${d.slice(4, 7)} ${d.slice(7)}`;
  if (plus && d.length >= 11) return `+${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6, 9)} ${d.slice(9)}`.trim();
  return p;
}

/** A whole amount in Syrian pounds with thousands separators: 50,000 ل.س / SYP 50,000. */
export function money(n: number, l: L): string {
  const v = Math.round(n).toLocaleString('en');
  return l === 'ar' ? `${v} ل.س` : `SYP ${v}`;
}

/** What a person typed as an amount (Arabic-Indic digits, separators) → a whole number, or null if empty or not one. */
export function parseAmount(s: string): number | null {
  const t = s.replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[,،٬\s]/g, '');
  if (!t) return null;
  return /^\d{1,13}$/.test(t) ? Number(t) : NaN;
}
