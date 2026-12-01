interface SourceStatusEntry {
  enabled: boolean;
  configured: boolean;
  reason: string;
  masked: string;
}

interface PluginToggleEntry {
  key: string;
  id: string;
  category: "images" | "videos" | "audio";
  toggle_enabled: boolean;
  active: boolean;
  from_env: boolean;
  requires_key: boolean;
  configured: boolean;
  disabled_reason: string;
}

interface SecurityPolicyStatus {
  block_crawlers: boolean;
  rate_limit_enabled: boolean;
  rate_limit_rpm: number;
  bruteforce_enabled: boolean;
  bruteforce_max_failures: number;
  bruteforce_ban_sec: number;
}

interface BlacklistEntry {
  ip: string;
  reason: string;
  source: "manual" | "auto_bruteforce";
  expires_at: number;
  created_at: number;
}

interface SessionResponse {
  authenticated: boolean;
  auth_mode: "password" | "token" | "localhost";
  username: string | null;
  account_configured: boolean;
  account_username: string | null;
  account_from_env: boolean;
  client_ip: string;
}

interface McpAuthStatus {
  bearer_enabled: boolean;
  token: string;
  token_from_env: boolean;
  oauth_enabled: boolean;
  oauth_client_id: string;
  oauth_client_secret: string;
  oauth_from_env: boolean;
}

interface StatusResponse {
  service: string;
  version: string;
  storage: string;
  auth_required: boolean;
  enable_openverse: boolean;
  mcp_url: string | null;
  admin_account: {
    configured: boolean;
    username: string | null;
    from_env: boolean;
  };
  mcp_auth: McpAuthStatus;
  sources: Record<string, SourceStatusEntry>;
  plugin_toggles: {
    images: PluginToggleEntry[];
    videos: PluginToggleEntry[];
    audio: PluginToggleEntry[];
  };
  security: {
    client_ip: string;
    policy: SecurityPolicyStatus;
    blacklist: BlacklistEntry[];
  };
}

interface ProbeResponse {
  ok: boolean;
  latency_ms?: number;
  results?: number;
  warnings?: string[];
  error?: string;
}

interface ErrorResponse {
  error?: string;
}

const TOKEN_STORAGE_KEY = "ms_token";
const ENDPOINT_STORAGE_KEY = "ms_mcp_url";
const KEY_FIELDS = [
  "pexels_api_key",
  "pixabay_api_key",
  "unsplash_access_key",
  "openverse_api_key",
  "coverr_api_key"
] as const;

function getRequiredElement<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing required element #${id}`);
  }
  return el as T;
}

function generateSecret(byteLength: number, prefix = ""): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  const encoded = btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  return `${prefix}${encoded}`;
}

function getToken(): string {
  const input = getRequiredElement<HTMLInputElement>("token-input");
  const trimmed = input.value.trim();
  if (trimmed) {
    localStorage.setItem(TOKEN_STORAGE_KEY, trimmed);
    return trimmed;
  }
  return localStorage.getItem(TOKEN_STORAGE_KEY) ?? "";
}

function authHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra ?? {}) };
  const token = getToken();
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  return headers;
}

function setBanner(element: HTMLElement, text: string, kind: "ok" | "err" | "warn" | "neutral"): void {
  element.textContent = text;
  element.className = "banner";
  if (kind === "ok") {
    element.classList.add("banner-ok");
  } else if (kind === "err") {
    element.classList.add("banner-err");
  } else if (kind === "warn") {
    element.classList.add("banner-warn");
  }
}

async function copyText(value: string, button: HTMLButtonElement): Promise<void> {
  const original = button.textContent ?? "复制";
  try {
    await navigator.clipboard.writeText(value);
    button.textContent = "已复制";
  } catch {
    button.textContent = "复制失败";
  }
  window.setTimeout(() => {
    button.textContent = original;
  }, 1500);
}

