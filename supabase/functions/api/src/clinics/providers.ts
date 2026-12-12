// The two outside services a clinic brings: its own Supabase account (Management API, through the company's OAuth
// app) and its own Google Drive (drive.file scope: MEDLINK sees only the files it created). Plain HTTP with an
// injectable fetch, so the tests run against fakes. Errors carry a code only; response bodies are never logged or
// stored, since they can echo tokens.
import type { OAuthClient } from "../config.ts";
import { base64Url } from "../security.ts";

export const SupabaseApi = "https://api.supabase.com";
export const GoogleAuth = "https://accounts.google.com/o/oauth2/v2/auth";
export const GoogleToken = "https://oauth2.googleapis.com/token";
export const DriveApi = "https://www.googleapis.com/drive/v3";
export const DriveScope = "https://www.googleapis.com/auth/drive.file";

/** Regions the Management API accepts for a new project (v1 OpenAPI, 2026-12). eu-central-1 (Frankfurt) is nearest to Syria. */
export const Regions = [
  "eu-central-1", "eu-central-2", "eu-west-1", "eu-west-2", "eu-west-3", "eu-north-1", "ap-south-1", "ap-southeast-1",
  "ap-southeast-2", "ap-northeast-1", "ap-northeast-2", "ap-east-1", "us-east-1", "us-east-2", "us-west-1", "us-west-2",
  "ca-central-1", "sa-east-1",
] as const;
export const DefaultRegion = "eu-central-1";

export class ProviderError extends Error {
  /** The provider's own explanation (Supabase's "message"), shown to the company owner; never from a token endpoint. */
  constructor(readonly code: string, readonly detail?: string) {
    super(code);
    this.name = "ProviderError";
  }
}

export interface Tokens {
  access: string;
  refresh: string;
  /** Epoch milliseconds. */
  expiresAt: number;
}

type Fetch = typeof fetch;
const TimeoutMs = 20_000;

async function call(f: Fetch, who: "SUPABASE" | "GOOGLE", url: string, init: RequestInit, tokenEndpoint = false): Promise<any> {
  let res: Response;
  try {
    res = await f(url, { ...init, redirect: "manual", signal: AbortSignal.timeout(TimeoutMs) });
  } catch {
    throw new ProviderError(who + "_UNREACHABLE");
  }
  const text = await res.text().catch(() => "");
  if (!res.ok) {
    let oauthError = "";
    let message = "";
    try {
      const body = JSON.parse(text);
      oauthError = String(body?.error ?? "");
      // Management API errors carry a readable "message" (e.g. why a project cannot be created). Token endpoints
      // are left out: their bodies are about credentials.
      if (!tokenEndpoint && typeof body?.message === "string") message = body.message.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 300);
    } catch { /* not JSON */ }
    console.warn(JSON.stringify({ level: "warn", msg: "provider call failed", who, status: res.status, error: oauthError.slice(0, 40), message }));
    // A refused refresh (invalid_grant) or a 401 means the clinic took the access back (or it expired).
    if (res.status === 401 || (tokenEndpoint && (res.status === 400 || oauthError === "invalid_grant"))) throw new ProviderError(who + "_REVOKED");
    if (res.status === 403) throw new ProviderError(who + "_FORBIDDEN");
    if (res.status === 404) throw new ProviderError(who + "_NOT_FOUND");
    if (res.status === 402 || /free project|maximum limit/i.test(message)) throw new ProviderError(who + "_PLAN_LIMIT", message || undefined);
    if (res.status === 429) throw new ProviderError(who + "_RATE_LIMITED");
    throw new ProviderError(who + "_FAILED", message || undefined);
  }
  if (text.length === 0) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new ProviderError(who + "_UNEXPECTED");
  }
}

const form = (fields: Record<string, string>) => new URLSearchParams(fields).toString();
const formHeaders = { "content-type": "application/x-www-form-urlencoded", accept: "application/json" };

function tokensFrom(who: "SUPABASE" | "GOOGLE", r: any, now: number, previousRefresh?: string): Tokens {
  const access = r?.access_token;
  const refresh = typeof r?.refresh_token === "string" && r.refresh_token ? r.refresh_token : previousRefresh;
  const expiresIn = Number(r?.expires_in);
  if (typeof access !== "string" || !access || !refresh) throw new ProviderError(who + (refresh ? "_UNEXPECTED" : "_NO_REFRESH_TOKEN"));
  return { access, refresh, expiresAt: now + (Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : 3600) * 1000 };
}

