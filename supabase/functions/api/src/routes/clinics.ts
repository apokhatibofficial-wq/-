// Clinic records, phase 1 (owner's decisions, 2026-12-09): the company console registers a clinic, then a company
// employee sits with the clinic's manager, who connects the clinic's OWN Supabase account and Google Drive. MEDLINK
// then creates the clinic's free project, applies the clinic schema, and makes a MEDLINK folder in the Drive.
// The connect links are single-use and can be opened on any device (for example the manager's phone), so the
// employee's browser is never signed in to the clinic's accounts.
import type { Hono } from "hono";
import { anonymous, permission, route } from "../app.ts";
import { audit, Scopes } from "../db.ts";
import { body, type Ctx, deps, type Env, json, principal, requireJsonType, str } from "../http.ts";
import { Ids } from "../security.ts";
import { trySend } from "../email.ts";
import { isUniqueViolation } from "../db.ts";
import { Roles } from "../permissions.ts";
import { inviteClinicUser, isEmail, listClinicUsers, sendUserLink } from "../users.ts";
import { DefaultRegion, ProviderError, Regions, Supabase } from "../clinics/providers.ts";
import {
  accessToken,
  checkClinic,
  type ClinicRow,
  clinicDto,
  clinicSelect,
  createProject,
  finishConnect,
  type Provider,
  startConnect,
} from "../clinics/service.ts";

const err = (c: Ctx, code: string, status: number) => json(c, { error: code }, status);

class Invalid extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

function parseClinic(b: Record<string, unknown>) {
  const clean = (v: string | null) => (v === null ? null : v.trim().length === 0 ? null : v.trim());
  const name = clean(str(b, "name"));
  if (name === null || name.length > 120) throw new Invalid("NAME_REQUIRED");
  const ownerName = clean(str(b, "ownerName"));
  if (ownerName !== null && ownerName.length > 120) throw new Invalid("OWNER_NAME_INVALID");
  let phone = clean(str(b, "phone"));
  if (phone !== null) {
    phone = phone.replace(/[\s()-]/g, "");
    if (!/^\+?[0-9]{6,15}$/.test(phone)) throw new Invalid("PHONE_INVALID");
  }
  const email = clean(str(b, "email"));
  if (email !== null && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) throw new Invalid("EMAIL_INVALID");
  return { name, ownerName, phone, email };
}

function providerFailure(c: Ctx, e: unknown): Response {
  if (!(e instanceof ProviderError)) throw e;
  // The clinic took the access back, or the server is not set up for it: the console shows what to do.
  const status = e.code === "NOT_CONFIGURED" ? 503 : e.code.endsWith("_NOT_CONNECTED") ? 409 : 502;
  return json(c, e.detail ? { error: e.code, detail: e.detail } : { error: e.code }, status);
}

const page = (ok: boolean, title: string, text: string) => `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>MEDLINK</title><style>
body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif;background:#f4f7fb;color:#0f2742;display:grid;place-items:center;min-height:100vh}
main{background:#fff;border-radius:16px;padding:32px 28px;max-width:420px;margin:16px;box-shadow:0 8px 30px rgba(15,39,66,.08);text-align:center}
.i{width:56px;height:56px;border-radius:50%;display:grid;place-items:center;margin:0 auto 16px;font-size:28px;color:#fff;background:${ok ? "#16a34a" : "#dc2626"}}
h1{font-size:20px;margin:0 0 8px}p{margin:0;line-height:1.7;color:#475569}</style></head>
<body><main><div class="i">${ok ? "✓" : "!"}</div><h1>${title}</h1><p>${text}</p></main></body></html>`;

const escape = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

const CallbackText: Record<string, [string, string]> = {
  CONNECTED: ["تم الربط", "تم ربط الحساب بعيادة {clinic}. يمكنك إغلاق هذه الصفحة والعودة إلى لوحة MEDLINK."],
  CANCELLED: ["لم يتم الربط", "أُلغيت الموافقة. اطلب من موظف MEDLINK رابطًا جديدًا إن أردت المحاولة مرة أخرى."],
  LINK_INVALID: ["الرابط غير صالح", "هذا الرابط مستخدم أو انتهت صلاحيته (30 دقيقة). اطلب رابطًا جديدًا من لوحة MEDLINK."],
  GOOGLE_SCOPE_MISSING: ["لم يتم الربط", "يجب السماح لـ MEDLINK بإنشاء ملفاتها في Google Drive. أعد المحاولة بالموافقة على كل الأذونات."],
  GOOGLE_NO_REFRESH_TOKEN: ["لم يتم الربط", "لم يمنح Google إذنًا دائمًا. أزل MEDLINK من أذونات حساب Google ثم أعد الربط."],
};

function callback(p: Provider) {
  return async (c: Ctx) => {
    const r = await finishConnect(deps(c), p, {
      state: c.req.query("state") ?? "",
      code: c.req.query("code") ?? "",
      error: c.req.query("error") ?? "",
    });
    const [title, text] = CallbackText[r.code] ?? ["لم يتم الربط", `حدث خطأ أثناء الربط (${r.code}). أعد المحاولة من لوحة MEDLINK.`];
    const html = page(r.ok, title, escape(text).replace("{clinic}", escape(r.clinicName ?? "")));
    return new Response(html, {
      status: r.ok ? 200 : 400,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      },
    });
  };
}

