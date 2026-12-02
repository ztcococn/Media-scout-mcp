/**
 * OAuth 2.0 Authorization Server + Protected Resource Metadata + Dual Auth guard
 * for MCP clients (Streamable HTTP Bearer Token + Gemini/Web OAuth 2.0 connectors).
 */
import {
  constantTimeEqual,
  extractBearerToken,
  getCookieValue,
  randomToken,
  sha256Base64Url,
  sha256Hex
} from "./auth.js";
import type { Settings } from "./config.js";
import {
  consumeOAuthCode,
  deleteOAuthToken,
  findOAuthToken,
  storeOAuthCode,
  storeOAuthToken
} from "./db.js";
import type { Env } from "./env.js";
import { isRecord } from "./utils.js";

const AUTH_CODE_TTL_SEC = 300;
const ACCESS_TOKEN_TTL_SEC = 3600;
const REFRESH_TOKEN_TTL_SEC = 30 * 24 * 3600;
const DEFAULT_SCOPE = "mcp:tools";
const CSRF_COOKIE_NAME = "ms_oauth_csrf";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function originOf(request: Request): string {
  return new URL(request.url).origin;
}

function isOAuthConfigured(settings: Settings): boolean {
  return Boolean(settings.oauthClientId && settings.oauthClientSecret);
}

function oauthError(error: string, description: string, status = 400): Response {
  return new Response(
    JSON.stringify({ error, error_description: description }),
    {
      status,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store"
      }
    }
  );
}

function validRedirectUri(raw: string, allowlist: readonly string[]): URL | undefined {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return undefined;
    }
    if (allowlist.length === 0) {
      return parsed;
    }
    const candidate = parsed.toString();
    for (const pattern of allowlist) {
      if (pattern.endsWith("*")) {
        if (candidate.startsWith(pattern.slice(0, -1))) {
          return parsed;
        }
        continue;
      }
      try {
        const allowed = new URL(pattern);
        if (allowed.origin !== parsed.origin) {
          continue;
        }
        if (allowed.pathname === "/" || allowed.pathname === "") {
          return parsed;
        }
        if (parsed.pathname.startsWith(allowed.pathname)) {
          return parsed;
        }
      } catch {
        if (candidate === pattern) {
          return parsed;
        }
      }
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function handleProtectedResourceMetadata(request: Request): Response {
  const origin = originOf(request);
  return new Response(
    JSON.stringify({
      resource: `${origin}/mcp`,
      authorization_servers: [origin],
      bearer_methods_supported: ["header"],
      scopes_supported: [DEFAULT_SCOPE]
    }),
    {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "Access-Control-Allow-Origin": "*"
      }
    }
  );
}

export function handleAuthorizationServerMetadata(request: Request): Response {
  const origin = originOf(request);
  return new Response(
    JSON.stringify({
      issuer: origin,
      authorization_endpoint: `${origin}/oauth/authorize`,
      token_endpoint: `${origin}/oauth/token`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "client_credentials", "refresh_token"],
      token_endpoint_auth_methods_supported: ["client_secret_post", "client_secret_basic"],
      code_challenge_methods_supported: ["S256", "plain"],
      scopes_supported: [DEFAULT_SCOPE]
    }),
    {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "Access-Control-Allow-Origin": "*"
      }
    }
  );
}

function detectRequestLang(request: Request, url: URL): "zh" | "en" {
  const param = (url.searchParams.get("lang") ?? "").trim().toLowerCase();
  if (param === "zh" || param === "zh-cn") {
    return "zh";
  }
  if (param === "en") {
    return "en";
  }
  const accept = (request.headers.get("accept-language") ?? "").toLowerCase();
  return accept.includes("zh") ? "zh" : "en";
}