export async function pkceChallenge(verifier: string): Promise<string> {
  return base64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
}

// ---------------------------------------------------------------- Supabase (Management API)
export const Supabase = {
  authorizeUrl(c: OAuthClient, redirectUri: string, state: string, challenge: string): string {
    const q = new URLSearchParams({
      client_id: c.clientId, redirect_uri: redirectUri, response_type: "code", state,
      code_challenge: challenge, code_challenge_method: "S256",
    });
    return `${SupabaseApi}/v1/oauth/authorize?${q}`;
  },

  async exchange(f: Fetch, c: OAuthClient, redirectUri: string, code: string, verifier: string, now: number): Promise<Tokens> {
    const r = await call(f, "SUPABASE", `${SupabaseApi}/v1/oauth/token`, {
      method: "POST",
      headers: { ...formHeaders, authorization: "Basic " + btoa(`${c.clientId}:${c.clientSecret}`) },
      body: form({ grant_type: "authorization_code", code, redirect_uri: redirectUri, code_verifier: verifier }),
    }, true);
    return tokensFrom("SUPABASE", r, now);
  },

  /** Refresh tokens may rotate (not documented either way): the new one is kept when Supabase sends one. */
  async refresh(f: Fetch, c: OAuthClient, refreshToken: string, now: number): Promise<Tokens> {
    const r = await call(f, "SUPABASE", `${SupabaseApi}/v1/oauth/token`, {
      method: "POST",
      headers: { ...formHeaders, authorization: "Basic " + btoa(`${c.clientId}:${c.clientSecret}`) },
      body: form({ grant_type: "refresh_token", refresh_token: refreshToken }),
    }, true);
    return tokensFrom("SUPABASE", r, now, refreshToken);
  },

  async organizations(f: Fetch, token: string): Promise<{ slug: string; name: string }[]> {
    const r = await call(f, "SUPABASE", `${SupabaseApi}/v1/organizations`, { headers: { authorization: "Bearer " + token } });
    if (!Array.isArray(r)) throw new ProviderError("SUPABASE_UNEXPECTED");
    return r.filter((o) => typeof o?.slug === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(o.slug))
      .map((o) => ({ slug: o.slug, name: typeof o.name === "string" ? o.name.slice(0, 120) : o.slug }));
  },

  async createProject(f: Fetch, token: string, p: { name: string; organization: string; region: string; dbPass: string }): Promise<{ ref: string; status: string }> {
    const r = await call(f, "SUPABASE", `${SupabaseApi}/v1/projects`, {
      method: "POST",
      headers: { authorization: "Bearer " + token, "content-type": "application/json" },
      body: JSON.stringify({
        name: p.name, organization_slug: p.organization, db_pass: p.dbPass,
        region_selection: { type: "specific", code: p.region },
      }),
    });
    if (typeof r?.ref !== "string" || !/^[a-z]{20}$/.test(r.ref)) throw new ProviderError("SUPABASE_UNEXPECTED");
    return { ref: r.ref, status: statusOf(r.status) };
  },

  async project(f: Fetch, token: string, ref: string): Promise<{ status: string }> {
    const r = await call(f, "SUPABASE", `${SupabaseApi}/v1/projects/${ref}`, { headers: { authorization: "Bearer " + token } });
    return { status: statusOf(r?.status) };
  },

  async restore(f: Fetch, token: string, ref: string): Promise<void> {
    await call(f, "SUPABASE", `${SupabaseApi}/v1/projects/${ref}/restore`, {
      method: "POST",
      headers: { authorization: "Bearer " + token, "content-type": "application/json" },
      body: "{}",
    });
  },

  /** The project's Supavisor (pooler) host, where the clinic panel connects. OAuth scope database:read. */
  async poolerHost(f: Fetch, token: string, ref: string): Promise<string> {
    const r = await call(f, "SUPABASE", `${SupabaseApi}/v1/projects/${ref}/config/database/pooler`, { headers: { authorization: "Bearer " + token } });
    const list = Array.isArray(r) ? r : [r];
    const primary = list.find((x) => x?.database_type === "PRIMARY") ?? list[0];
    const host = typeof primary?.db_host === "string" ? primary.db_host.toLowerCase() : "";
    // Only a Supabase host: the database password is sent there.
    if (!/^[a-z0-9.-]{1,120}\.supabase\.(com|co)$/.test(host)) throw new ProviderError("SUPABASE_UNEXPECTED");
    return host;
  },

  /** Runs SQL in the clinic's database (Management API, beta). Several statements run as one implicit transaction. */
  async query(f: Fetch, token: string, ref: string, sql: string): Promise<Record<string, unknown>[]> {
    const r = await call(f, "SUPABASE", `${SupabaseApi}/v1/projects/${ref}/database/query`, {
      method: "POST",
      headers: { authorization: "Bearer " + token, "content-type": "application/json" },
      body: JSON.stringify({ query: sql }),
    });
    if (Array.isArray(r)) return r;
    if (Array.isArray(r?.result)) return r.result;
    if (r && typeof r === "object" && Object.keys(r).length === 0) return [];
    throw new ProviderError("SUPABASE_UNEXPECTED");
  },
};

