/**
 * Cloudflare Worker HTTP entrypoint.
 * Routes:
 *   - GET    /health
 *   - GET    / | /admin
 *   - ALL    /mcp
 *   - GET    /admin/api/session
 *   - POST   /admin/api/login
 *   - POST   /admin/api/logout
 *   - POST   /admin/api/account
 *   - GET    /admin/api/status
 *   - POST   /admin/api/config
 *   - POST   /admin/api/test
 *   - POST   /admin/api/security/blacklist
 *   - DELETE /admin/api/security/blacklist
 */
import {
  clearAdminSessionCookie,
  constantTimeEqual,
  createAdminSessionCookie,
  extractBearerToken,
  hashAdminPassword,
  randomToken,
  sha256Hex,
  verifyAdminPasswordHash,
  verifyAdminSessionCookie
} from "./auth.js";
import type { Settings } from "./config.js";
import { buildSettings, CONFIGURABLE_KEYS, normalizeConfigUpdates } from "./config.js";
import {
  claimProbeThrottle,
  deleteBlacklistEntry,
  listActiveBlacklistEntries,
  loadConfigFromD1,
  saveConfigToD1,
  saveInternalConfigToD1,
  upsertBlacklistEntry
} from "./db.js";
import type { Env } from "./env.js";
import type { FetchLike } from "./http.js";
import { HttpClient } from "./http.js";
import { handleMcpRequest } from "./mcp.js";
import {
  authorizeMcpRequest,
  handleAuthorizationServerMetadata,
  handleOAuthAuthorize,
  handleOAuthToken,
  handleProtectedResourceMetadata
} from "./oauth.js";
import { categoryPluginToggles, PluginRegistry, sourceStatus } from "./plugins/index.js";
import {
  clearAuthFailures,
  enforceIpSecurity,
  isValidBlacklistTarget,
  recordAuthFailure
} from "./security.js";
import { isRecord } from "./utils.js";
import { SERVICE_NAME, SERVICE_VERSION } from "./version.js";

export interface WorkerRuntimeOptions {
  fetchImpl?: FetchLike | undefined;
}

function isLocalRequest(request: Request): boolean {
  const cfIp = request.headers.get("cf-connecting-ip");
  if (cfIp) {
    return cfIp === "127.0.0.1" || cfIp === "::1";
  }
  const hostname = new URL(request.url).hostname;
  return hostname === "127.0.0.1" || hostname === "localhost" || hostname === "::1";
}

function corsHeaders(request: Request, settings: Settings): Record<string, string> {
  const origin = request.headers.get("origin");
  if (!origin || !settings.adminOrigin) {
    return {};
  }
  if (settings.adminOrigin === "*" || settings.adminOrigin === origin) {
    const out: Record<string, string> = {
      "Access-Control-Allow-Origin": settings.adminOrigin,
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
      Vary: "Origin"
    };
    if (settings.adminOrigin !== "*") {
      out["Access-Control-Allow-Credentials"] = "true";
    }
    return out;
  }
  return {};
}

function jsonWithCors(
  request: Request,
  settings: Settings,
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {}
): Response {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    ...corsHeaders(request, settings),
    ...extraHeaders
  });
  return new Response(JSON.stringify(body), { status, headers });
}

