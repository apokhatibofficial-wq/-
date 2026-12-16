// Electronic prescriptions (owner's decisions, 2026-12-15).
//
// The company opens pharmacies and their pharmacists' accounts (/admin/pharmacies). A clinic picks the pharmacies it
// works with and, after asking the patient, the doctor sends a prescription to one of them (routes/clinic.ts). The
// pharmacy panel (pharmacy.<domain>, /pharmacy/*) shows what was sent to it, read from the clinics' own databases.
// The patient comes, gives their name and the 4-digit pickup code printed on the prescription (or the pharmacist scans
// its QR code); only then can the pharmacist mark it handed over, in full or in part. The doctor sees that in the
// patient's record.
import type { Hono } from "hono";
import { permission, route } from "../app.ts";
import { audit, isUniqueViolation, Scopes } from "../db.ts";
import { trySend } from "../email.ts";
import { body, type Ctx, deps, type Env, json, principal, raw, requireJsonType, str } from "../http.ts";
import { Ids } from "../security.ts";
import { invitePharmacyUser, isEmail, listPharmacyUsers, sendUserLink } from "../users.ts";
import { readRxToken, rxCodes } from "../clinics/rxcode.ts";
import { clinicActivity, type RxContent, rxFromClinic, RxWaitDays } from "../pharmacy/service.ts";
import { normalizePhone } from "../clinics/text.ts";
import { fixedTimeEquals } from "../security.ts";

const err = (c: Ctx, code: string, status: number, extra: Record<string, unknown> = {}) => json(c, { error: code, ...extra }, status);

/** Wrong pickup codes allowed for one prescription; after that only its QR code opens it. */
export const MaxCodeFailures = 5;

// ---------------------------------------------------------------- the company's side
interface PharmacyRow {
  id: string;
  name: string;
  city: string | null;
  address: string | null;
  phone: string | null;
  status: "active" | "suspended";
  created_at: Date;
  accounts: number;
  clinics: number;
  waiting: number;
}

const pharmacyDto = (r: PharmacyRow) => ({
  id: r.id, name: r.name, city: r.city, address: r.address, phone: r.phone, status: r.status,
  createdAt: r.created_at.toISOString(), accounts: r.accounts, clinics: r.clinics, waiting: r.waiting,
});

class Bad extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

function clean(b: Record<string, unknown>, name: string, max: number, required = false): string | null {
  const v = str(b, name);
  const t = (v ?? "").trim().replace(/\s+/g, " ");
  if (t === "") {
    if (required) throw new Bad(name.toUpperCase() + "_REQUIRED");
    return null;
  }
  if (t.length > max || /[\u0000-\u001f\u007f]/.test(t)) throw new Bad(name.toUpperCase() + "_INVALID");
  return t;
}

function parsePharmacy(b: Record<string, unknown>) {
  const phoneRaw = clean(b, "phone", 30);
  const phone = phoneRaw === null ? null : normalizePhone(phoneRaw);
  if (phone !== null && !/^\+?[0-9]{6,15}$/.test(phone)) throw new Bad("PHONE_INVALID");
  const status = str(b, "status");
  if (status !== null && status !== "active" && status !== "suspended") throw new Bad("STATUS_INVALID");
  return {
    name: clean(b, "name", 120, true)!,
    city: clean(b, "city", 80),
    address: clean(b, "address", 200),
    phone,
    status: (status ?? "active") as "active" | "suspended",
  };
}

async function onePharmacy(c: Ctx, id: string): Promise<PharmacyRow | null> {
  const [r] = await deps(c).db.run(Scopes.company, (tx) => tx<PharmacyRow[]>`
    SELECT ph.*, (SELECT count(*)::int FROM users u WHERE u.pharmacy_id = ph.id) AS accounts,
           (SELECT count(*)::int FROM clinic_pharmacies cp WHERE cp.pharmacy_id = ph.id) AS clinics,
           (SELECT count(*)::int FROM rx_routes r WHERE r.pharmacy_id = ph.id AND r.status = 'sent'
              AND r.sent_at > now() - make_interval(days => ${RxWaitDays})) AS waiting
    FROM pharmacies ph WHERE ph.id = ${id}`);
  return r ?? null;
}