function renderAuthorizePage(params: {
  clientId: string;
  redirectUri: string;
  state: string;
  scope: string;
  codeChallenge: string;
  codeChallengeMethod: string;
  csrfToken: string;
  isHttps: boolean;
  lang: "zh" | "en";
}): Response {
  const isZh = params.lang === "zh";
  const html = `<!doctype html>
<html lang="${isZh ? "zh-CN" : "en"}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title id="page-title">${isZh ? "授权访问 media-scout-mcp" : "Authorize media-scout-mcp"}</title>
  <style>
    body{font-family:system-ui,-apple-system,sans-serif;background:#f5f7fb;color:#162032;margin:0;padding:32px 16px}
    .card{max-width:460px;margin:0 auto;background:#fff;border:1px solid #dce2ec;border-radius:10px;padding:24px}
    .head{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:8px}
    h1{margin:0;font-size:1.25rem}
    .lang-btn{padding:4px 10px;border-radius:6px;border:1px solid #dce2ec;background:#f8fafc;color:#526077;font-size:.78rem;font-weight:600;cursor:pointer;flex:0 0 auto}
    p{color:#526077;font-size:.92rem;line-height:1.5;margin-top:8px}
    .meta{background:#f5f7fb;border:1px solid #dce2ec;border-radius:6px;padding:12px;margin:16px 0;font-size:.86rem}
    .meta div{margin:4px 0;word-break:break-all}
    .actions{display:flex;gap:10px;margin-top:20px}
    .actions button{flex:1;padding:10px 16px;border-radius:6px;border:1px solid transparent;font-size:.92rem;font-weight:600;cursor:pointer}
    .approve{background:#1d4ed8;color:#fff}
    .deny{background:#eef2f6;color:#162032;border-color:#dce2ec}
  </style>
</head>
<body>
  <main class="card">
    <div class="head">
      <h1 id="heading">${isZh ? "授权连接 media-scout-mcp" : "Authorize media-scout-mcp"}</h1>
      <button type="button" id="lang-btn" class="lang-btn">${isZh ? "EN" : "中文"}</button>
    </div>
    <p id="desc">${
      isZh
        ? "外部客户端请求通过 OAuth 2.0 访问多媒体检索 MCP 工具（<code>search_images</code> / <code>search_videos</code> / <code>search_audio</code>）。"
        : "An external client is requesting OAuth 2.0 access to your media search MCP tools (<code>search_images</code> / <code>search_videos</code> / <code>search_audio</code>)."
    }</p>
    <div class="meta">
      <div><strong id="lbl-client">${isZh ? "客户端 ID" : "Client ID"}</strong>: <code>${escapeHtml(params.clientId)}</code></div>
      <div><strong id="lbl-redirect">${isZh ? "回调地址" : "Redirect URI"}</strong>: <code>${escapeHtml(params.redirectUri)}</code></div>
      <div><strong id="lbl-scope">${isZh ? "权限范围" : "Scope"}</strong>: <code>${escapeHtml(params.scope)}</code></div>
    </div>
    <form method="POST" action="/oauth/authorize">
      <input type="hidden" name="csrf_token" value="${escapeHtml(params.csrfToken)}" />
      <input type="hidden" name="client_id" value="${escapeHtml(params.clientId)}" />
      <input type="hidden" name="redirect_uri" value="${escapeHtml(params.redirectUri)}" />
      <input type="hidden" name="state" value="${escapeHtml(params.state)}" />
      <input type="hidden" name="scope" value="${escapeHtml(params.scope)}" />
      <input type="hidden" name="code_challenge" value="${escapeHtml(params.codeChallenge)}" />
      <input type="hidden" name="code_challenge_method" value="${escapeHtml(params.codeChallengeMethod)}" />
      <div class="actions">
        <button type="submit" name="decision" value="approve" id="btn-approve" class="approve">${isZh ? "同意授权" : "Approve"}</button>
        <button type="submit" name="decision" value="deny" id="btn-deny" class="deny">${isZh ? "拒绝" : "Deny"}</button>
      </div>
    </form>
  </main>
  <script>
    (function(){
      var lang="${params.lang}";
      var copy={
        zh:{
          htmlLang:"zh-CN",
          title:"授权访问 media-scout-mcp",
          heading:"授权连接 media-scout-mcp",
          toggle:"EN",
          desc:"外部客户端请求通过 OAuth 2.0 访问多媒体检索 MCP 工具（<code>search_images</code> / <code>search_videos</code> / <code>search_audio</code>）。",
          client:"客户端 ID",
          redirect:"回调地址",
          scope:"权限范围",
          approve:"同意授权",
          deny:"拒绝"
        },
        en:{
          htmlLang:"en",
          title:"Authorize media-scout-mcp",
          heading:"Authorize media-scout-mcp",
          toggle:"中文",
          desc:"An external client is requesting OAuth 2.0 access to your media search MCP tools (<code>search_images</code> / <code>search_videos</code> / <code>search_audio</code>).",
          client:"Client ID",
          redirect:"Redirect URI",
          scope:"Scope",
          approve:"Approve",
          deny:"Deny"
        }
      };
      var btn=document.getElementById("lang-btn");
      if(btn){
        btn.addEventListener("click",function(){
          lang=lang==="zh"?"en":"zh";
          var c=copy[lang];
          document.documentElement.lang=c.htmlLang;
          document.title=c.title;
          document.getElementById("heading").textContent=c.heading;
          btn.textContent=c.toggle;
          document.getElementById("desc").innerHTML=c.desc;
          document.getElementById("lbl-client").textContent=c.client;
          document.getElementById("lbl-redirect").textContent=c.redirect;
          document.getElementById("lbl-scope").textContent=c.scope;
          document.getElementById("btn-approve").textContent=c.approve;
          document.getElementById("btn-deny").textContent=c.deny;
        });
      }
    })();
  </script>
</body>
</html>`;

  const cookieFlags = [
    `${CSRF_COOKIE_NAME}=${params.csrfToken}`,
    "HttpOnly",
    "SameSite=Lax",
    "Path=/oauth/authorize",
    `Max-Age=${AUTH_CODE_TTL_SEC}`
  ];
  if (params.isHttps) {
    cookieFlags.push("Secure");
  }

  return new Response(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Frame-Options": "DENY",
      "Set-Cookie": cookieFlags.join("; ")
    }
  });
}

