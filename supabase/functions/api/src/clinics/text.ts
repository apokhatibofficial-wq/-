// Search text for the clinic's patients. Arabic names are written many ways (أحمد / احمد, فاطمة / فاطمه, يحيى / يحيي,
// with or without diacritics), and phone numbers with Arabic-Indic digits: both the stored text and the search terms
// are folded the same way, so any spelling finds the patient.

const ArabicIndic = "٠١٢٣٤٥٦٧٨٩";
const Persian = "۰۱۲۳۴۵۶۷۸۹";

/** Folds letters, digits and spacing for search. */
export function foldSearch(s: string): string {
  let out = "";
  for (const ch of s.normalize("NFKC").toLowerCase()) {
    const a = ArabicIndic.indexOf(ch), p = Persian.indexOf(ch);
    if (a >= 0) out += String(a);
    else if (p >= 0) out += String(p);
    else if (/[ً-ٰٟۖ-ۭـ]/.test(ch)) continue; // diacritics and tatweel
    else if ("أإآٱ".includes(ch)) out += "ا";
    else if (ch === "ى") out += "ي";
    else if (ch === "ة") out += "ه";
    else if (ch === "ؤ") out += "و";
    else if (ch === "ئ") out += "ي";
    else if (/[\p{L}\p{N}]/u.test(ch)) out += ch;
    else out += " ";
  }
  return out.replace(/\s+/g, " ").trim();
}

/** Arabic-Indic digits to ASCII, then only digits and a leading +. */
export function normalizePhone(s: string): string {
  const t = s.trim();
  return (t.startsWith("+") ? "+" : "") + foldSearch(t).replace(/[^0-9]/g, "");
}

export function patientSearchText(p: { fullName: string; phone: string | null; phone2: string | null; nationalId: string | null; insuranceNo?: string | null; fileNo?: number }): string {
  return [foldSearch(p.fullName), p.phone ?? "", p.phone2 ?? "", p.nationalId ? foldSearch(p.nationalId) : "", p.insuranceNo ? foldSearch(p.insuranceNo) : ""]
    .filter((x) => x).join(" ").slice(0, 600);
}

/** The search terms: folded words; digits match phone numbers and file numbers. At most 5 terms. */
export function searchTerms(q: string): string[] {
  return foldSearch(q).split(" ").filter((t) => t.length > 0).slice(0, 5).map((t) => t.slice(0, 40));
}
