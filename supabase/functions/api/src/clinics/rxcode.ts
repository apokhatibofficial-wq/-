// What a printed prescription carries besides its contents (2026-12-15): a QR code and a 4-digit pickup code.
//
// The QR code opens medlink.website/rx/<token>. The token names the clinic and the prescription and is signed with a
// server key, so a made-up or altered code is refused before any clinic database is asked. It carries no patient name
// or other personal data. Anyone holding the paper can check there that the prescription is genuine and not voided;
// the page shows the clinic, the doctor, the date and how many medicines, never the patient or the medicines.
//
// The pickup code is what the patient tells a pharmacy together with their name (stage 2), so the medicines of one
// patient are not handed to another with the same name. Both are derived, not stored: nothing changes in the clinics'
// databases, and the same prescription always prints the same codes.
import type { Config } from "../config.ts";
import { fixedTimeEquals } from "../security.ts";

let keyCache: { from: Uint8Array; key: CryptoKey } | null = null;

async function key(config: Config): Promise<CryptoKey> {
  if (keyCache?.from !== config.sessionSigningKey) {
    const base = await crypto.subtle.importKey("raw", config.sessionSigningKey as BufferSource, "HKDF", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits(
      { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(), info: new TextEncoder().encode("medlink/rx/v1") },
      base,
      256,
    );
    keyCache = { from: config.sessionSigningKey, key: await crypto.subtle.importKey("raw", bits, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]) };
  }
  return keyCache.key;
}

async function mac(config: Config, label: string, clinicId: string, rxId: string): Promise<Uint8Array> {
  const msg = new TextEncoder().encode(`${label}|${clinicId}|${rxId}`);
  return new Uint8Array(await crypto.subtle.sign("HMAC", await key(config), msg));
}

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

export interface RxCodes {
  /** The last part of the QR code's address: <clinic ULID>-<prescription id, 32 hex>-<signature, 16 hex>. */
  token: string;
  /** Four digits, printed beside the QR code. */
  pickupCode: string;
}

export async function rxCodes(config: Config, clinicId: string, rxId: string): Promise<RxCodes> {
  const ulid = clinicId.slice(4);
  const id = rxId.replaceAll("-", "").toLowerCase();
  const sig = hex((await mac(config, "qr", clinicId, rxId.toLowerCase())).subarray(0, 8));
  const c = await mac(config, "pickup", clinicId, rxId.toLowerCase());
  const n = ((c[0] << 24) | (c[1] << 16) | (c[2] << 8) | c[3]) >>> 0;
  return { token: `${ulid}-${id}-${sig}`, pickupCode: String(n % 10000).padStart(4, "0") };
}

/** The clinic and prescription a token names, once its signature checks out; null for anything else. */
export async function readRxToken(config: Config, token: string): Promise<{ clinicId: string; rxId: string } | null> {
  const m = /^([0-9A-Z]{26})-([0-9a-f]{32})-([0-9a-f]{16})$/.exec(token);
  if (!m) return null;
  const clinicId = "cln_" + m[1];
  const h = m[2];
  const rxId = `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  const want = hex((await mac(config, "qr", clinicId, rxId)).subarray(0, 8));
  return fixedTimeEquals(want, m[3]) ? { clinicId, rxId } : null;
}