function updateAgentJsonPreview(): void {
  const endpointInput = getRequiredElement<HTMLInputElement>("mcp-endpoint-input");
  const tokenInput = getRequiredElement<HTMLInputElement>("mcp-token-field");
  const pre = getRequiredElement<HTMLPreElement>("agent-json-pre");

  const endpointUrl = endpointInput.value.trim() || `${window.location.origin}/mcp`;
  const token = tokenInput.value.trim();

  const serverEntry: Record<string, unknown> = {
    type: "streamable-http",
    url: endpointUrl
  };
  if (token) {
    serverEntry["headers"] = {
      Authorization: `Bearer ${token}`
    };
  }

  pre.textContent = JSON.stringify(
    {
      mcpServers: {
        "media-scout": serverEntry
      }
    },
    null,
    2
  );
}

async function fetchJsonWithTimeout<T>(
  url: string,
  init: RequestInit = {},
  timeoutMs = 15000
): Promise<{ status: number; ok: boolean; data: T }> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => {
    controller.abort();
  }, timeoutMs);
  try {
    const resp = await fetch(url, {
      ...init,
      credentials: "same-origin",
      signal: controller.signal
    });
    const data = (await resp.json()) as T;
    return { status: resp.status, ok: resp.ok, data };
  } finally {
    window.clearTimeout(timer);
  }
}

function renderToggleCategory(containerId: string, entries: readonly PluginToggleEntry[]): void {
  const container = getRequiredElement<HTMLElement>(containerId);
  container.replaceChildren();

  for (const item of entries) {
    const row = document.createElement("div");
    row.className = "toggle-item";

    const label = document.createElement("label");
    label.className = "toggle-label";
    label.htmlFor = item.key;

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.id = item.key;
    checkbox.checked = item.toggle_enabled;
    checkbox.disabled = item.from_env;
    checkbox.dataset["toggleKey"] = item.key;

    const code = document.createElement("code");
    code.textContent = item.id;

    label.appendChild(checkbox);
    label.appendChild(code);

    const badge = document.createElement("span");
    if (item.from_env) {
      badge.className = "badge badge-warn";
      badge.textContent = item.toggle_enabled ? "Env 托管 · 开" : "Env 托管 · 关";
    } else if (!item.toggle_enabled) {
      badge.className = "badge badge-off";
      badge.textContent = "已关闭";
    } else if (item.requires_key && !item.configured && !item.active) {
      badge.className = "badge badge-warn";
      badge.textContent = item.id === "openverse" ? "匿名(5/h)" : "缺 Key";
    } else {
      badge.className = "badge badge-ok";
      badge.textContent = "生效中";
    }

    row.appendChild(label);
    row.appendChild(badge);
    container.appendChild(row);
  }
}

function renderSourcesTable(sources: Record<string, SourceStatusEntry>): void {
  const tbody = getRequiredElement<HTMLTableSectionElement>("sources-tbody");
  tbody.replaceChildren();

  for (const [name, info] of Object.entries(sources)) {
    const tr = document.createElement("tr");

    const tdName = document.createElement("td");
    const code = document.createElement("code");
    code.textContent = name;
    tdName.appendChild(code);

    const tdStatus = document.createElement("td");
    const badge = document.createElement("span");
    badge.className = `badge ${info.enabled ? "badge-ok" : "badge-off"}`;
    badge.textContent = info.enabled ? "已启用" : "未启用";
    tdStatus.appendChild(badge);

    const tdMasked = document.createElement("td");
    tdMasked.textContent = info.masked;

    const tdProbe = document.createElement("td");
    const probeWrap = document.createElement("div");
    probeWrap.className = "probe-cell";

    const probeBtn = document.createElement("button");
    probeBtn.type = "button";
    probeBtn.className = "btn btn-secondary btn-sm";
    probeBtn.textContent = "测试";
    probeBtn.disabled = !info.enabled;

    const probeStatus = document.createElement("span");
    probeStatus.className = "probe-result";

    probeBtn.addEventListener("click", () => {
      void runProbe(name, probeBtn, probeStatus);
    });

    probeWrap.appendChild(probeBtn);
    probeWrap.appendChild(probeStatus);
    tdProbe.appendChild(probeWrap);

    tr.appendChild(tdName);
    tr.appendChild(tdStatus);
    tr.appendChild(tdMasked);
    tr.appendChild(tdProbe);
    tbody.appendChild(tr);
  }
}