export function pharmacyAdminRoutes(app: Hono<Env>) {
  route(app, "GET", "/admin/pharmacies", permission("ViewReports"), async (c) => {
    const rows = await deps(c).db.run(Scopes.company, (tx) => tx<PharmacyRow[]>`
      SELECT ph.*, (SELECT count(*)::int FROM users u WHERE u.pharmacy_id = ph.id) AS accounts,
             (SELECT count(*)::int FROM clinic_pharmacies cp WHERE cp.pharmacy_id = ph.id) AS clinics,
             (SELECT count(*)::int FROM rx_routes r WHERE r.pharmacy_id = ph.id AND r.status = 'sent'
                AND r.sent_at > now() - make_interval(days => ${RxWaitDays})) AS waiting
      FROM pharmacies ph ORDER BY ph.created_at DESC`);
    return json(c, { pharmacies: rows.map(pharmacyDto), panelUrl: deps(c).config.pharmacyWebUrl || null });
  });

  route(app, "POST", "/admin/pharmacies", permission("PharmaciesManage"), async (c) => {
    const p = principal(c);
    let input;
    try {
      input = parsePharmacy(await body(c));
    } catch (e) {
      if (e instanceof Bad) return err(c, e.code, 422);
      throw e;
    }
    const id = Ids.pharmacy();
    await deps(c).db.run(Scopes.company, async (tx) => {
      await tx`INSERT INTO pharmacies (id, name, city, address, phone, created_by)
               VALUES (${id}, ${input.name}, ${input.city}, ${input.address}, ${input.phone}, ${p.userId})`;
      await audit(tx, p.userId, null, "pharmacy_create", id);
    });
    return json(c, { pharmacy: pharmacyDto((await onePharmacy(c, id))!) }, 201);
  });

  // Details, or suspending (its pharmacists are signed out and it disappears from the clinics' lists).
  route(app, "PATCH", "/admin/pharmacies/:id", permission("PharmaciesManage"), async (c) => {
    const p = principal(c);
    const id = c.req.param("id")!;
    let input;
    try {
      input = parsePharmacy(await body(c));
    } catch (e) {
      if (e instanceof Bad) return err(c, e.code, 422);
      throw e;
    }
    const n = await deps(c).db.run(Scopes.company, async (tx) => {
      const r = await tx`UPDATE pharmacies SET name = ${input.name}, city = ${input.city}, address = ${input.address}, phone = ${input.phone},
                           status = ${input.status}, updated_at = now() WHERE id = ${id}`;
      if (r.count > 0) {
        await audit(tx, p.userId, null, input.status === "suspended" ? "pharmacy_suspend" : "pharmacy_edit", id);
        if (input.status === "suspended") {
          await tx`UPDATE sessions SET revoked_at = now(), revoke_reason = 'pharmacy_suspended'
                   WHERE revoked_at IS NULL AND user_id IN (SELECT id FROM users WHERE pharmacy_id = ${id})`;
        }
      }
      return r.count;
    });
    if (n === 0) return err(c, "NOT_FOUND", 404);
    return json(c, { pharmacy: pharmacyDto((await onePharmacy(c, id))!) });
  });

  route(app, "GET", "/admin/pharmacies/:id/accounts", permission("PharmaciesManage"), async (c) => {
    const id = c.req.param("id")!;
    if (!await onePharmacy(c, id)) return err(c, "NOT_FOUND", 404);
    const rows = await deps(c).db.run(Scopes.company, (tx) => listPharmacyUsers(tx, id));
    return json(c, {
      accounts: rows.map((u) => ({
        id: u.id, email: u.email, displayName: u.display_name, status: u.status, has2fa: u.has2fa,
        createdAt: u.created_at.toISOString(), lastSeenAt: u.last_seen_at?.toISOString() ?? null,
      })),
      panelUrl: deps(c).config.pharmacyWebUrl || null,
    });
  });

  route(app, "POST", "/admin/pharmacies/:id/accounts", permission("PharmaciesManage"), async (c) => {
    const d = deps(c);
    const p = principal(c);
    const id = c.req.param("id")!;
    if (!d.config.pharmacyWebUrl) return err(c, "NOT_CONFIGURED", 503);
    const b = await body(c);
    const email = (str(b, "email") ?? "").trim();
    const displayName = (str(b, "displayName") ?? "").trim().replace(/\s+/g, " ");
    if (!isEmail(email)) return err(c, "EMAIL_INVALID", 422);
    if (displayName.length < 2 || displayName.length > 120) return err(c, "NAME_REQUIRED", 422);
    if (!await onePharmacy(c, id)) return err(c, "NOT_FOUND", 404);
    let r;
    try {
      r = await d.db.run(Scopes.company, (tx) => invitePharmacyUser(d, tx, id, email, displayName, p.userId));
    } catch (e) {
      if (isUniqueViolation(e)) return err(c, "EMAIL_TAKEN", 409);
      throw e;
    }
    if (r.error !== null) return err(c, r.error, 409);
    return json(c, { id: r.userId, emailSent: await trySend(d.email, r.mail) }, 201);
  });

  // A new activation or password-reset link (a lost phone, a forgotten password). Never from a WhatsApp message alone.
  route(app, "POST", "/admin/pharmacies/:id/accounts/:user/link", permission("PharmaciesManage"), async (c) => {
    requireJsonType(c);
    const d = deps(c);
    const p = principal(c);
    const id = c.req.param("id")!, userId = c.req.param("user")!;
    const mail = await d.db.run(Scopes.company, async (tx) => {
      const [u] = await tx<{ id: string; email: string; status: string }[]>`
        SELECT id, email::text AS email, status FROM users WHERE id = ${userId} AND pharmacy_id = ${id} FOR UPDATE`;
      if (!u || u.status === "disabled") return null;
      return await sendUserLink(d, tx, { ...u, roles: [], department_ids: [], has2fa: false, created_at: new Date(), last_seen_at: null }, null, p);
    });
    if (mail === null) return err(c, "NOT_FOUND", 404);
    return json(c, { status: "ok", emailSent: await trySend(d.email, mail) });
  });
}

