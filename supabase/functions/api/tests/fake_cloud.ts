// An in-memory imitation of the Supabase Management API and Google (OAuth with PKCE, token refresh and rotation,
// revocation, project states, SQL, Drive folders), for the clinic tests and local browser runs. No network.
import postgres from "postgres";
import { pkceChallenge } from "../src/clinics/providers.ts";

/** A real database per fake project (see harness.ts clinicDbUrl), so the clinic schema runs on PostgreSQL. */
function clinicDbUrl(ref: string): string {
  const u = new URL(Deno.env.get("TEST_PG_URL")!);
  u.pathname = "/mlc_" + ref;
  return u.toString();
}

export class FakeCloud {
  // OAuth: issued codes (code → challenge, clinic), live tokens.
  codes = new Map<string, { challenge: string; redirect: string; provider: string }>();
  access = new Set<string>();
  refresh = new Set<string>();
  refreshCalls = 0;
  revoked = false;
  // Supabase
  projects = new Map<string, { status: string; name: string; org: string; region: string; dbPass: string }>();
  applied = new Map<string, number[]>();
  queries: string[] = [];
  failQuery = false;
  poolerRefused = false;
  dbs = new Map<string, postgres.Sql>();
  /** The next project creation is refused with this (status, message), as Supabase explains a refusal. */
  createRefusal: { status: number; message: string } | null = null;
  orgs = [{ id: "org1", slug: "clinic-org", name: "Clinic Org" }];
  // Google
  folders = new Map<string, { name: string; trashed: boolean }>();
  usage = "1048576";
  limit = "16106127360";
  googleScope = "https://www.googleapis.com/auth/drive.file";
  googleRefreshOnExchange = true;
  bodies: string[] = [];

  /** What the clinic's manager does on Supabase's or Google's page: approve, which sends the browser to the callback. */
  approve(authorizeUrl: string): { state: string; code: string; redirect: string } {
    const u = new URL(authorizeUrl);
    const code = "code-" + crypto.randomUUID();
    this.codes.set(code, {
      challenge: u.searchParams.get("code_challenge")!,
      redirect: u.searchParams.get("redirect_uri")!,
      provider: u.host.includes("supabase") ? "supabase" : "google",
    });
    return { state: u.searchParams.get("state")!, code, redirect: u.searchParams.get("redirect_uri")! };
  }

  private issue(rotate: boolean, oldRefresh?: string) {
    const access = "at-" + crypto.randomUUID();
    this.access.add(access);
    let refresh = oldRefresh;
    if (rotate || !refresh) {
      if (oldRefresh) this.refresh.delete(oldRefresh);
      refresh = "rt-" + crypto.randomUUID();
      this.refresh.add(refresh);
    }
    return { access, refresh };
  }

  private j(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  }

  private authed(req: Request): boolean {
    const t = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
    return !this.revoked && this.access.has(t);
  }

  fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    const text = req.method === "GET" ? "" : await req.text();
    this.bodies.push(text);
    // ---------------- OAuth token endpoints
    if (url.href === "https://api.supabase.com/v1/oauth/token" || url.href === "https://oauth2.googleapis.com/token") {
      const isSupabase = url.host === "api.supabase.com";
      const f = new URLSearchParams(text);
      if (isSupabase) {
        const [id, sec] = atob((req.headers.get("authorization") ?? "").replace(/^Basic /, "")).split(":");
        if (id !== "test-supabase-client" || !sec) return this.j({ error: "invalid_client" }, 401);
      } else if (f.get("client_id") !== "test-google-client.apps.googleusercontent.com" || !f.get("client_secret")) {
        return this.j({ error: "invalid_client" }, 401);
      }
      if (f.get("grant_type") === "authorization_code") {
        const c = this.codes.get(f.get("code") ?? "");
        if (!c) return this.j({ error: "invalid_grant" }, 400);
        this.codes.delete(f.get("code")!);
        if (c.redirect !== f.get("redirect_uri")) return this.j({ error: "invalid_grant" }, 400);
        if (await pkceChallenge(f.get("code_verifier") ?? "") !== c.challenge) return this.j({ error: "invalid_grant" }, 400);
        const t = this.issue(true);
        if (!isSupabase) {
          return this.j({
            access_token: t.access, expires_in: 3599, token_type: "Bearer", scope: this.googleScope,
            ...(this.googleRefreshOnExchange ? { refresh_token: t.refresh } : {}),
          });
        }
        return this.j({ access_token: t.access, refresh_token: t.refresh, expires_in: 3600, token_type: "Bearer", project_refs: null });
      }
      if (f.get("grant_type") === "refresh_token") {
        this.refreshCalls++;
        const old = f.get("refresh_token") ?? "";
        if (this.revoked || !this.refresh.has(old)) return this.j({ error: "invalid_grant" }, 400);
        // Supabase rotates refresh tokens here; Google keeps the old one.
        const t = this.issue(isSupabase, old);
        return this.j({ access_token: t.access, expires_in: 3600, token_type: "Bearer", ...(isSupabase ? { refresh_token: t.refresh } : {}) });
      }
      return this.j({ error: "unsupported_grant_type" }, 400);
    }
    if (!this.authed(req)) return this.j({ message: "unauthorized" }, 401);
    // ---------------- Supabase Management API
    if (url.host === "api.supabase.com") {
      if (url.pathname === "/v1/organizations") return this.j(this.orgs);
      if (url.pathname === "/v1/projects" && req.method === "POST") {
        const b = JSON.parse(text);
        if (!b.db_pass || !b.name || !b.organization_slug || b.region_selection?.type !== "specific") return this.j({ message: "bad" }, 400);
        if (!this.orgs.some((o) => o.slug === b.organization_slug)) return this.j({ message: "no org" }, 403);
        if (this.createRefusal) {
          const r = this.createRefusal;
          this.createRefusal = null;
          return this.j({ message: r.message }, r.status);
        }
        if (this.projects.size >= 2) return this.j({ message: "free project limit" }, 402);
        const ref = Array.from({ length: 20 }, () => "abcdefghijklmnopqrstuvwxyz"[Math.floor(Math.random() * 26)]).join("");
        this.projects.set(ref, { status: "COMING_UP", name: b.name, org: b.organization_slug, region: b.region_selection.code, dbPass: b.db_pass });
        const admin = postgres(Deno.env.get("TEST_PG_URL")!, { max: 1, onnotice: () => {} });
        await admin.unsafe(`CREATE DATABASE mlc_${ref}`);
        await admin.end();
        return this.j({ id: ref, ref, organization_id: "org1", organization_slug: b.organization_slug, name: b.name, region: b.region_selection.code, created_at: new Date().toISOString(), status: "COMING_UP" }, 201);
      }
      const m = /^\/v1\/projects\/([a-z]{20})(\/.*)?$/.exec(url.pathname);
      const p = m ? this.projects.get(m[1]) : undefined;
      if (!m || !p) return this.j({ message: "not found" }, 404);
      const ref = m[1];
      if (!m[2] && req.method === "GET") return this.j({ id: ref, ref, status: p.status, name: p.name });
      if (m[2] === "/restore" && req.method === "POST") {
        p.status = "RESTORING";
        return this.j({});
      }
      if (m[2] === "/config/database/pooler" && req.method === "GET") {
        if (this.poolerRefused) return this.j({ message: "forbidden" }, 403);
        return this.j([{
          identifier: ref, database_type: "PRIMARY", is_using_scram_auth: true, db_user: `postgres.${ref}`,
          db_host: "aws-0-eu-central-1.pooler.supabase.com", db_port: 6543, db_name: "postgres",
          connection_string: "postgresql://postgres.[ref]:[YOUR-PASSWORD]@aws-0-eu-central-1.pooler.supabase.com:6543/postgres",
          default_pool_size: 15, max_client_conn: 200, pool_mode: "transaction",
        }]);
      }
      if (m[2] === "/database/query" && req.method === "POST") {
        if (p.status !== "ACTIVE_HEALTHY") return this.j({ message: "not ready" }, 400);
        const q: string = JSON.parse(text).query;
        this.queries.push(q);
        const applied = this.applied.get(ref) ?? [];
        this.applied.set(ref, applied);
        const ins = /INSERT INTO medlink\.schema_migrations \(version\) VALUES \((\d+)\)/.exec(q);
        if (ins && this.failQuery) return this.j({ message: "syntax error" }, 400);
        // Runs for real: one request is one implicit transaction, like the Management API.
        let sql = this.dbs.get(ref);
        if (!sql) {
          sql = postgres(clinicDbUrl(ref), { max: 1, onnotice: () => {} });
          this.dbs.set(ref, sql);
        }
        let result: any;
        try {
          result = await sql.unsafe(q);
        } catch (e) {
          return this.j({ message: (e as Error).message }, 400);
        }
        if (ins) applied.push(Number(ins[1]));
        // Several statements give one result each; the API answers with the rows of the last one.
        const rows = Array.isArray(result) && result.length > 0 && Array.isArray(result[0]) && (result as any).count === undefined ? result.at(-1) : result;
        return this.j([...rows], 201);
      }
      return this.j({ message: "not found" }, 404);
    }
    // ---------------- Google Drive
    if (url.host === "www.googleapis.com") {
      if (url.pathname === "/drive/v3/about") return this.j({ user: { emailAddress: "clinic@example.invalid" }, storageQuota: { limit: this.limit, usage: this.usage } });
      if (url.pathname === "/drive/v3/files" && req.method === "POST") {
        const b = JSON.parse(text);
        if (b.mimeType !== "application/vnd.google-apps.folder") return this.j({}, 400);
        const id = "fld" + crypto.randomUUID().replaceAll("-", "");
        this.folders.set(id, { name: b.name, trashed: false });
        return this.j({ id });
      }
      const m = /^\/drive\/v3\/files\/([A-Za-z0-9_-]+)$/.exec(url.pathname);
      if (m && req.method === "GET") {
        const f = this.folders.get(m[1]);
        return f ? this.j({ id: m[1], trashed: f.trashed }) : this.j({ error: { code: 404 } }, 404);
      }
    }
    return this.j({ message: "unexpected call " + req.method + " " + url.href }, 500);
  };
}