function formatExpiry(expiresAt: number): string {
  if (!expiresAt) {
    return "永久";
  }
  const remaining = expiresAt - Math.floor(Date.now() / 1000);
  if (remaining <= 0) {
    return "即将清理";
  }
  if (remaining < 3600) {
    return `约 ${Math.ceil(remaining / 60)} 分钟后过期`;
  }
  return new Date(expiresAt * 1000).toLocaleString();
}

function renderBlacklistTable(entries: readonly BlacklistEntry[]): void {
  const tbody = getRequiredElement<HTMLTableSectionElement>("blacklist-tbody");
  tbody.replaceChildren();

  if (entries.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 5;
    td.textContent = "当前黑名单为空";
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  for (const item of entries) {
    const tr = document.createElement("tr");

    const tdIp = document.createElement("td");
    const code = document.createElement("code");
    code.textContent = item.ip;
    tdIp.appendChild(code);

    const tdSource = document.createElement("td");
    const badge = document.createElement("span");
    badge.className = `badge ${item.source === "auto_bruteforce" ? "badge-warn" : "badge-off"}`;
    badge.textContent = item.source === "auto_bruteforce" ? "自动防爆破" : "手动封禁";
    tdSource.appendChild(badge);

    const tdReason = document.createElement("td");
    tdReason.textContent = item.reason || "-";

    const tdExpires = document.createElement("td");
    tdExpires.textContent = formatExpiry(item.expires_at);

    const tdAction = document.createElement("td");
    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "btn btn-ghost btn-sm";
    removeBtn.textContent = "解封";
    removeBtn.addEventListener("click", () => {
      void removeBlacklistIp(item.ip);
    });
    tdAction.appendChild(removeBtn);

    tr.appendChild(tdIp);
    tr.appendChild(tdSource);
    tr.appendChild(tdReason);
    tr.appendChild(tdExpires);
    tr.appendChild(tdAction);
    tbody.appendChild(tr);
  }
}

async function runProbe(source: string, button: HTMLButtonElement, output: HTMLSpanElement): Promise<void> {
  button.disabled = true;
  output.className = "probe-result";
  output.textContent = "测试中…";

  try {
    const res = await fetchJsonWithTimeout<ProbeResponse>("/admin/api/test", {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ source })
    });
    if (res.ok && res.data.ok) {
      output.className = "probe-result probe-ok";
      const warnCount = res.data.warnings?.length ?? 0;
      const warnNote = warnCount > 0 ? `（${warnCount} 条提示）` : "";
      output.textContent = `正常 · ${res.data.results ?? 0} 条 · ${res.data.latency_ms ?? 0}ms${warnNote}`;
    } else {
      output.className = "probe-result probe-err";
      output.textContent = res.data.error ?? `HTTP ${res.status}`;
    }
  } catch (err: unknown) {
    output.className = "probe-result probe-err";
    output.textContent = err instanceof Error ? err.message : "请求失败";
  } finally {
    button.disabled = false;
  }
}

function populateMcpAuthPanel(data: StatusResponse): void {
  const endpointInput = getRequiredElement<HTMLInputElement>("mcp-endpoint-input");
  const tokenField = getRequiredElement<HTMLInputElement>("mcp-token-field");
  const oauthIdField = getRequiredElement<HTMLInputElement>("oauth-client-id-field");
  const oauthSecretField = getRequiredElement<HTMLInputElement>("oauth-client-secret-field");

  const storedEndpoint = localStorage.getItem(ENDPOINT_STORAGE_KEY);
  endpointInput.value = storedEndpoint || data.mcp_url || `${window.location.origin}/mcp`;

  tokenField.value = data.mcp_auth.token;
  tokenField.readOnly = data.mcp_auth.token_from_env;
  getRequiredElement<HTMLButtonElement>("gen-mcp-token-btn").disabled = data.mcp_auth.token_from_env;

  oauthIdField.value = data.mcp_auth.oauth_client_id;
  oauthSecretField.value = data.mcp_auth.oauth_client_secret;
  oauthIdField.readOnly = data.mcp_auth.oauth_from_env;
  oauthSecretField.readOnly = data.mcp_auth.oauth_from_env;
  getRequiredElement<HTMLButtonElement>("gen-oauth-id-btn").disabled = data.mcp_auth.oauth_from_env;
  getRequiredElement<HTMLButtonElement>("gen-oauth-secret-btn").disabled = data.mcp_auth.oauth_from_env;

  updateAgentJsonPreview();
}