export async function handleOAuthAuthorize(
  request: Request,
  env: Env,
  settings: Settings
): Promise<Response> {
  if (!isOAuthConfigured(settings)) {
    return oauthError("unauthorized_client", "OAuth 2.0 is not enabled on this server", 400);
  }

  if (request.method === "GET") {
    const url = new URL(request.url);
    const responseType = url.searchParams.get("response_type") ?? "";
    const clientId = (url.searchParams.get("client_id") ?? "").trim();
    const redirectRaw = (url.searchParams.get("redirect_uri") ?? "").trim();
    const state = url.searchParams.get("state") ?? "";
    const scope = (url.searchParams.get("scope") ?? "").trim() || DEFAULT_SCOPE;
    const codeChallenge = (url.searchParams.get("code_challenge") ?? "").trim();
    const codeChallengeMethod = (url.searchParams.get("code_challenge_method") ?? "").trim();

    if (responseType !== "code") {
      return oauthError("unsupported_response_type", "Only response_type=code is supported", 400);
    }
    if (!clientId || !constantTimeEqual(clientId, settings.oauthClientId)) {
      return oauthError("invalid_client", "Unknown or mismatched client_id", 400);
    }
    const redirectUrl = validRedirectUri(redirectRaw, settings.oauthRedirectAllowlist);
    if (!redirectUrl) {
      return oauthError("invalid_request", "Valid and allowlisted redirect_uri is required", 400);
    }
    if (
      codeChallenge &&
      codeChallengeMethod !== "" &&
      codeChallengeMethod !== "S256" &&
      codeChallengeMethod !== "plain"
    ) {
      return oauthError("invalid_request", "Unsupported code_challenge_method", 400);
    }

    const csrfToken = randomToken(18);
    const isHttps = url.protocol === "https:";

    return renderAuthorizePage({
      clientId,
      redirectUri: redirectUrl.toString(),
      state,
      scope,
      codeChallenge,
      codeChallengeMethod: codeChallenge ? codeChallengeMethod || "plain" : "",
      csrfToken,
      isHttps,
      lang: detectRequestLang(request, url)
    });
  }

  if (request.method === "POST") {
    const form = await request.formData();
    const strField = (name: string): string => {
      const value = form.get(name);
      return typeof value === "string" ? value.trim() : "";
    };

    const formCsrf = strField("csrf_token");
    const cookieCsrf = getCookieValue(request, CSRF_COOKIE_NAME);
    if (!formCsrf || !cookieCsrf || !constantTimeEqual(formCsrf, cookieCsrf)) {
      return oauthError("access_denied", "Missing or invalid CSRF token on consent form", 403);
    }

    const clientId = strField("client_id");
    const redirectRaw = strField("redirect_uri");
    const state = strField("state");
    const scope = strField("scope") || DEFAULT_SCOPE;
    const codeChallenge = strField("code_challenge");
    const codeChallengeMethod = strField("code_challenge_method");
    const decision = strField("decision");

    if (!clientId || !constantTimeEqual(clientId, settings.oauthClientId)) {
      return oauthError("invalid_client", "Unknown or mismatched client_id", 400);
    }
    const redirectUrl = validRedirectUri(redirectRaw, settings.oauthRedirectAllowlist);
    if (!redirectUrl) {
      return oauthError("invalid_request", "Valid and allowlisted redirect_uri is required", 400);
    }

    if (decision === "deny") {
      redirectUrl.searchParams.set("error", "access_denied");
      if (state) {
        redirectUrl.searchParams.set("state", state);
      }
      return Response.redirect(redirectUrl.toString(), 302);
    }

    const code = randomToken(24);
    const nowSec = Math.floor(Date.now() / 1000);
    await storeOAuthCode(env.DB, {
      code,
      client_id: clientId,
      redirect_uri: redirectUrl.toString(),
      code_challenge: codeChallenge,
      code_challenge_method: codeChallengeMethod,
      scope,
      expires_at: nowSec + AUTH_CODE_TTL_SEC
    });

    redirectUrl.searchParams.set("code", code);
    if (state) {
      redirectUrl.searchParams.set("state", state);
    }
    return Response.redirect(redirectUrl.toString(), 302);
  }

  return oauthError("invalid_request", "Method not allowed", 405);
}