async function one(c: Ctx, id: string) {
  const [row] = await deps(c).db.run(Scopes.company, (tx) => tx<ClinicRow[]>`${clinicSelect(tx)} WHERE c.id = ${id}`);
  return row ?? null;
}

export function clinicRoutes(app: Hono<Env>) {
  route(app, "GET", "/admin/clinics", permission("ViewReports"), async (c) => {
    const d = deps(c);
    const rows = await d.db.run(Scopes.company, (tx) => tx<ClinicRow[]>`${clinicSelect(tx)} ORDER BY c.created_at DESC`);
    return json(c, {
      clinics: rows.map(clinicDto),
      setup: {
        supabase: d.config.supabaseOauth !== null && d.config.apiPublicUrl !== "",
        google: d.config.googleOauth !== null && d.config.apiPublicUrl !== "",
      },
      regions: Regions,
      defaultRegion: DefaultRegion,
    });
  });

  route(app, "POST", "/admin/clinics", permission("ClinicsManage"), async (c) => {
    const p = principal(c);
    let input;
    try {
      input = parseClinic(await body(c));
    } catch (e) {
      if (e instanceof Invalid) return err(c, e.code, 422);
      throw e;
    }
    const id = Ids.clinic();
    await deps(c).db.run(Scopes.company, async (tx) => {
      await tx`INSERT INTO clinics (id, name, owner_name, phone, email, created_by)
               VALUES (${id}, ${input.name}, ${input.ownerName}, ${input.phone}, ${input.email}, ${p.userId})`;
      await audit(tx, p.userId, null, "clinic_create", id);
    });
    return json(c, { clinic: clinicDto((await one(c, id))!) }, 201);
  });

  route(app, "PATCH", "/admin/clinics/:id", permission("ClinicsManage"), async (c) => {
    const p = principal(c);
    const id = c.req.param("id")!;
    let input;
    try {
      input = parseClinic(await body(c));
    } catch (e) {
      if (e instanceof Invalid) return err(c, e.code, 422);
      throw e;
    }
    const n = await deps(c).db.run(Scopes.company, async (tx) => {
      const r = await tx`UPDATE clinics SET name = ${input.name}, owner_name = ${input.ownerName}, phone = ${input.phone},
                           email = ${input.email}, updated_at = now() WHERE id = ${id}`;
      if (r.count > 0) await audit(tx, p.userId, null, "clinic_edit", id);
      return r.count;
    });
    if (n === 0) return err(c, "NOT_FOUND", 404);
    return json(c, { clinic: clinicDto((await one(c, id))!) });
  });

  // Only a clinic without a server can be removed: once its project exists, the registry holds the only copy of
  // its database password and the grants MEDLINK needs to reach it.
  route(app, "DELETE", "/admin/clinics/:id", permission("ClinicsManage"), async (c) => {
    requireJsonType(c);
    const p = principal(c);
    const id = c.req.param("id")!;
    const r = await deps(c).db.run(Scopes.company, async (tx) => {
      const [row] = await tx<{ supabase_ref: string | null }[]>`SELECT supabase_ref FROM clinics WHERE id = ${id} FOR UPDATE`;
      if (!row) return "NOT_FOUND";
      if (row.supabase_ref !== null) return "CLINIC_HAS_SERVER";
      const [{ accounts }] = await tx<{ accounts: boolean }[]>`SELECT EXISTS (SELECT 1 FROM users WHERE clinic_id = ${id}) AS accounts`;
      if (accounts) return "CLINIC_HAS_ACCOUNTS";
      await tx`DELETE FROM clinics WHERE id = ${id}`;
      await audit(tx, p.userId, null, "clinic_delete", id);
      return "OK";
    });
    if (r === "NOT_FOUND") return err(c, r, 404);
    if (r === "CLINIC_HAS_SERVER" || r === "CLINIC_HAS_ACCOUNTS") return err(c, r, 409);
    return c.body(null, 204);
  });

  for (const provider of ["supabase", "google"] as const) {
    route(app, "POST", `/admin/clinics/:id/connect/${provider}`, permission("ClinicsManage"), async (c) => {
      requireJsonType(c);
      const id = c.req.param("id")!;
      if (!await one(c, id)) return err(c, "NOT_FOUND", 404);
      try {
        const url = await startConnect(deps(c), id, provider, principal(c).userId);
        return json(c, { url, expiresInMinutes: 30 });
      } catch (e) {
        return providerFailure(c, e);
      }
    });
    route(app, "GET", `/public/oauth/${provider}`, anonymous, callback(provider));
  }

  route(app, "GET", "/admin/clinics/:id/supabase/organizations", permission("ClinicsManage"), async (c) => {
    const id = c.req.param("id")!;
    if (!await one(c, id)) return err(c, "NOT_FOUND", 404);
    try {
      const d = deps(c);
      const orgs = await Supabase.organizations(d.http ?? fetch, await accessToken(d, id, "supabase"));
      return json(c, { organizations: orgs });
    } catch (e) {
      return providerFailure(c, e);
    }
  });

  route(app, "POST", "/admin/clinics/:id/supabase/project", permission("ClinicsManage"), async (c) => {
    const p = principal(c);
    const id = c.req.param("id")!;
    const b = await body(c);
    const organization = (str(b, "organization") ?? "").trim();
    const region = (str(b, "region") ?? DefaultRegion).trim();
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(organization)) return err(c, "ORGANIZATION_INVALID", 422);
    if (!(Regions as readonly string[]).includes(region)) return err(c, "REGION_INVALID", 422);
    const row = await one(c, id);
    if (!row) return err(c, "NOT_FOUND", 404);
    if (row.supabase_ref !== null) return err(c, "PROJECT_EXISTS", 409);
    try {
      const ref = await createProject(deps(c), id, organization, region);
      await deps(c).db.run(Scopes.company, (tx) => audit(tx, p.userId, null, "clinic_project_create", id, { ref, region }));
    } catch (e) {
      return providerFailure(c, e);
    }
    return json(c, { clinic: clinicDto((await one(c, id))!) }, 201);
  });

  // "Check now": project state, schema update, Drive folder and usage. The console calls it while a new project is
  // starting (it takes a few minutes), and staff can use it any time.
  route(app, "POST", "/admin/clinics/:id/check", permission("ClinicsManage"), async (c) => {
    requireJsonType(c);
    const id = c.req.param("id")!;
    if (!await one(c, id)) return err(c, "NOT_FOUND", 404);
    try {
      await checkClinic(deps(c), id);
    } catch (e) {
      return providerFailure(c, e);
    }
    return json(c, { clinic: clinicDto((await one(c, id))!) });
  });

  // ---------------------------------------------------------------- clinic panel accounts (phase 2)
  // The company creates the clinic manager's account; the manager then adds the rest of the clinic's team in the panel.
  route(app, "GET", "/admin/clinics/:id/accounts", permission("ClinicsManage"), async (c) => {
    const id = c.req.param("id")!;
    if (!await one(c, id)) return err(c, "NOT_FOUND", 404);
    const rows = await deps(c).db.run(Scopes.company, (tx) => listClinicUsers(tx, id));
    return json(c, {
      accounts: rows.map((u) => ({
        id: u.id, email: u.email, displayName: u.display_name, role: u.role, status: u.status, has2fa: u.has2fa,
        createdAt: u.created_at.toISOString(), lastSeenAt: u.last_seen_at?.toISOString() ?? null,
      })),
      panelUrl: deps(c).config.clinicWebUrl || null,
    });
  });

  route(app, "POST", "/admin/clinics/:id/accounts", permission("ClinicsManage"), async (c) => {
    const d = deps(c);
    const p = principal(c);
    const id = c.req.param("id")!;
    if (!d.config.clinicWebUrl) return err(c, "NOT_CONFIGURED", 503);
    const b = await body(c);
    const email = (str(b, "email") ?? "").trim();
    const displayName = (str(b, "displayName") ?? "").trim().replace(/\s+/g, " ");
    if (!isEmail(email)) return err(c, "EMAIL_INVALID", 422);
    if (displayName.length < 2 || displayName.length > 120) return err(c, "NAME_REQUIRED", 422);
    if (!await one(c, id)) return err(c, "NOT_FOUND", 404);
    let r;
    try {
      r = await d.db.run(Scopes.company, (tx) => inviteClinicUser(d, tx, id, email, displayName, Roles.clinicManager, p.userId));
    } catch (e) {
      if (isUniqueViolation(e)) return err(c, "EMAIL_TAKEN", 409);
      throw e;
    }
    if (r.error !== null) return err(c, r.error, 409);
    return json(c, { id: r.userId, emailSent: await trySend(d.email, r.mail) }, 201);
  });

  // A new activation or password-reset link, e.g. when the manager lost their phone (authenticator).
  route(app, "POST", "/admin/clinics/:id/accounts/:user/link", permission("ClinicsManage"), async (c) => {
    requireJsonType(c);
    const d = deps(c);
    const p = principal(c);
    const id = c.req.param("id")!, userId = c.req.param("user")!;
    const mail = await d.db.run(Scopes.company, async (tx) => {
      const [u] = await tx<{ id: string; email: string; status: string }[]>`
        SELECT id, email::text AS email, status FROM users WHERE id = ${userId} AND clinic_id = ${id} FOR UPDATE`;
      if (!u || u.status === "disabled") return null;
      return await sendUserLink(d, tx, { ...u, roles: [], department_ids: [], has2fa: false, created_at: new Date(), last_seen_at: null }, null, p);
    });
    if (mail === null) return err(c, "NOT_FOUND", 404);
    return json(c, { status: "ok", emailSent: await trySend(d.email, mail) });
  });
}