function attachCors(request: Request, settings: Settings, response: Response): Response {
  const extra = corsHeaders(request, settings);
  if (Object.keys(extra).length === 0) {
    return response;
  }
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(extra)) {
    headers.set(k, v);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

function hasPasswordAccount(settings: Settings): boolean {
  return Boolean(settings.adminUser && (settings.adminPassEnv || settings.adminPassHash));
}

async function credentialVersionOf(settings: Settings): Promise<string> {
  const raw = `${settings.adminUser}:${settings.adminFromEnv ? settings.adminPassEnv : settings.adminPassHash}`;
  const full = await sha256Hex(raw);
  return full.slice(0, 16);
}

async function ensureAppSecret(env: Env, settings: Settings): Promise<string> {
  if (settings.appSecret) {
    return settings.appSecret;
  }
  const generated = randomToken(32);
  await saveInternalConfigToD1(env.DB, { app_secret_internal: generated });
  return generated;
}

async function verifyAdminAccess(
  request: Request,
  settings: Settings
): Promise<
  | { authorized: true; via: "session" | "bearer" | "localhost"; username: string | null }
  | { authorized: false; reason: "unauthenticated" | "forbidden_remote" }
> {
  const passwordEnabled = hasPasswordAccount(settings);
  const oauthEnabled = Boolean(settings.oauthClientId && settings.oauthClientSecret);

  if (passwordEnabled && settings.appSecret) {
    const version = await credentialVersionOf(settings);
    const sessionUser = await verifyAdminSessionCookie({
      request,
      expectedUser: settings.adminUser,
      credentialVersion: version,
      secret: settings.appSecret
    });
    if (sessionUser) {
      return { authorized: true, via: "session", username: sessionUser };
    }
  }

  const provided = extractBearerToken(request.headers.get("authorization"));
  if (provided && settings.authToken && constantTimeEqual(provided, settings.authToken)) {
    return {
      authorized: true,
      via: "bearer",
      username: passwordEnabled ? settings.adminUser : null
    };
  }
  if (
    provided &&
    !passwordEnabled &&
    !settings.authToken &&
    oauthEnabled &&
    constantTimeEqual(provided, settings.oauthClientSecret)
  ) {
    return { authorized: true, via: "bearer", username: null };
  }

  if (passwordEnabled || settings.authToken || oauthEnabled) {
    return { authorized: false, reason: "unauthenticated" };
  }

  if (isLocalRequest(request)) {
    return { authorized: true, via: "localhost", username: null };
  }

  return { authorized: false, reason: "forbidden_remote" };
}

async function handleAdminSession(
  request: Request,
  settings: Settings,
  clientIp: string
): Promise<Response> {
  const passwordEnabled = hasPasswordAccount(settings);
  const oauthEnabled = Boolean(settings.oauthClientId && settings.oauthClientSecret);
  const access = await verifyAdminAccess(request, settings);

  const authMode = passwordEnabled
    ? "password"
    : settings.authToken || oauthEnabled
      ? "token"
      : "localhost";

  return jsonWithCors(request, settings, {
    authenticated: access.authorized,
    auth_mode: authMode,
    username: access.authorized ? access.username : null,
    account_configured: passwordEnabled,
    account_username: passwordEnabled ? settings.adminUser : null,
    account_from_env: settings.adminFromEnv,
    client_ip: clientIp
  });
}

async function handleAdminLogin(
  request: Request,
  env: Env,
  settings: Settings,
  clientIp: string
): Promise<Response> {
  if (!hasPasswordAccount(settings)) {
    return jsonWithCors(
      request,
      settings,
      { error: "admin username/password login is not configured" },
      400
    );
  }

  let payload: unknown;
  try {
    payload = await request.json<unknown>();
  } catch {
    return jsonWithCors(request, settings, { error: "invalid JSON body" }, 400);
  }

  const username =
    isRecord(payload) && typeof payload["username"] === "string" ? payload["username"].trim() : "";
  const password =
    isRecord(payload) && typeof payload["password"] === "string" ? payload["password"] : "";

  const userOk = Boolean(username && constantTimeEqual(username, settings.adminUser));
  let passOk = false;
  if (userOk && password) {
    if (settings.adminFromEnv) {
      passOk = constantTimeEqual(password, settings.adminPassEnv);
    } else if (settings.adminPassHash) {
      passOk = await verifyAdminPasswordHash(password, settings.adminPassHash);
    }
  }

  if (!userOk || !passOk) {
    const banned = await recordAuthFailure(env, settings, clientIp, "auto: repeated admin login failures");
    return jsonWithCors(
      request,
      settings,
      {
        error: banned
          ? "too many failed attempts — IP temporarily blacklisted"
          : "invalid admin username or password"
      },
      banned ? 403 : 401
    );
  }

  await clearAuthFailures(env, clientIp);
  const appSecret = await ensureAppSecret(env, settings);
  const credVersion = await credentialVersionOf(settings);
  const isHttps = new URL(request.url).protocol === "https:";
  const cookie = await createAdminSessionCookie({
    username: settings.adminUser,
    credentialVersion: credVersion,
    secret: appSecret,
    isHttps
  });

  return jsonWithCors(
    request,
    settings,
    { ok: true, authenticated: true, username: settings.adminUser },
    200,
    { "Set-Cookie": cookie }
  );
}

function handleAdminLogout(request: Request, settings: Settings): Response {
  const isHttps = new URL(request.url).protocol === "https:";
  return jsonWithCors(request, settings, { ok: true, authenticated: false }, 200, {
    "Set-Cookie": clearAdminSessionCookie(isHttps)
  });
}

async function handleAdminAccountUpdate(
  request: Request,
  env: Env,
  settings: Settings
): Promise<Response> {
  if (settings.adminFromEnv) {
    return jsonWithCors(
      request,
      settings,
      { error: "admin account is managed by ADMIN_USER/ADMIN_PASS environment variables" },
      400
    );
  }

  let payload: unknown;
  try {
    payload = await request.json<unknown>();
  } catch {
    return jsonWithCors(request, settings, { error: "invalid JSON body" }, 400);
  }

  if (!isRecord(payload)) {
    return jsonWithCors(request, settings, { error: "invalid request body" }, 400);
  }

  const username = typeof payload["username"] === "string" ? payload["username"].trim() : "";
  const password = typeof payload["password"] === "string" ? payload["password"] : "";
  const currentPassword =
    typeof payload["current_password"] === "string" ? payload["current_password"] : "";

  if (username.length < 2 || username.length > 64 || /\s/.test(username)) {
    return jsonWithCors(
      request,
      settings,
      { error: "username must be 2-64 non-whitespace characters" },
      400
    );
  }
  if (password.length < 8 || password.length > 256) {
    return jsonWithCors(
      request,
      settings,
      { error: "password must be 8-256 characters" },
      400
    );
  }

  if (settings.adminPassHash) {
    const okCurrent = currentPassword
      ? await verifyAdminPasswordHash(currentPassword, settings.adminPassHash)
      : false;
    if (!okCurrent) {
      return jsonWithCors(request, settings, { error: "current_password is required and must match" }, 403);
    }
  }

  const newHash = await hashAdminPassword(password);
  await saveInternalConfigToD1(env.DB, {
    admin_user: username,
    admin_pass_hash: newHash
  });

  const reloaded = buildSettings(env, await loadConfigFromD1(env.DB));
  const appSecret = await ensureAppSecret(env, reloaded);
  const credVersion = await credentialVersionOf(reloaded);
  const isHttps = new URL(request.url).protocol === "https:";
  const cookie = await createAdminSessionCookie({
    username,
    credentialVersion: credVersion,
    secret: appSecret,
    isHttps
  });

  return jsonWithCors(
    request,
    reloaded,
    { ok: true, username, account_configured: true },
    200,
    { "Set-Cookie": cookie }
  );
}

async function handleAdminStatus(
  request: Request,
  env: Env,
  settings: Settings,
  clientIp: string
): Promise<Response> {
  const oauthEnabled = Boolean(settings.oauthClientId && settings.oauthClientSecret);
  const passwordEnabled = hasPasswordAccount(settings);
  const blacklist = await listActiveBlacklistEntries(env.DB);

  return jsonWithCors(request, settings, {
    service: SERVICE_NAME,
    version: SERVICE_VERSION,
    storage: "d1",
    auth_required: Boolean(settings.authToken || oauthEnabled || passwordEnabled),
    enable_openverse: settings.enableOpenverse,
    mcp_url: settings.publicMcpUrl || null,
    admin_account: {
      configured: passwordEnabled,
      username: passwordEnabled ? settings.adminUser : null,
      from_env: settings.adminFromEnv
    },
    mcp_auth: {
      bearer_enabled: Boolean(settings.authToken),
      token: settings.authToken,
      token_from_env: settings.authTokenFromEnv,
      oauth_enabled: oauthEnabled,
      oauth_client_id: settings.oauthClientId,
      oauth_client_secret: settings.oauthClientSecret,
      oauth_from_env: settings.oauthFromEnv
    },
    sources: sourceStatus(settings),
    plugin_toggles: categoryPluginToggles(settings),
    security: {
      client_ip: clientIp,
      policy: {
        block_crawlers: settings.security.blockCrawlers,
        rate_limit_enabled: settings.security.rateLimitEnabled,
        rate_limit_rpm: settings.security.rateLimitRpm,
        bruteforce_enabled: settings.security.bruteforceEnabled,
        bruteforce_max_failures: settings.security.bruteforceMaxFailures,
        bruteforce_ban_sec: settings.security.bruteforceBanSeconds
      },
      blacklist
    }
  });
}

async function handleAdminConfig(
  request: Request,
  env: Env,
  settings: Settings
): Promise<Response> {
  let payload: unknown;
  try {
    payload = await request.json<unknown>();
  } catch {
    return jsonWithCors(request, settings, { error: "invalid JSON body" }, 400);
  }

  if (!isRecord(payload) || !isRecord(payload["keys"])) {
    return jsonWithCors(request, settings, { error: 'body must be {"keys": {...}}' }, 400);
  }

  const clean = normalizeConfigUpdates(payload["keys"]);
  if (Object.keys(clean).length === 0) {
    return jsonWithCors(
      request,
      settings,
      { error: `no valid fields (allowed: ${[...CONFIGURABLE_KEYS].sort().join(", ")})` },
      400
    );
  }

  await saveConfigToD1(env.DB, clean);
  const reloadedD1 = await loadConfigFromD1(env.DB);
  const updatedSettings = buildSettings(env, reloadedD1);

  return jsonWithCors(request, updatedSettings, {
    status: "ok",
    storage: "d1",
    effective: "immediate",
    sources: sourceStatus(updatedSettings),
    plugin_toggles: categoryPluginToggles(updatedSettings)
  });
}

async function handleAdminBlacklist(
  request: Request,
  env: Env,
  settings: Settings
): Promise<Response> {
  if (request.method === "POST") {
    let payload: unknown;
    try {
      payload = await request.json<unknown>();
    } catch {
      return jsonWithCors(request, settings, { error: "invalid JSON body" }, 400);
    }
    const rawIp = isRecord(payload) && typeof payload["ip"] === "string" ? payload["ip"] : "";
    const targetIp = isValidBlacklistTarget(rawIp);
    if (!targetIp) {
      return jsonWithCors(
        request,
        settings,
        { error: "invalid ip or IPv4 CIDR (e.g. 1.2.3.4 or 1.2.3.0/24)" },
        400
      );
    }
    const reason =
      isRecord(payload) && typeof payload["reason"] === "string"
        ? payload["reason"].trim().slice(0, 120)
        : "manual ban";
    const ttlRaw = isRecord(payload) ? payload["ttl_seconds"] : undefined;
    const ttlSec =
      typeof ttlRaw === "number" && Number.isFinite(ttlRaw) && ttlRaw > 0
        ? Math.min(31_536_000, Math.floor(ttlRaw))
        : 0;
    const nowSec = Math.floor(Date.now() / 1000);
    await upsertBlacklistEntry(env.DB, {
      ip: targetIp,
      reason: reason || "manual ban",
      source: "manual",
      expires_at: ttlSec > 0 ? nowSec + ttlSec : 0,
      created_at: nowSec
    });
    return jsonWithCors(request, settings, {
      ok: true,
      blacklist: await listActiveBlacklistEntries(env.DB)
    });
  }

  let rawIp = new URL(request.url).searchParams.get("ip") ?? "";
  if (!rawIp) {
    try {
      const payload = await request.json<unknown>();
      if (isRecord(payload) && typeof payload["ip"] === "string") {
        rawIp = payload["ip"];
      }
    } catch {
      rawIp = "";
    }
  }
  const targetIp = isValidBlacklistTarget(rawIp);
  if (!targetIp) {
    return jsonWithCors(request, settings, { error: "valid ip is required" }, 400);
  }
  await deleteBlacklistEntry(env.DB, targetIp);
  return jsonWithCors(request, settings, {
    ok: true,
    blacklist: await listActiveBlacklistEntries(env.DB)
  });
}

async function handleAdminTest(
  request: Request,
  env: Env,
  settings: Settings,
  options: WorkerRuntimeOptions
): Promise<Response> {
  let payload: unknown;
  try {
    payload = await request.json<unknown>();
  } catch {
    return jsonWithCors(request, settings, { error: "invalid JSON body" }, 400);
  }

  const sourceName =
    isRecord(payload) && typeof payload["source"] === "string" ? payload["source"].trim() : "";
  const statusMap = sourceStatus(settings);
  if (!sourceName || !(sourceName in statusMap)) {
    return jsonWithCors(request, settings, { error: `unknown source '${sourceName}'` }, 400);
  }

  const throttle = await claimProbeThrottle(env.DB, sourceName, 30);
  if (!throttle.allowed) {
    return jsonWithCors(
      request,
      settings,
      {
        error: `test for '${sourceName}' is cooling down — wait ${throttle.retryAfterSeconds}s (keyless quotas)`
      },
      429
    );
  }

  const startedAt = Date.now();
  try {
    const http = new HttpClient({
      timeoutMs: settings.httpTimeoutMs,
      userAgent: settings.userAgent,
      fetchImpl: options.fetchImpl
    });
    const registry = new PluginRegistry(settings, http);
    const probe = registry.getProbePlugin(sourceName);
    if (!probe) {
      return jsonWithCors(request, settings, { ok: false, error: "source is disabled" }, 400);
    }

    let resultsCount = 0;
    if (probe.plugin.category === "images") {
      const res = await probe.plugin.searchImages(probe.runtime, "test", "any", "any", 1);
      resultsCount = res.length;
    } else if (probe.plugin.category === "videos") {
      const res = await probe.plugin.searchVideos(
        probe.runtime,
        "test",
        "any",
        undefined,
        undefined,
        "fhd",
        1
      );
      resultsCount = res.length;
    } else {
      const res = await probe.plugin.searchAudio(
        probe.runtime,
        "test",
        "any",
        undefined,
        undefined,
        1
      );
      resultsCount = res.length;
    }

    const warnings = probe.runtime.drainWarnings();
    return jsonWithCors(request, settings, {
      ok: true,
      latency_ms: Date.now() - startedAt,
      results: resultsCount,
      warnings
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    return jsonWithCors(request, settings, {
      ok: false,
      latency_ms: Date.now() - startedAt,
      error: msg.slice(0, 220)
    });
  }
}

export async function handleWorkerFetch(
  request: Request,
  env: Env,
  options: WorkerRuntimeOptions = {}
): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;

  if (path === "/health" && request.method === "GET") {
    return Response.json({
      status: "ok",
      service: SERVICE_NAME,
      version: SERVICE_VERSION,
      runtime: "cloudflare-workers"
    });
  }

  if (
    (path === "/.well-known/oauth-protected-resource" ||
      path === "/.well-known/oauth-protected-resource/mcp") &&
    request.method === "GET"
  ) {
    return handleProtectedResourceMetadata(request);
  }

  if (
    (path === "/.well-known/oauth-authorization-server" ||
      path === "/.well-known/openid-configuration") &&
    request.method === "GET"
  ) {
    return handleAuthorizationServerMetadata(request);
  }

  let d1Config: Record<string, string>;
  try {
    d1Config = await loadConfigFromD1(env.DB);
  } catch (err: unknown) {
    const detail = err instanceof Error ? err.message : String(err);
    return Response.json({ error: `D1 unavailable: ${detail}` }, { status: 500 });
  }

  const settings = buildSettings(env, d1Config);

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(request, settings) });
  }

  const isAdminApi = path.startsWith("/admin/api/");
  const isMcp = path === "/mcp" || path.startsWith("/mcp/");
  const isOAuth = path === "/oauth/authorize" || path === "/oauth/token";

  const sec = await enforceIpSecurity({
    request,
    env,
    settings,
    rateBucket:
      path === "/admin/api/login" || path === "/oauth/token"
        ? "auth"
        : isMcp
          ? "mcp"
          : isOAuth
            ? "oauth"
            : "admin",
    rateMultiplier:
      path === "/admin/api/login" || path === "/oauth/token"
        ? 0.25
        : isOAuth
          ? 0.5
          : 1
  });
  if (!sec.allowed) {
    return attachCors(request, settings, sec.response);
  }

  if ((path === "/" || path === "/admin") && request.method === "GET") {
    return Response.json({
      service: SERVICE_NAME,
      version: SERVICE_VERSION,
      mcp_endpoint: "/mcp",
      oauth_metadata: "/.well-known/oauth-authorization-server",
      admin_api: "/admin/api/status",
      health: "/health",
      note: "Deploy pages/ to Cloudflare Pages for the browser admin console."
    });
  }

  if (path === "/oauth/authorize") {
    return handleOAuthAuthorize(request, env, settings);
  }

  if (path === "/oauth/token") {
    const resp = await handleOAuthToken(request, env, settings);
    if (resp.status === 401) {
      await recordAuthFailure(env, settings, sec.clientIp, "auto: repeated OAuth token auth failures");
    }
    return resp;
  }

  if (path === "/admin/api/session" && request.method === "GET") {
    return handleAdminSession(request, settings, sec.clientIp);
  }
  if (path === "/admin/api/login" && request.method === "POST") {
    return handleAdminLogin(request, env, settings, sec.clientIp);
  }
  if (path === "/admin/api/logout" && request.method === "POST") {
    return handleAdminLogout(request, settings);
  }

  if (isAdminApi) {
    const access = await verifyAdminAccess(request, settings);
    if (!access.authorized) {
      if (access.reason === "unauthenticated") {
        const hadCredentialAttempt = Boolean(
          extractBearerToken(request.headers.get("authorization")) ||
            request.headers.get("cookie")?.includes("ms_admin_session")
        );
        if (hadCredentialAttempt) {
          await recordAuthFailure(env, settings, sec.clientIp, "auto: repeated invalid admin credentials");
        }
        return jsonWithCors(
          request,
          settings,
          { error: "unauthorized: please sign in or supply Authorization: Bearer <MCP_AUTH_TOKEN>" },
          401
        );
      }
      return jsonWithCors(
        request,
        settings,
        { error: "admin API is restricted to localhost unless admin credentials or MCP_AUTH_TOKEN is set" },
        403
      );
    }

    if (path === "/admin/api/account" && request.method === "POST") {
      return handleAdminAccountUpdate(request, env, settings);
    }
    if (path === "/admin/api/status" && request.method === "GET") {
      return handleAdminStatus(request, env, settings, sec.clientIp);
    }
    if (path === "/admin/api/config" && request.method === "POST") {
      return handleAdminConfig(request, env, settings);
    }
    if (path === "/admin/api/test" && request.method === "POST") {
      return handleAdminTest(request, env, settings, options);
    }
    if (
      path === "/admin/api/security/blacklist" &&
      (request.method === "POST" || request.method === "DELETE")
    ) {
      return handleAdminBlacklist(request, env, settings);
    }
    return jsonWithCors(request, settings, { error: "not found" }, 404);
  }

  if (isMcp) {
    const mcpAuth = await authorizeMcpRequest(request, env, settings);
    if (!mcpAuth.authorized) {
      if (request.headers.get("authorization")) {
        await recordAuthFailure(env, settings, sec.clientIp, "auto: repeated invalid MCP credentials");
      }
      return attachCors(request, settings, mcpAuth.response);
    }
    const mcpResponse = await handleMcpRequest(request, settings, options);
    return attachCors(request, settings, mcpResponse);
  }

  return jsonWithCors(request, settings, { error: "not found" }, 404);
}

const worker: ExportedHandler<Env> = {
  fetch(request: Request, env: Env): Promise<Response> {
    return handleWorkerFetch(request, env);
  }
};

export default worker;