async function parseTokenBody(request: Request): Promise<Record<string, string>> {
  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();
  const raw = await request.text();
  if (!raw.trim()) {
    return {};
  }

  if (contentType.includes("application/json")) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (!isRecord(parsed)) {
        return {};
      }
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === "string") {
          out[k] = v;
        }
      }
      return out;
    } catch {
      return {};
    }
  }

  const params = new URLSearchParams(raw);
  const out: Record<string, string> = {};
  for (const [k, v] of params.entries()) {
    out[k] = v;
  }
  return out;
}

function extractClientCredentials(
  request: Request,
  body: Readonly<Record<string, string>>
): { clientId: string; clientSecret: string } {
  const authHeader = request.headers.get("authorization") ?? "";
  const basicMatch = /^Basic\s+(.+)$/i.exec(authHeader.trim());
  if (basicMatch?.[1]) {
    try {
      const decoded = atob(basicMatch[1].trim());
      const colonIdx = decoded.indexOf(":");
      if (colonIdx !== -1) {
        return {
          clientId: decodeURIComponent(decoded.slice(0, colonIdx)),
          clientSecret: decodeURIComponent(decoded.slice(colonIdx + 1))
        };
      }
    } catch {
      // ignore malformed basic header and fall back to body params
    }
  }

  return {
    clientId: (body["client_id"] ?? "").trim(),
    clientSecret: (body["client_secret"] ?? "").trim()
  };
}

async function issueTokenPair(
  db: D1Database,
  clientId: string,
  scope: string,
  includeRefreshToken: boolean
): Promise<Response> {
  const nowSec = Math.floor(Date.now() / 1000);
  const accessToken = randomToken(32);
  const accessHash = await sha256Hex(accessToken);

  await storeOAuthToken(db, {
    token_hash: accessHash,
    token_type: "access",
    client_id: clientId,
    scope,
    expires_at: nowSec + ACCESS_TOKEN_TTL_SEC,
    created_at: nowSec
  });

  const responsePayload: Record<string, unknown> = {
    access_token: accessToken,
    token_type: "Bearer",
    expires_in: ACCESS_TOKEN_TTL_SEC,
    scope
  };

  if (includeRefreshToken) {
    const refreshToken = randomToken(32);
    const refreshHash = await sha256Hex(refreshToken);
    await storeOAuthToken(db, {
      token_hash: refreshHash,
      token_type: "refresh",
      client_id: clientId,
      scope,
      expires_at: nowSec + REFRESH_TOKEN_TTL_SEC,
      created_at: nowSec
    });
    responsePayload["refresh_token"] = refreshToken;
  }

  return new Response(JSON.stringify(responsePayload), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*"
    }
  });
}

async function verifyPkce(
  codeChallenge: string,
  codeChallengeMethod: string,
  codeVerifier: string
): Promise<boolean> {
  if (!codeChallenge) {
    return true;
  }
  if (!codeVerifier) {
    return false;
  }
  if (codeChallengeMethod === "S256") {
    const computed = await sha256Base64Url(codeVerifier);
    return constantTimeEqual(computed, codeChallenge);
  }
  return constantTimeEqual(codeVerifier, codeChallenge);
}