function populateSecurityPanel(data: StatusResponse): void {
  getRequiredElement<HTMLElement>("client-ip-hint").textContent = `当前来访 IP：${data.security.client_ip}`;
  getRequiredElement<HTMLInputElement>("security_block_crawlers").checked = data.security.policy.block_crawlers;
  getRequiredElement<HTMLInputElement>("security_rate_limit_enabled").checked =
    data.security.policy.rate_limit_enabled;
  getRequiredElement<HTMLInputElement>("security_rate_limit_rpm").value = String(
    data.security.policy.rate_limit_rpm
  );
  getRequiredElement<HTMLInputElement>("security_bruteforce_enabled").checked =
    data.security.policy.bruteforce_enabled;
  getRequiredElement<HTMLInputElement>("security_bruteforce_max_failures").value = String(
    data.security.policy.bruteforce_max_failures
  );
  getRequiredElement<HTMLInputElement>("security_bruteforce_ban_sec").value = String(
    data.security.policy.bruteforce_ban_sec
  );
  renderBlacklistTable(data.security.blacklist);
}

function populateAccountPanel(data: StatusResponse): void {
  const hint = getRequiredElement<HTMLElement>("account-hint");
  const curWrap = getRequiredElement<HTMLElement>("current-pass-wrap");
  const userField = getRequiredElement<HTMLInputElement>("account-username");
  const passField = getRequiredElement<HTMLInputElement>("account-password");
  const curPassField = getRequiredElement<HTMLInputElement>("account-current-password");
  const saveBtn = getRequiredElement<HTMLButtonElement>("save-account-btn");

  if (data.admin_account.from_env) {
    hint.textContent = `当前管理员账号（${data.admin_account.username ?? ""}）由环境变量 ADMIN_USER / ADMIN_PASS 托管，请在 Cloudflare Secret 或 .env 中修改。`;
    curWrap.hidden = true;
    userField.value = data.admin_account.username ?? "";
    userField.readOnly = true;
    passField.readOnly = true;
    saveBtn.disabled = true;
    return;
  }

  userField.readOnly = false;
  passField.readOnly = false;
  saveBtn.disabled = false;
  userField.value = data.admin_account.username ?? "";
  passField.value = "";
  curPassField.value = "";
  curWrap.hidden = !data.admin_account.configured;
}

function updateLoginUi(session: SessionResponse): void {
  const modeHint = getRequiredElement<HTMLElement>("auth-mode-hint");
  const loginForm = getRequiredElement<HTMLFormElement>("password-login-form");
  const tokenBox = getRequiredElement<HTMLElement>("token-auth-box");
  const logoutBtn = getRequiredElement<HTMLButtonElement>("logout-btn");
  const mainPanels = getRequiredElement<HTMLElement>("main-panels");

  if (session.account_configured) {
    loginForm.hidden = session.authenticated;
    tokenBox.hidden = session.authenticated;
    logoutBtn.hidden = !session.authenticated;
    modeHint.textContent = session.authenticated
      ? `当前已登录管理员账号：${session.username ?? session.account_username ?? "admin"}`
      : "后台已启用管理员账号密码登录，请输入账号和密码解锁控制台（失败多次将自动防爆破封禁 IP）。";
  } else if (session.auth_mode === "token") {
    loginForm.hidden = true;
    tokenBox.hidden = false;
    logoutBtn.hidden = true;
    modeHint.textContent = "当前使用 Bearer Token / OAuth 密钥校验（也可在下方设置独立管理员账号密码）。";
  } else {
    loginForm.hidden = true;
    tokenBox.hidden = false;
    logoutBtn.hidden = true;
    modeHint.textContent =
      "当前仅本机回环地址开放访问，建议设置管理员账号密码或 Bearer Token 后再对外暴露。";
  }

  mainPanels.hidden = !session.authenticated;
}