// ---------------------------------------------------------------- the pharmacy panel
interface RouteRow {
  id: string;
  clinic_id: string;
  rx_id: string;
  status: "sent" | "dispensed" | "partial" | "cancelled";
  sent_at: Date;
  dispensed_at: Date | null;
  dispensed_by_name: string | null;
  dispensed_items: number[] | null;
  code_failures: number;
}

function pharmacyOf(c: Ctx): string {
  const p = principal(c);
  if (p.scope !== "pharmacy" || !p.pharmacyId) throw new Error("pharmacy route without a pharmacy principal");
  return p.pharmacyId;
}

async function clinicNames(c: Ctx, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  // System scope: a pharmacy may not list clinics, only learn the names of those that sent it a prescription.
  const rows = await deps(c).db.run(Scopes.system, (tx) => tx<{ id: string; name: string }[]>`SELECT id, name FROM clinics WHERE id = ANY(${ids})`);
  return new Map(rows.map((r) => [r.id, r.name]));
}

/** The routing rows with their prescriptions, read from each clinic's database (one query per clinic). */
async function withContent(c: Ctx, rows: RouteRow[]) {
  const d = deps(c);
  const byClinic = new Map<string, string[]>();
  for (const r of rows) byClinic.set(r.clinic_id, [...(byClinic.get(r.clinic_id) ?? []), r.rx_id]);
  const content = new Map<string, Map<string, RxContent> | null>();
  await Promise.all([...byClinic].map(async ([clinicId, ids]) => content.set(clinicId, await rxFromClinic(d, clinicId, ids))));
  const names = await clinicNames(c, [...byClinic.keys()]);
  return rows.map((r) => {
    const m = content.get(r.clinic_id);
    const rx = m ? m.get(r.rx_id) ?? null : null;
    return {
      id: r.id,
      status: r.status,
      sentAt: r.sent_at.toISOString(),
      dispensedAt: r.dispensed_at?.toISOString() ?? null,
      dispensedBy: r.dispensed_by_name,
      dispensedItems: r.dispensed_items,
      codeLocked: r.code_failures >= MaxCodeFailures,
      clinic: { name: names.get(r.clinic_id) ?? "" },
      unavailable: m === null,
      rx,
    };
  });
}