export async function handleOAuthToken(
  request: Request,
  env: Env,
  settings: Settings
): Promise<Response> {
  if (request.method !== "POST") {
    return oauthError("invalid_request", "POST method required", 405);
  }
  if (!isOAuthConfigured(settings)) {
    return oauthError("invalid_client", "OAuth 2.0 is not configured on this server", 401);
  }

  const body = await parseTokenBody(request);
  const { clientId, clientSecret } = extractClientCredentials(request, body);
  if (
    !clientId ||
    !clientSecret ||
    !constantTimeEqual(clientId, settings.oauthClientId) ||
    !constantTimeEqual(clientSecret, settings.oauthClientSecret)
  ) {
    return oauthError("invalid_client", "Invalid client_id or client_secret", 401);
  }

  const grantType = (body["grant_type"] ?? "").trim();
  const nowSec = Math.floor(Date.now() / 1000);

  if (grantType === "client_credentials") {
    const scope = (body["scope"] ?? "").trim() || DEFAULT_SCOPE;
    return issueTokenPair(env.DB, clientId, scope, false);
  }

  if (grantType === "authorization_code") {
    const code = (body["code"] ?? "").trim();
    const redirectUri = (body["redirect_uri"] ?? "").trim();
    const codeVerifier = (body["code_verifier"] ?? "").trim();
    if (!code) {
      return oauthError("invalid_request", "Missing authorization code", 400);
    }

    const record = await consumeOAuthCode(env.DB, code);
    if (!record || record.expires_at < nowSec) {
      return oauthError("invalid_grant", "Authorization code is invalid or expired", 400);
    }
    if (!constantTimeEqual(record.client_id, clientId)) {
      return oauthError("invalid_grant", "Client mismatch for authorization code", 400);
    }
    if (redirectUri && record.redirect_uri !== redirectUri) {
      return oauthError("invalid_grant", "redirect_uri mismatch", 400);
    }
    const pkceOk = await verifyPkce(
      record.code_challenge,
      record.code_challenge_method,
      codeVerifier
    );
    if (!pkceOk) {
      return oauthError("invalid_grant", "PKCE code_verifier verification failed", 400);
    }

    return issueTokenPair(env.DB, clientId, record.scope || DEFAULT_SCOPE, true);
  }

  if (grantType === "refresh_token") {
    const refreshToken = (body["refresh_token"] ?? "").trim();
    if (!refreshToken) {
      return oauthError("invalid_request", "Missing refresh_token", 400);
    }
    const refreshHash = await sha256Hex(refreshToken);
    const stored = await findOAuthToken(env.DB, refreshHash, "refresh");
    if (!stored || stored.expires_at < nowSec || !constantTimeEqual(stored.client_id, clientId)) {
      return oauthError("invalid_grant", "Refresh token is invalid or expired", 400);
    }
    await deleteOAuthToken(env.DB, refreshHash);
    return issueTokenPair(env.DB, clientId, stored.scope || DEFAULT_SCOPE, true);
  }

  return oauthError(
    "unsupported_grant_type",
    "Supported grants: authorization_code, client_credentials, refresh_token",
    400
  );
}

/**
 * Dual-auth MCP request guard:
 * - If neither Bearer Token nor OAuth 2.0 is configured, MCP is open.
 * - Otherwise accepts either static Bearer Token OR a D1-issued OAuth access token.
 */
export async function authorizeMcpRequest(
  request: Request,
  env: Env,
  settings: Settings
): Promise<{ authorized: true } | { authorized: false; response: Response }> {
  const hasBearer = Boolean(settings.authToken);
  const hasOAuth = isOAuthConfigured(settings);
  if (!hasBearer && !hasOAuth) {
    return { authorized: true };
  }

  const token = extractBearerToken(request.headers.get("authorization"));
  if (token) {
    if (hasBearer && constantTimeEqual(token, settings.authToken)) {
      return { authorized: true };
    }
    if (hasOAuth) {
      const tokenHash = await sha256Hex(token);
      const stored = await findOAuthToken(env.DB, tokenHash, "access");
      const nowSec = Math.floor(Date.now() / 1000);
      if (
        stored &&
        stored.expires_at >= nowSec &&
        constantTimeEqual(stored.client_id, settings.oauthClientId)
      ) {
        return { authorized: true };
      }
    }
  }

  const origin = originOf(request);
  return {
    authorized: false,
    response: new Response(
      JSON.stringify({
        error: "unauthorized: supply Authorization: Bearer <token> or authenticate via OAuth 2.0"
      }),
      {
        status: 401,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "WWW-Authenticate": `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource"`
        }
      }
    )
  };
}
