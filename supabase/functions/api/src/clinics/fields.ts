// Field readers for the clinic panel's request bodies. A field that fails a rule answers 422 with the field's name,
// so the panel can point at it.
import { BadRequest, raw } from "../http.ts";
import { normalizePhone } from "./text.ts";

export class Invalid extends Error {
  constructor(readonly field: string, readonly code = "INVALID") {
    super(field);
    this.name = "Invalid";
  }
}

type Body = Record<string, unknown>;

/** Trimmed text; empty → null. Line breaks are kept (notes), other control characters are refused. */
export function text(b: Body, name: string, max: number, required = false): string | null {
  const v = raw(b, name);
  if (v === null || v === undefined) {
    if (required) throw new Invalid(name, "REQUIRED");
    return null;
  }
  if (typeof v !== "string") throw new BadRequest(name);
  const t = v.replace(/\r\n?/g, "\n").trim();
  if (t.length === 0) {
    if (required) throw new Invalid(name, "REQUIRED");
    return null;
  }
  if (t.length > max) throw new Invalid(name, "TOO_LONG");
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(t)) throw new Invalid(name);
  return t;
}

/** One line of text (names, titles): line breaks are refused too. */
export function line(b: Body, name: string, max: number, required = false): string | null {
  const t = text(b, name, max, required);
  if (t !== null && t.includes("\n")) throw new Invalid(name);
  return t === null ? null : t.replace(/\s+/g, " ");
}

export function oneOf<T extends string>(b: Body, name: string, values: readonly T[], required = false): T | null {
  const t = line(b, name, 40, required);
  if (t === null) return null;
  if (!(values as readonly string[]).includes(t)) throw new Invalid(name);
  return t as T;
}

export function phone(b: Body, name: string): string | null {
  const t = line(b, name, 30);
  if (t === null) return null;
  const p = normalizePhone(t);
  if (!/^\+?[0-9]{6,15}$/.test(p)) throw new Invalid(name);
  return p;
}

export function num(b: Body, name: string, min: number, max: number, decimals = 0): number | null {
  const v = raw(b, name);
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v.trim()) ? Number(v.trim()) : NaN;
  if (!Number.isFinite(n) || n < min || n > max) throw new Invalid(name);
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}

export function flag(b: Body, name: string): boolean | null {
  const v = raw(b, name);
  if (v === null || v === undefined) return null;
  if (typeof v !== "boolean") throw new BadRequest(name);
  return v;
}

export const isDate = (s: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};

export function date(b: Body, name: string, min = "1900-01-01", max = "2200-12-31"): string | null {
  const t = line(b, name, 10);
  if (t === null) return null;
  if (!isDate(t) || t < min || t > max) throw new Invalid(name);
  return t;
}

/** An instant (ISO 8601 with a zone). */
export function instant(b: Body, name: string): Date | null {
  const t = line(b, name, 40);
  if (t === null) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$/.test(t)) throw new Invalid(name);
  const d = new Date(t);
  if (Number.isNaN(d.getTime())) throw new Invalid(name);
  return d;
}

export function object(b: Body, name: string): Body | null {
  const v = raw(b, name);
  if (v === null || v === undefined) return null;
  if (typeof v !== "object" || Array.isArray(v)) throw new BadRequest(name);
  return v as Body;
}

export function list(b: Body, name: string, max: number): Body[] {
  const v = raw(b, name);
  if (v === null || v === undefined) return [];
  if (!Array.isArray(v) || v.some((x) => x === null || typeof x !== "object" || Array.isArray(x))) throw new BadRequest(name);
  if (v.length > max) throw new Invalid(name, "TOO_MANY");
  return v as Body[];
}

export const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(s);