async function loadStatus(): Promise<void> {
  const banner = getRequiredElement<HTMLElement>("status-banner");
  const serviceMeta = getRequiredElement<HTMLElement>("service-meta");

  setBanner(banner, "正在检测登录状态…", "neutral");
  try {
    const sessRes = await fetchJsonWithTimeout<SessionResponse & ErrorResponse>("/admin/api/session", {
      headers: authHeaders()
    });
    if (!sessRes.ok) {
      serviceMeta.textContent = `受限 (${sessRes.status})`;
      setBanner(banner, sessRes.data.error ?? "访问被安全策略拦截", "err");
      getRequiredElement<HTMLElement>("main-panels").hidden = true;
      return;
    }

    updateLoginUi(sessRes.data);
    if (!sessRes.data.authenticated) {
      serviceMeta.textContent = "未登录";
      setBanner(
        banner,
        sessRes.data.account_configured ? "请先使用管理员账号密码登录" : "请输入有效的 Bearer Token",
        "warn"
      );
      return;
    }

    const res = await fetchJsonWithTimeout<StatusResponse & ErrorResponse>("/admin/api/status", {
      headers: authHeaders()
    });
    if (!res.ok) {
      serviceMeta.textContent = `错误 ${res.status}`;
      setBanner(banner, res.data.error ?? "加载状态失败", "err");
      return;
    }

    serviceMeta.textContent = `${res.data.service} v${res.data.version} · ${res.data.storage.toUpperCase()}`;
    populateMcpAuthPanel(res.data);
    renderToggleCategory("toggles-images", res.data.plugin_toggles.images);
    renderToggleCategory("toggles-videos", res.data.plugin_toggles.videos);
    renderToggleCategory("toggles-audio", res.data.plugin_toggles.audio);
    renderSourcesTable(res.data.sources);
    populateSecurityPanel(res.data);
    populateAccountPanel(res.data);

    setBanner(
      banner,
      res.data.auth_required ? "已通过鉴权验证" : "当前未启用鉴权（建议设置管理员账号密码或 Bearer Token）",
      res.data.auth_required ? "ok" : "warn"
    );
  } catch (err: unknown) {
    serviceMeta.textContent = "连接失败";
    setBanner(banner, err instanceof Error ? err.message : "无法连接到管理接口", "err");
  }
}

async function saveConfigPayload(
  updates: Record<string, string | boolean | number>,
  msgEl: HTMLElement,
  button: HTMLButtonElement
): Promise<boolean> {
  button.disabled = true;
  setBanner(msgEl, "正在保存…", "neutral");
  try {
    const res = await fetchJsonWithTimeout<{ status?: string; error?: string }>("/admin/api/config", {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ keys: updates })
    });
    if (!res.ok) {
      setBanner(msgEl, res.data.error ?? `保存失败（HTTP ${res.status}）`, "err");
      return false;
    }
    setBanner(msgEl, "已保存，立即生效", "ok");
    await loadStatus();
    return true;
  } catch (err: unknown) {
    setBanner(msgEl, err instanceof Error ? err.message : "保存请求失败", "err");
    return false;
  } finally {
    button.disabled = false;
  }
}

async function saveMcpAuthConfig(updates: Record<string, string>): Promise<void> {
  const msgEl = getRequiredElement<HTMLElement>("auth-save-msg");
  const saveBtn = getRequiredElement<HTMLButtonElement>("save-auth-btn");
  const ok = await saveConfigPayload(updates, msgEl, saveBtn);
  if (ok && "mcp_auth_token" in updates) {
    const nextToken = updates["mcp_auth_token"] ?? "";
    const loginTokenInput = getRequiredElement<HTMLInputElement>("token-input");
    if (nextToken) {
      localStorage.setItem(TOKEN_STORAGE_KEY, nextToken);
      loginTokenInput.value = nextToken;
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      loginTokenInput.value = "";
    }
  }
}