function statusOf(s: unknown): string {
  return typeof s === "string" && /^[A-Z_]{1,32}$/.test(s) ? s : "UNKNOWN";
}

// ---------------------------------------------------------------- Google (OAuth + Drive)
export const Google = {
  authorizeUrl(c: OAuthClient, redirectUri: string, state: string, challenge: string): string {
    const q = new URLSearchParams({
      client_id: c.clientId, redirect_uri: redirectUri, response_type: "code", scope: DriveScope,
      access_type: "offline", prompt: "consent", include_granted_scopes: "false", state,
      code_challenge: challenge, code_challenge_method: "S256",
    });
    return `${GoogleAuth}?${q}`;
  },

  async exchange(f: Fetch, c: OAuthClient, redirectUri: string, code: string, verifier: string, now: number): Promise<Tokens> {
    const r = await call(f, "GOOGLE", GoogleToken, {
      method: "POST",
      headers: formHeaders,
      body: form({
        grant_type: "authorization_code", code, redirect_uri: redirectUri, code_verifier: verifier,
        client_id: c.clientId, client_secret: c.clientSecret,
      }),
    }, true);
    // Without drive.file the connection is useless: the person unticked it on Google's consent screen.
    if (typeof r?.scope === "string" && !r.scope.split(" ").includes(DriveScope)) throw new ProviderError("GOOGLE_SCOPE_MISSING");
    return tokensFrom("GOOGLE", r, now);
  },

  async refresh(f: Fetch, c: OAuthClient, refreshToken: string, now: number): Promise<Tokens> {
    const r = await call(f, "GOOGLE", GoogleToken, {
      method: "POST",
      headers: formHeaders,
      body: form({ grant_type: "refresh_token", refresh_token: refreshToken, client_id: c.clientId, client_secret: c.clientSecret }),
    }, true);
    return tokensFrom("GOOGLE", r, now, refreshToken);
  },

  async about(f: Fetch, token: string): Promise<{ email: string | null; used: number | null; limit: number | null }> {
    const r = await call(f, "GOOGLE", `${DriveApi}/about?fields=${encodeURIComponent("user(emailAddress),storageQuota(limit,usage)")}`, {
      headers: { authorization: "Bearer " + token },
    });
    const num = (v: unknown) => (typeof v === "string" && /^[0-9]{1,18}$/.test(v) ? Number(v) : null);
    const email = r?.user?.emailAddress;
    return {
      email: typeof email === "string" && email.length <= 254 ? email : null,
      used: num(r?.storageQuota?.usage),
      limit: num(r?.storageQuota?.limit),
    };
  },

  /** True if the folder still exists and is not in the bin. */
  async folderAlive(f: Fetch, token: string, id: string): Promise<boolean> {
    try {
      const r = await call(f, "GOOGLE", `${DriveApi}/files/${encodeURIComponent(id)}?fields=id,trashed`, { headers: { authorization: "Bearer " + token } });
      return r?.id === id && r?.trashed !== true;
    } catch (e) {
      if (e instanceof ProviderError && e.code === "GOOGLE_NOT_FOUND") return false;
      throw e;
    }
  },

  async createFolder(f: Fetch, token: string, name: string): Promise<string> {
    const r = await call(f, "GOOGLE", `${DriveApi}/files?fields=id`, {
      method: "POST",
      headers: { authorization: "Bearer " + token, "content-type": "application/json" },
      body: JSON.stringify({ name, mimeType: "application/vnd.google-apps.folder" }),
    });
    if (typeof r?.id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(r.id)) throw new ProviderError("GOOGLE_UNEXPECTED");
    return r.id;
  },
};