const routeSelect = `id, clinic_id, rx_id::text AS rx_id, status, sent_at, dispensed_at, dispensed_by_name, dispensed_items, code_failures`;

export function pharmacyPanelRoutes(app: Hono<Env>) {
  route(app, "GET", "/pharmacy/me", permission("PharmacyDispense"), async (c) => {
    const p = principal(c);
    const id = pharmacyOf(c);
    const [r] = await deps(c).db.run(Scopes.pharmacy(id), (tx) => tx<{ name: string; city: string | null; display_name: string | null }[]>`
      SELECT ph.name, ph.city, (SELECT display_name FROM users WHERE id = ${p.userId}) AS display_name FROM pharmacies ph WHERE ph.id = ${id}`);
    return json(c, {
      pharmacy: { id, name: r?.name ?? "", city: r?.city ?? null },
      me: { id: p.userId, email: p.email, displayName: r?.display_name ?? p.email },
      waitDays: RxWaitDays,
    });
  });

  // waiting: sent in the last 30 days and not yet handed over. done: handed over in the last 30 days.
  route(app, "GET", "/pharmacy/inbox", permission("PharmacyDispense"), async (c) => {
    const id = pharmacyOf(c);
    const done = c.req.query("view") === "done";
    const rows = await deps(c).db.run(Scopes.pharmacy(id), (tx) =>
      done
        ? tx<RouteRow[]>`SELECT ${tx.unsafe(routeSelect)} FROM rx_routes
            WHERE pharmacy_id = ${id} AND status IN ('dispensed', 'partial') AND dispensed_at > now() - make_interval(days => ${RxWaitDays})
            ORDER BY dispensed_at DESC LIMIT 200`
        : tx<RouteRow[]>`SELECT ${tx.unsafe(routeSelect)} FROM rx_routes
            WHERE pharmacy_id = ${id} AND status = 'sent' AND sent_at > now() - make_interval(days => ${RxWaitDays})
            ORDER BY sent_at DESC LIMIT 300`);
    return json(c, { entries: await withContent(c, rows) });
  });

  // A scanned QR code (camera or a handheld scanner typing the address): which of this pharmacy's prescriptions it is.
  route(app, "POST", "/pharmacy/scan", permission("PharmacyDispense"), async (c) => {
    const id = pharmacyOf(c);
    const text = (str(await body(c), "code") ?? "").trim();
    const token = text.slice(text.lastIndexOf("/") + 1).split(/[?#]/)[0];
    const t = token.length <= 100 ? await readRxToken(deps(c).config, token) : null;
    if (!t) return err(c, "NOT_FOUND", 404);
    const [r] = await deps(c).db.run(Scopes.pharmacy(id), (tx) => tx<RouteRow[]>`
      SELECT ${tx.unsafe(routeSelect)} FROM rx_routes
      WHERE pharmacy_id = ${id} AND clinic_id = ${t.clinicId} AND rx_id = ${t.rxId}::uuid ORDER BY sent_at DESC LIMIT 1`);
    if (!r) return err(c, "NOT_FOUND", 404);
    return json(c, { entry: (await withContent(c, [r]))[0], qrToken: token });
  });

  // Handing over. The patient proves the prescription is theirs with the pickup code, or the paper's QR code.
  route(app, "POST", "/pharmacy/rx/:route/dispense", permission("PharmacyDispense"), async (c) => {
    const d = deps(c);
    const p = principal(c);
    const id = pharmacyOf(c);
    const routeId = c.req.param("route")!;
    const b = await body(c);
    const code = (str(b, "pickupCode") ?? "").trim();
    const qrToken = (str(b, "qrToken") ?? "").trim();
    const itemsRaw = raw(b, "items");
    if (!Array.isArray(itemsRaw) || itemsRaw.length === 0 || itemsRaw.length > 30 || !itemsRaw.every((x) => Number.isInteger(x) && x >= 1 && x <= 30)) {
      return err(c, "ITEMS_REQUIRED", 422);
    }
    const items = [...new Set(itemsRaw as number[])].sort((a, b) => a - b);
    if (!/^[0-9]{4}$/.test(code) && qrToken === "") return err(c, "CODE_REQUIRED", 422);

    const [r] = await d.db.run(Scopes.pharmacy(id), (tx) => tx<RouteRow[]>`
      SELECT ${tx.unsafe(routeSelect)} FROM rx_routes WHERE id = ${routeId} AND pharmacy_id = ${id}`);
    if (!r) return err(c, "NOT_FOUND", 404);
    if (r.status !== "sent") return err(c, r.status === "cancelled" ? "RX_CANCELLED" : "ALREADY_DISPENSED", 409);
    if (r.sent_at.getTime() < d.now().getTime() - RxWaitDays * 86_400_000) return err(c, "RX_EXPIRED", 409);

    const codes = await rxCodes(d.config, r.clinic_id, r.rx_id);
    if (qrToken !== "") {
      if (!fixedTimeEquals(qrToken, codes.token)) return err(c, "WRONG_CODE", 422, { attemptsLeft: Math.max(0, MaxCodeFailures - r.code_failures) });
    } else {
      if (r.code_failures >= MaxCodeFailures) return err(c, "CODE_LOCKED", 423);
      if (!fixedTimeEquals(code, codes.pickupCode)) {
        const [f] = await d.db.run(Scopes.pharmacy(id), (tx) => tx<{ code_failures: number }[]>`
          UPDATE rx_routes SET code_failures = code_failures + 1 WHERE id = ${r.id} RETURNING code_failures`);
        await d.db.run(Scopes.pharmacy(id), (tx) => audit(tx, p.userId, null, "rx_code_wrong", r.id));
        const left = Math.max(0, MaxCodeFailures - f.code_failures);
        return err(c, left === 0 ? "CODE_LOCKED" : "WRONG_CODE", left === 0 ? 423 : 422, { attemptsLeft: left });
      }
    }

    // The prescription as it is now in the clinic's database: voided since it was sent, or fewer medicines.
    const m = await rxFromClinic(d, r.clinic_id, [r.rx_id]);
    if (m === null) return err(c, "CLINIC_DB_UNREACHABLE", 503);
    const rx = m.get(r.rx_id);
    if (!rx) return err(c, "NOT_FOUND", 404);
    if (rx.voided) {
      await d.db.run(Scopes.system, (tx) => tx`
        UPDATE rx_routes SET status = 'cancelled', cancelled_at = now(), cancel_reason = 'voided' WHERE id = ${r.id} AND status = 'sent'`);
      return err(c, "RX_VOIDED", 409);
    }
    const positions = rx.items.map((i) => i.position);
    if (!items.every((x) => positions.includes(x))) return err(c, "ITEMS_INVALID", 422);
    const full = positions.every((x) => items.includes(x));

    const [u] = await d.db.run(Scopes.pharmacy(id), (tx) => tx<{ display_name: string | null }[]>`SELECT display_name FROM users WHERE id = ${p.userId}`);
    const name = (u?.display_name ?? p.email).slice(0, 120);
    const done = await d.db.run(Scopes.pharmacy(id), async (tx) => {
      const x = await tx`
        UPDATE rx_routes SET status = ${full ? "dispensed" : "partial"}, dispensed_at = now(), dispensed_by = ${p.userId},
               dispensed_by_name = ${name}, dispensed_items = ${items}::smallint[]
        WHERE id = ${r.id} AND status = 'sent'`;
      if (x.count > 0) await audit(tx, p.userId, null, "rx_dispense", r.id, { items: items.length, full });
      return x.count > 0;
    });
    if (!done) return err(c, "ALREADY_DISPENSED", 409);
    await clinicActivity(d, r.clinic_id, p.userId, name, full ? "prescription_dispensed" : "prescription_partial", r.rx_id);
    const [after] = await d.db.run(Scopes.pharmacy(id), (tx) => tx<RouteRow[]>`SELECT ${tx.unsafe(routeSelect)} FROM rx_routes WHERE id = ${r.id}`);
    return json(c, { entry: (await withContent(c, [after]))[0] });
  });
}