async function removeBlacklistIp(ip: string): Promise<void> {
  const msgEl = getRequiredElement<HTMLElement>("blacklist-msg");
  try {
    const res = await fetchJsonWithTimeout<{ ok?: boolean; error?: string }>(
      "/admin/api/security/blacklist",
      {
        method: "DELETE",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ ip })
      }
    );
    if (!res.ok) {
      setBanner(msgEl, res.data.error ?? `解封失败（HTTP ${res.status}）`, "err");
      return;
    }
    setBanner(msgEl, `已解封 ${ip}`, "ok");
    await loadStatus();
  } catch (err: unknown) {
    setBanner(msgEl, err instanceof Error ? err.message : "请求失败", "err");
  }
}

function init(): void {
  const tokenInput = getRequiredElement<HTMLInputElement>("token-input");
  const savedToken = localStorage.getItem(TOKEN_STORAGE_KEY);
  if (savedToken) {
    tokenInput.value = savedToken;
  }

  getRequiredElement<HTMLFormElement>("password-login-form").addEventListener("submit", (event) => {
    event.preventDefault();
    void (async () => {
      const btn = getRequiredElement<HTMLButtonElement>("login-submit-btn");
      const banner = getRequiredElement<HTMLElement>("status-banner");
      const username = getRequiredElement<HTMLInputElement>("login-username").value.trim();
      const password = getRequiredElement<HTMLInputElement>("login-password").value;
      btn.disabled = true;
      setBanner(banner, "正在验证账号密码…", "neutral");
      try {
        const res = await fetchJsonWithTimeout<{ ok?: boolean; error?: string }>("/admin/api/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username, password })
        });
        if (!res.ok) {
          setBanner(banner, res.data.error ?? `登录失败（HTTP ${res.status}）`, "err");
          return;
        }
        getRequiredElement<HTMLInputElement>("login-password").value = "";
        await loadStatus();
      } catch (err: unknown) {
        setBanner(banner, err instanceof Error ? err.message : "登录请求失败", "err");
      } finally {
        btn.disabled = false;
      }
    })();
  });

  getRequiredElement<HTMLButtonElement>("logout-btn").addEventListener("click", () => {
    void (async () => {
      await fetchJsonWithTimeout<{ ok?: boolean }>("/admin/api/logout", { method: "POST" });
      await loadStatus();
    })();
  });

  const endpointInput = getRequiredElement<HTMLInputElement>("mcp-endpoint-input");
  const mcpTokenField = getRequiredElement<HTMLInputElement>("mcp-token-field");
  const oauthIdField = getRequiredElement<HTMLInputElement>("oauth-client-id-field");
  const oauthSecretField = getRequiredElement<HTMLInputElement>("oauth-client-secret-field");

  endpointInput.addEventListener("input", () => {
    const val = endpointInput.value.trim();
    if (val) {
      localStorage.setItem(ENDPOINT_STORAGE_KEY, val);
    } else {
      localStorage.removeItem(ENDPOINT_STORAGE_KEY);
    }
    updateAgentJsonPreview();
  });
  mcpTokenField.addEventListener("input", updateAgentJsonPreview);

  getRequiredElement<HTMLButtonElement>("gen-mcp-token-btn").addEventListener("click", () => {
    mcpTokenField.value = generateSecret(24);
    updateAgentJsonPreview();
  });
  getRequiredElement<HTMLButtonElement>("gen-oauth-id-btn").addEventListener("click", () => {
    oauthIdField.value = generateSecret(16, "ms_");
  });
  getRequiredElement<HTMLButtonElement>("gen-oauth-secret-btn").addEventListener("click", () => {
    oauthSecretField.value = generateSecret(30);
  });

  const copyEndpointBtn = getRequiredElement<HTMLButtonElement>("copy-endpoint-btn");
  copyEndpointBtn.addEventListener("click", () => {
    void copyText(endpointInput.value.trim() || `${window.location.origin}/mcp`, copyEndpointBtn);
  });
  const copyTokenBtn = getRequiredElement<HTMLButtonElement>("copy-mcp-token-btn");
  copyTokenBtn.addEventListener("click", () => {
    void copyText(mcpTokenField.value.trim(), copyTokenBtn);
  });
  const copyOauthIdBtn = getRequiredElement<HTMLButtonElement>("copy-oauth-id-btn");
  copyOauthIdBtn.addEventListener("click", () => {
    void copyText(oauthIdField.value.trim(), copyOauthIdBtn);
  });
  const copyOauthSecretBtn = getRequiredElement<HTMLButtonElement>("copy-oauth-secret-btn");
  copyOauthSecretBtn.addEventListener("click", () => {
    void copyText(oauthSecretField.value.trim(), copyOauthSecretBtn);
  });
  const copyAgentJsonBtn = getRequiredElement<HTMLButtonElement>("copy-agent-json-btn");
  copyAgentJsonBtn.addEventListener("click", () => {
    const text = getRequiredElement<HTMLPreElement>("agent-json-pre").textContent ?? "";
    void copyText(text, copyAgentJsonBtn);
  });

  getRequiredElement<HTMLFormElement>("mcp-auth-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const updates: Record<string, string> = {};
    if (!mcpTokenField.readOnly) {
      updates["mcp_auth_token"] = mcpTokenField.value.trim();
    }
    if (!oauthIdField.readOnly) {
      updates["oauth_client_id"] = oauthIdField.value.trim();
    }
    if (!oauthSecretField.readOnly) {
      updates["oauth_client_secret"] = oauthSecretField.value.trim();
    }
    if (Object.keys(updates).length === 0) {
      setBanner(getRequiredElement<HTMLElement>("auth-save-msg"), "当前鉴权项由 Env/Secret 托管，无法从网页修改", "warn");
      return;
    }
    void saveMcpAuthConfig(updates);
  });

  getRequiredElement<HTMLButtonElement>("clear-oauth-btn").addEventListener("click", () => {
    if (oauthIdField.readOnly || oauthSecretField.readOnly) {
      setBanner(getRequiredElement<HTMLElement>("auth-save-msg"), "OAuth 由 Env/Secret 托管，请在环境变量修改", "warn");
      return;
    }
    oauthIdField.value = "";
    oauthSecretField.value = "";
    void saveMcpAuthConfig({ oauth_client_id: "", oauth_client_secret: "" });
  });

  getRequiredElement<HTMLButtonElement>("refresh-btn").addEventListener("click", () => {
    void loadStatus();
  });

  getRequiredElement<HTMLButtonElement>("clear-token-btn").addEventListener("click", () => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    tokenInput.value = "";
    void loadStatus();
  });

  getRequiredElement<HTMLFormElement>("plugin-toggles-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const updates: Record<string, boolean> = {};
    const boxes = document.querySelectorAll<HTMLInputElement>("input[data-toggle-key]");
    for (const box of boxes) {
      const key = box.dataset["toggleKey"];
      if (key && !box.disabled) {
        updates[key] = box.checked;
      }
    }
    const msgEl = getRequiredElement<HTMLElement>("toggles-save-msg");
    const btn = getRequiredElement<HTMLButtonElement>("save-toggles-btn");
    if (Object.keys(updates).length === 0) {
      setBanner(msgEl, "当前所有开关均由环境变量托管", "warn");
      return;
    }
    void saveConfigPayload(updates, msgEl, btn);
  });

  getRequiredElement<HTMLFormElement>("config-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const keys: Record<string, string> = {};
    for (const field of KEY_FIELDS) {
      const value = getRequiredElement<HTMLInputElement>(field).value.trim();
      if (value) {
        keys[field] = value;
      }
    }
    const msgEl = getRequiredElement<HTMLElement>("save-msg");
    const btn = getRequiredElement<HTMLButtonElement>("save-btn");
    if (Object.keys(keys).length === 0) {
      setBanner(msgEl, "请输入需要更新的 API Key", "warn");
      return;
    }
    void saveConfigPayload(keys, msgEl, btn).then((ok) => {
      if (ok) {
        for (const field of KEY_FIELDS) {
          getRequiredElement<HTMLInputElement>(field).value = "";
        }
      }
    });
  });

  for (const btn of document.querySelectorAll<HTMLButtonElement>(".clear-key-btn")) {
    btn.addEventListener("click", () => {
      const key = btn.dataset["key"];
      if (!key) {
        return;
      }
      void saveConfigPayload(
        { [key]: "" },
        getRequiredElement<HTMLElement>("save-msg"),
        getRequiredElement<HTMLButtonElement>("save-btn")
      );
    });
  }

  getRequiredElement<HTMLFormElement>("security-policy-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const updates = {
      security_block_crawlers: getRequiredElement<HTMLInputElement>("security_block_crawlers").checked,
      security_rate_limit_enabled: getRequiredElement<HTMLInputElement>("security_rate_limit_enabled").checked,
      security_rate_limit_rpm: Number.parseInt(
        getRequiredElement<HTMLInputElement>("security_rate_limit_rpm").value || "120",
        10
      ),
      security_bruteforce_enabled: getRequiredElement<HTMLInputElement>("security_bruteforce_enabled").checked,
      security_bruteforce_max_failures: Number.parseInt(
        getRequiredElement<HTMLInputElement>("security_bruteforce_max_failures").value || "5",
        10
      ),
      security_bruteforce_ban_sec: Number.parseInt(
        getRequiredElement<HTMLInputElement>("security_bruteforce_ban_sec").value || "1800",
        10
      )
    };
    void saveConfigPayload(
      updates,
      getRequiredElement<HTMLElement>("security-save-msg"),
      getRequiredElement<HTMLButtonElement>("save-security-btn")
    );
  });

  getRequiredElement<HTMLFormElement>("blacklist-add-form").addEventListener("submit", (event) => {
    event.preventDefault();
    void (async () => {
      const btn = getRequiredElement<HTMLButtonElement>("add-blacklist-btn");
      const msgEl = getRequiredElement<HTMLElement>("blacklist-msg");
      const ip = getRequiredElement<HTMLInputElement>("blacklist-ip-input").value.trim();
      const reason = getRequiredElement<HTMLInputElement>("blacklist-reason-input").value.trim();
      const ttlEl = document.getElementById("blacklist-ttl-select");
      const ttl = Number.parseInt(ttlEl instanceof HTMLSelectElement ? ttlEl.value : "0", 10);
      btn.disabled = true;
      setBanner(msgEl, "正在写入黑名单…", "neutral");
      try {
        const res = await fetchJsonWithTimeout<{ ok?: boolean; error?: string }>(
          "/admin/api/security/blacklist",
          {
            method: "POST",
            headers: authHeaders({ "Content-Type": "application/json" }),
            body: JSON.stringify({ ip, reason, ttl_seconds: ttl })
          }
        );
        if (!res.ok) {
          setBanner(msgEl, res.data.error ?? `添加失败（HTTP ${res.status}）`, "err");
          return;
        }
        getRequiredElement<HTMLInputElement>("blacklist-ip-input").value = "";
        getRequiredElement<HTMLInputElement>("blacklist-reason-input").value = "";
        setBanner(msgEl, `已加入黑名单：${ip}`, "ok");
        await loadStatus();
      } catch (err: unknown) {
        setBanner(msgEl, err instanceof Error ? err.message : "请求失败", "err");
      } finally {
        btn.disabled = false;
      }
    })();
  });

  getRequiredElement<HTMLFormElement>("account-form").addEventListener("submit", (event) => {
    event.preventDefault();
    void (async () => {
      const btn = getRequiredElement<HTMLButtonElement>("save-account-btn");
      const msgEl = getRequiredElement<HTMLElement>("account-msg");
      const current_password = getRequiredElement<HTMLInputElement>("account-current-password").value;
      const username = getRequiredElement<HTMLInputElement>("account-username").value.trim();
      const password = getRequiredElement<HTMLInputElement>("account-password").value;
      btn.disabled = true;
      setBanner(msgEl, "正在更新管理员账号…", "neutral");
      try {
        const res = await fetchJsonWithTimeout<{ ok?: boolean; error?: string }>("/admin/api/account", {
          method: "POST",
          headers: authHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({ current_password, username, password })
        });
        if (!res.ok) {
          setBanner(msgEl, res.data.error ?? `保存失败（HTTP ${res.status}）`, "err");
          return;
        }
        setBanner(msgEl, `已启用管理员账号 ${username}，会话已更新`, "ok");
        await loadStatus();
      } catch (err: unknown) {
        setBanner(msgEl, err instanceof Error ? err.message : "保存失败", "err");
      } finally {
        btn.disabled = false;
      }
    })();
  });

  updateAgentJsonPreview();
  void loadStatus();
}

init();
