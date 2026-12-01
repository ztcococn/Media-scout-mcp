interface SourceStatusEntry {
  enabled: boolean;
  configured: boolean;
  reason: string;
  masked: string;
  capabilities?: ("images" | "videos" | "audio")[];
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

type TabId = "sources" | "mcp" | "security" | "system";
type FilterKind = "all" | "images" | "videos" | "audio" | "keyed" | "keyless";

interface SourceKeyMeta {
  configKey: string;
  envName: string;
  label: string;
}

interface UnifiedSourceItem {
  id: string;
  status: SourceStatusEntry;
  toggles: PluginToggleEntry[];
  categories: ("images" | "videos" | "audio")[];
  keyMeta: SourceKeyMeta | undefined;
}

const TOKEN_STORAGE_KEY = "ms_token";
const ENDPOINT_STORAGE_KEY = "ms_mcp_url";
const VALID_TABS: readonly TabId[] = ["sources", "mcp", "security", "system"];

const SOURCE_KEY_MAP: Record<string, SourceKeyMeta> = {
  pexels: { configKey: "pexels_api_key", envName: "PEXELS_API_KEY", label: "Pexels API Key" },
  pixabay: { configKey: "pixabay_api_key", envName: "PIXABAY_API_KEY", label: "Pixabay API Key" },
  unsplash: { configKey: "unsplash_access_key", envName: "UNSPLASH_ACCESS_KEY", label: "Unsplash Access Key" },
  openverse: { configKey: "openverse_api_key", envName: "OPENVERSE_API_KEY", label: "Openverse API Key（可选，免匿名 5/h 限流）" },
  coverr: { configKey: "coverr_api_key", envName: "COVERR_API_KEY", label: "Coverr API Key" }
};

const CATEGORY_LABELS: Record<"images" | "videos" | "audio", string> = {
  images: "图片",
  videos: "视频",
  audio: "音频"
};

let latestStatus: StatusResponse | null = null;
let latestSession: SessionResponse | null = null;
let activeFilter: FilterKind = "all";
let searchQuery = "";
const pendingToggleChanges = new Map<string, boolean>();
const probeCache = new Map<string, { ok: boolean; text: string }>();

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

function setGlobalBanner(text: string, kind: "warn" | "err" | "none"): void {
  const el = getRequiredElement<HTMLElement>("global-banner");
  if (kind === "none" || !text) {
    el.hidden = true;
    el.textContent = "";
    el.className = "global-banner";
    return;
  }
  el.hidden = false;
  el.textContent = text;
  el.className = `global-banner ${kind === "err" ? "banner-err" : "banner-warn"}`;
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

function switchTab(next: TabId, syncHash = true): void {
  for (const id of VALID_TABS) {
    const btn = getRequiredElement<HTMLButtonElement>(`tab-btn-${id}`);
    const panel = getRequiredElement<HTMLElement>(`tab-panel-${id}`);
    const isActive = id === next;
    btn.classList.toggle("is-active", isActive);
    btn.setAttribute("aria-selected", String(isActive));
    panel.hidden = !isActive;
  }
  if (syncHash && window.location.hash !== `#${next}`) {
    window.history.replaceState(null, "", `#${next}`);
  }
}

function readInitialTabFromHash(): TabId {
  const raw = window.location.hash.replace(/^#/, "").trim();
  if ((VALID_TABS as readonly string[]).includes(raw)) {
    return raw as TabId;
  }
  return "sources";
}

function updateSaveTogglesButton(): void {
  const btn = getRequiredElement<HTMLButtonElement>("save-toggles-btn");
  const count = pendingToggleChanges.size;
  btn.disabled = count === 0;
  btn.textContent = count > 0 ? `保存开关变更 (${count})` : "保存开关变更";
}

function buildUnifiedSources(data: StatusResponse): UnifiedSourceItem[] {
  const togglesBySource = new Map<string, PluginToggleEntry[]>();
  const allToggles = [
    ...data.plugin_toggles.images,
    ...data.plugin_toggles.videos,
    ...data.plugin_toggles.audio
  ];
  for (const entry of allToggles) {
    const list = togglesBySource.get(entry.id) ?? [];
    list.push(entry);
    togglesBySource.set(entry.id, list);
  }

  const items: UnifiedSourceItem[] = [];
  for (const [id, status] of Object.entries(data.sources)) {
    const toggles = togglesBySource.get(id) ?? [];
    const categories = Array.from(
      new Set<"images" | "videos" | "audio">([
        ...(status.capabilities ?? []),
        ...toggles.map((t) => t.category)
      ])
    );
    items.push({
      id,
      status,
      toggles,
      categories,
      keyMeta: SOURCE_KEY_MAP[id]
    });
  }

  items.sort((a, b) => {
    const aKeyed = a.keyMeta ? 0 : 1;
    const bKeyed = b.keyMeta ? 0 : 1;
    if (aKeyed !== bKeyed) {
      return aKeyed - bKeyed;
    }
    return a.id.localeCompare(b.id);
  });

  return items;
}

function updateKpis(data: StatusResponse): void {
  const sourceList = Object.values(data.sources);
  const enabledSources = sourceList.filter((s) => s.enabled).length;
  const activeImages = data.plugin_toggles.images.filter((p) => p.active).length;
  const activeVideos = data.plugin_toggles.videos.filter((p) => p.active).length;
  const activeAudio = data.plugin_toggles.audio.filter((p) => p.active).length;

  getRequiredElement<HTMLElement>("kpi-sources-active").textContent = String(enabledSources);
  getRequiredElement<HTMLElement>("kpi-sources-total").textContent = `共 ${sourceList.length} 个数据源`;
  getRequiredElement<HTMLElement>("kpi-images-active").textContent = `${activeImages} / ${data.plugin_toggles.images.length}`;
  getRequiredElement<HTMLElement>("kpi-videos-active").textContent = `${activeVideos} / ${data.plugin_toggles.videos.length}`;
  getRequiredElement<HTMLElement>("kpi-audio-active").textContent = `${activeAudio} / ${data.plugin_toggles.audio.length}`;

  getRequiredElement<HTMLElement>("tab-badge-sources").textContent = `${enabledSources}/${sourceList.length}`;
  const blBadge = getRequiredElement<HTMLElement>("tab-badge-blacklist");
  const blCount = data.security.blacklist.length;
  blBadge.textContent = String(blCount);
  blBadge.hidden = blCount === 0;
}

function matchesSourceFilter(item: UnifiedSourceItem): boolean {
  if (activeFilter === "images" && !item.categories.includes("images")) {
    return false;
  }
  if (activeFilter === "videos" && !item.categories.includes("videos")) {
    return false;
  }
  if (activeFilter === "audio" && !item.categories.includes("audio")) {
    return false;
  }
  if (activeFilter === "keyed" && !item.keyMeta) {
    return false;
  }
  if (activeFilter === "keyless" && item.keyMeta) {
    return false;
  }
  if (searchQuery) {
    const q = searchQuery.toLowerCase();
    const haystack = `${item.id} ${item.keyMeta?.label ?? ""} ${item.categories.map((c) => CATEGORY_LABELS[c]).join(" ")}`.toLowerCase();
    if (!haystack.includes(q)) {
      return false;
    }
  }
  return true;
}

function renderSourcesGrid(): void {
  const grid = getRequiredElement<HTMLElement>("sources-grid");
  grid.replaceChildren();

  if (!latestStatus) {
    return;
  }

  const allItems = buildUnifiedSources(latestStatus);
  const filtered = allItems.filter(matchesSourceFilter);

  if (filtered.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "没有匹配的数据源，请调整筛选条件。";
    grid.appendChild(empty);
    return;
  }

  for (const item of filtered) {
    const card = document.createElement("article");
    card.className = "source-card";

    const cardDirty = item.toggles.some((t) => pendingToggleChanges.has(t.key));
    if (cardDirty) {
      card.classList.add("is-dirty");
    }

    const head = document.createElement("div");
    head.className = "source-card-head";

    const titleWrap = document.createElement("div");
    titleWrap.className = "source-title-wrap";

    const titleRow = document.createElement("div");
    titleRow.className = "source-title-row";

    const nameEl = document.createElement("span");
    nameEl.className = "source-name";
    nameEl.textContent = item.id;

    const statusBadge = document.createElement("span");
    if (item.status.enabled) {
      statusBadge.className = "badge badge-ok";
      statusBadge.textContent = "运行中";
    } else if (item.keyMeta && !item.status.configured) {
      statusBadge.className = "badge badge-warn";
      statusBadge.textContent = item.id === "openverse" ? "匿名/待配 Key" : "缺 API Key";
    } else {
      statusBadge.className = "badge badge-off";
      statusBadge.textContent = "已停用";
    }

    titleRow.appendChild(nameEl);
    titleRow.appendChild(statusBadge);

    const capTags = document.createElement("div");
    capTags.className = "cap-tags";
    for (const cat of item.categories) {
      const tag = document.createElement("span");
      tag.className = "cap-tag";
      tag.textContent = CATEGORY_LABELS[cat];
      capTags.appendChild(tag);
    }

    titleWrap.appendChild(titleRow);
    titleWrap.appendChild(capTags);
    head.appendChild(titleWrap);
    card.appendChild(head);

    if (item.toggles.length > 0) {
      const togglesWrap = document.createElement("div");
      togglesWrap.className = "source-toggles";

      for (const toggle of item.toggles) {
        const row = document.createElement("div");
        row.className = "source-toggle-row";

        const left = document.createElement("div");
        left.className = "source-toggle-left";

        const catLabel = document.createElement("label");
        catLabel.className = "source-toggle-cat";
        catLabel.htmlFor = `toggle-${toggle.key}`;
        catLabel.textContent = `${CATEGORY_LABELS[toggle.category]}检索`;

        const stateBadge = document.createElement("span");
        const effectiveChecked = pendingToggleChanges.has(toggle.key)
          ? (pendingToggleChanges.get(toggle.key) ?? toggle.toggle_enabled)
          : toggle.toggle_enabled;

        if (toggle.from_env) {
          stateBadge.className = "badge badge-warn";
          stateBadge.textContent = toggle.toggle_enabled ? "Env · 开" : "Env · 关";
        } else if (pendingToggleChanges.has(toggle.key)) {
          stateBadge.className = "badge badge-warn";
          stateBadge.textContent = "待保存";
        } else if (!effectiveChecked) {
          stateBadge.className = "badge badge-off";
          stateBadge.textContent = "关闭";
        } else if (toggle.requires_key && !toggle.configured && !toggle.active) {
          stateBadge.className = "badge badge-warn";
          stateBadge.textContent = toggle.id === "openverse" ? "匿名(5/h)" : "缺 Key";
        } else {
          stateBadge.className = "badge badge-ok";
          stateBadge.textContent = "生效";
        }

        left.appendChild(catLabel);
        left.appendChild(stateBadge);

        const switchInput = document.createElement("input");
        switchInput.type = "checkbox";
        switchInput.className = "switch-input";
        switchInput.id = `toggle-${toggle.key}`;
        switchInput.checked = effectiveChecked;
        switchInput.disabled = toggle.from_env;

        switchInput.addEventListener("change", () => {
          if (switchInput.checked === toggle.toggle_enabled) {
            pendingToggleChanges.delete(toggle.key);
          } else {
            pendingToggleChanges.set(toggle.key, switchInput.checked);
          }
          updateSaveTogglesButton();
          renderSourcesGrid();
        });

        row.appendChild(left);
        row.appendChild(switchInput);
        togglesWrap.appendChild(row);
      }

      card.appendChild(togglesWrap);
    }

    if (item.keyMeta) {
      const keyMeta = item.keyMeta;
      const keyBox = document.createElement("div");
      keyBox.className = "source-key-box";

      const keyHead = document.createElement("div");
      keyHead.className = "source-key-head";

      const keyLabel = document.createElement("span");
      keyLabel.textContent = keyMeta.label;

      const keyState = document.createElement("span");
      keyState.textContent = item.status.masked;

      keyHead.appendChild(keyLabel);
      keyHead.appendChild(keyState);

      const keyRow = document.createElement("div");
      keyRow.className = "source-key-row";

      const keyInput = document.createElement("input");
      keyInput.type = "password";
      keyInput.autocomplete = "off";
      keyInput.placeholder = `输入新 ${keyMeta.envName}…`;

      const saveKeyBtn = document.createElement("button");
      saveKeyBtn.type = "button";
      saveKeyBtn.className = "btn btn-secondary btn-sm";
      saveKeyBtn.textContent = "保存 Key";

      const clearKeyBtn = document.createElement("button");
      clearKeyBtn.type = "button";
      clearKeyBtn.className = "btn btn-ghost btn-sm";
      clearKeyBtn.textContent = "清空";
      clearKeyBtn.disabled = !item.status.configured;

      const keyMsg = document.createElement("span");
      keyMsg.className = "probe-result";

      saveKeyBtn.addEventListener("click", () => {
        const val = keyInput.value.trim();
        if (!val) {
          keyMsg.className = "probe-result probe-err";
          keyMsg.textContent = "请先输入 API Key";
          return;
        }
        void saveConfigPayload({ [keyMeta.configKey]: val }, keyMsg, saveKeyBtn).then((ok) => {
          if (ok) {
            keyInput.value = "";
          }
        });
      });

      clearKeyBtn.addEventListener("click", () => {
        void saveConfigPayload({ [keyMeta.configKey]: "" }, keyMsg, clearKeyBtn);
      });

      keyRow.appendChild(keyInput);
      keyRow.appendChild(saveKeyBtn);
      keyRow.appendChild(clearKeyBtn);

      keyBox.appendChild(keyHead);
      keyBox.appendChild(keyRow);
      keyBox.appendChild(keyMsg);
      card.appendChild(keyBox);
    } else {
      const keyless = document.createElement("div");
      keyless.className = "source-keyless-note";
      const leftNote = document.createElement("span");
      leftNote.textContent = "免 API Key 公共数据源";
      const rightNote = document.createElement("span");
      rightNote.textContent = item.status.masked;
      keyless.appendChild(leftNote);
      keyless.appendChild(rightNote);
      card.appendChild(keyless);
    }

    const foot = document.createElement("div");
    foot.className = "source-card-foot";

    const probeOutput = document.createElement("span");
    const cached = probeCache.get(item.id);
    if (cached) {
      probeOutput.className = `probe-result ${cached.ok ? "probe-ok" : "probe-err"}`;
      probeOutput.textContent = cached.text;
    } else {
      probeOutput.className = "probe-result";
      probeOutput.textContent = "30 秒单源探活冷却保护";
    }

    const probeBtn = document.createElement("button");
    probeBtn.type = "button";
    probeBtn.className = "btn btn-secondary btn-sm";
    probeBtn.textContent = "连通性测试";
    probeBtn.disabled = !item.status.enabled;
    probeBtn.addEventListener("click", () => {
      void runProbe(item.id, probeBtn, probeOutput);
    });

    foot.appendChild(probeOutput);
    foot.appendChild(probeBtn);
    card.appendChild(foot);

    grid.appendChild(card);
  }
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
  getRequiredElement<HTMLElement>("blacklist-count-badge").textContent = `${entries.length} 条记录`;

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
  output.textContent = "探测中…";

  try {
    const res = await fetchJsonWithTimeout<ProbeResponse>("/admin/api/test", {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ source })
    });
    if (res.ok && res.data.ok) {
      const warnCount = res.data.warnings?.length ?? 0;
      const warnNote = warnCount > 0 ? `（${warnCount} 条提示）` : "";
      const text = `正常 · ${res.data.results ?? 0} 条 · ${res.data.latency_ms ?? 0}ms${warnNote}`;
      probeCache.set(source, { ok: true, text });
      output.className = "probe-result probe-ok";
      output.textContent = text;
    } else {
      const text = res.data.error ?? `HTTP ${res.status}`;
      probeCache.set(source, { ok: false, text });
      output.className = "probe-result probe-err";
      output.textContent = text;
    }
  } catch (err: unknown) {
    const text = err instanceof Error ? err.message : "请求失败";
    probeCache.set(source, { ok: false, text });
    output.className = "probe-result probe-err";
    output.textContent = text;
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
  getRequiredElement<HTMLElement>("client-ip-hint").textContent = `当前 IP：${data.security.client_ip}`;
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

function populateAccountAndSystemPanel(data: StatusResponse, session: SessionResponse | null): void {
  const hint = getRequiredElement<HTMLElement>("account-hint");
  const modeBadge = getRequiredElement<HTMLElement>("account-mode-badge");
  const curWrap = getRequiredElement<HTMLElement>("current-pass-wrap");
  const userField = getRequiredElement<HTMLInputElement>("account-username");
  const passField = getRequiredElement<HTMLInputElement>("account-password");
  const curPassField = getRequiredElement<HTMLInputElement>("account-current-password");
  const saveBtn = getRequiredElement<HTMLButtonElement>("save-account-btn");

  getRequiredElement<HTMLElement>("sys-service").textContent = data.service;
  getRequiredElement<HTMLElement>("sys-version").textContent = `v${data.version}`;
  getRequiredElement<HTMLElement>("sys-storage").textContent = data.storage.toUpperCase();
  getRequiredElement<HTMLElement>("sys-auth-mode").textContent = session?.auth_mode ?? "-";
  getRequiredElement<HTMLElement>("sys-client-ip").textContent = data.security.client_ip;
  getRequiredElement<HTMLButtonElement>("sys-logout-btn").hidden = !data.admin_account.configured;

  if (data.admin_account.from_env) {
    modeBadge.className = "badge badge-warn";
    modeBadge.textContent = "Env 托管";
    hint.textContent = `当前管理员账号（${data.admin_account.username ?? ""}）由环境变量 ADMIN_USER / ADMIN_PASS 托管，请在 Cloudflare Secret 或 .env 中修改。`;
    curWrap.hidden = true;
    userField.value = data.admin_account.username ?? "";
    userField.readOnly = true;
    passField.readOnly = true;
    saveBtn.disabled = true;
    return;
  }

  modeBadge.className = data.admin_account.configured ? "badge badge-ok" : "badge badge-off";
  modeBadge.textContent = data.admin_account.configured ? "数据库托管" : "未配置";
  hint.textContent =
    "未在环境变量配置 ADMIN_USER / ADMIN_PASS 时，可在此设置或修改数据库保存的后台登录账号密码（PBKDF2-SHA256 哈希存储）。";
  userField.readOnly = false;
  passField.readOnly = false;
  saveBtn.disabled = false;
  userField.value = data.admin_account.username ?? "";
  passField.value = "";
  curPassField.value = "";
  curWrap.hidden = !data.admin_account.configured;
}

function updateAuthShell(session: SessionResponse): void {
  const authGate = getRequiredElement<HTMLElement>("auth-gate");
  const mainPanels = getRequiredElement<HTMLElement>("main-panels");
  const tabNav = getRequiredElement<HTMLElement>("tab-nav");
  const modeHint = getRequiredElement<HTMLElement>("auth-mode-hint");
  const loginForm = getRequiredElement<HTMLFormElement>("password-login-form");
  const tokenBox = getRequiredElement<HTMLElement>("token-auth-box");
  const logoutBtn = getRequiredElement<HTMLButtonElement>("logout-btn");
  const refreshBtn = getRequiredElement<HTMLButtonElement>("header-refresh-btn");
  const ipPill = getRequiredElement<HTMLElement>("auth-ip-pill");

  ipPill.textContent = `IP: ${session.client_ip}`;
  authGate.hidden = session.authenticated;
  mainPanels.hidden = !session.authenticated;
  tabNav.hidden = !session.authenticated;
  refreshBtn.hidden = !session.authenticated;
  logoutBtn.hidden = !(session.authenticated && session.account_configured);

  if (session.account_configured) {
    loginForm.hidden = false;
    tokenBox.hidden = true;
    modeHint.textContent = "后台已启用管理员账号密码登录，请输入凭据解锁控制台（连续失败将触发自动防爆破封禁）。";
  } else if (session.auth_mode === "token") {
    loginForm.hidden = true;
    tokenBox.hidden = false;
    modeHint.textContent = "请输入 Bearer Token（MCP_AUTH_TOKEN）或 OAuth 密钥进入控制台。";
  } else {
    loginForm.hidden = true;
    tokenBox.hidden = false;
    modeHint.textContent = "当前仅允许本机回环地址免密访问，进入后请在「账号与系统」或「MCP 接入」设置凭据。";
  }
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
      getRequiredElement<HTMLElement>("auth-gate").hidden = false;
      getRequiredElement<HTMLElement>("main-panels").hidden = true;
      getRequiredElement<HTMLElement>("tab-nav").hidden = true;
      return;
    }

    latestSession = sessRes.data;
    updateAuthShell(sessRes.data);
    if (!sessRes.data.authenticated) {
      serviceMeta.textContent = "未登录";
      setBanner(
        banner,
        sessRes.data.account_configured ? "请使用管理员账号密码登录" : "请输入有效的 Bearer Token",
        "warn"
      );
      return;
    }

    const res = await fetchJsonWithTimeout<StatusResponse & ErrorResponse>("/admin/api/status", {
      headers: authHeaders()
    });
    if (!res.ok) {
      serviceMeta.textContent = `错误 ${res.status}`;
      setGlobalBanner(res.data.error ?? "加载状态失败", "err");
      return;
    }

    latestStatus = res.data;
    pendingToggleChanges.clear();
    updateSaveTogglesButton();

    serviceMeta.textContent = `v${res.data.version} · ${res.data.storage.toUpperCase()}`;
    updateKpis(res.data);
    renderSourcesGrid();
    populateMcpAuthPanel(res.data);
    populateSecurityPanel(res.data);
    populateAccountAndSystemPanel(res.data, latestSession);

    if (!res.data.auth_required) {
      setGlobalBanner("当前未启用任何鉴权，建议前往「账号与系统」设置管理员密码或在「MCP 接入与鉴权」配置 Token。", "warn");
    } else {
      setGlobalBanner("", "none");
    }
    setBanner(banner, "", "neutral");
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
  msgEl.textContent = "正在保存…";
  msgEl.className = msgEl.classList.contains("probe-result") ? "probe-result" : "banner";
  try {
    const res = await fetchJsonWithTimeout<{ status?: string; error?: string }>("/admin/api/config", {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ keys: updates })
    });
    if (!res.ok) {
      const errText = res.data.error ?? `保存失败（HTTP ${res.status}）`;
      if (msgEl.classList.contains("probe-result")) {
        msgEl.className = "probe-result probe-err";
        msgEl.textContent = errText;
      } else {
        setBanner(msgEl, errText, "err");
      }
      return false;
    }
    if (msgEl.classList.contains("probe-result")) {
      msgEl.className = "probe-result probe-ok";
      msgEl.textContent = "已保存并生效";
    } else {
      setBanner(msgEl, "已保存，立即生效", "ok");
    }
    await loadStatus();
    return true;
  } catch (err: unknown) {
    const errText = err instanceof Error ? err.message : "保存请求失败";
    if (msgEl.classList.contains("probe-result")) {
      msgEl.className = "probe-result probe-err";
      msgEl.textContent = errText;
    } else {
      setBanner(msgEl, errText, "err");
    }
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

async function performLogout(): Promise<void> {
  await fetchJsonWithTimeout<{ ok?: boolean }>("/admin/api/logout", { method: "POST" });
  await loadStatus();
}

function init(): void {
  const tokenInput = getRequiredElement<HTMLInputElement>("token-input");
  const savedToken = localStorage.getItem(TOKEN_STORAGE_KEY);
  if (savedToken) {
    tokenInput.value = savedToken;
  }

  for (const id of VALID_TABS) {
    getRequiredElement<HTMLButtonElement>(`tab-btn-${id}`).addEventListener("click", () => {
      switchTab(id);
    });
  }
  window.addEventListener("hashchange", () => {
    switchTab(readInitialTabFromHash(), false);
  });
  switchTab(readInitialTabFromHash(), false);

  for (const chip of document.querySelectorAll<HTMLButtonElement>(".chip[data-filter]")) {
    chip.addEventListener("click", () => {
      const nextFilter = chip.dataset["filter"] as FilterKind | undefined;
      if (!nextFilter) {
        return;
      }
      activeFilter = nextFilter;
      for (const other of document.querySelectorAll<HTMLButtonElement>(".chip[data-filter]")) {
        other.classList.toggle("is-active", other === chip);
      }
      renderSourcesGrid();
    });
  }

  const searchInput = getRequiredElement<HTMLInputElement>("source-search-input");
  searchInput.addEventListener("input", () => {
    searchQuery = searchInput.value.trim();
    renderSourcesGrid();
  });

  getRequiredElement<HTMLButtonElement>("save-toggles-btn").addEventListener("click", () => {
    const msgEl = getRequiredElement<HTMLElement>("toggles-save-msg");
    const btn = getRequiredElement<HTMLButtonElement>("save-toggles-btn");
    if (pendingToggleChanges.size === 0) {
      return;
    }
    const updates: Record<string, boolean> = {};
    for (const [key, val] of pendingToggleChanges.entries()) {
      updates[key] = val;
    }
    void saveConfigPayload(updates, msgEl, btn);
  });

  getRequiredElement<HTMLButtonElement>("header-refresh-btn").addEventListener("click", () => {
    void loadStatus();
  });
  getRequiredElement<HTMLButtonElement>("logout-btn").addEventListener("click", () => {
    void performLogout();
  });
  getRequiredElement<HTMLButtonElement>("sys-logout-btn").addEventListener("click", () => {
    void performLogout();
  });
  getRequiredElement<HTMLButtonElement>("sys-clear-token-btn").addEventListener("click", () => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    tokenInput.value = "";
    void loadStatus();
  });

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

  getRequiredElement<HTMLButtonElement>("refresh-btn").addEventListener("click", () => {
    void loadStatus();
  });

  getRequiredElement<HTMLButtonElement>("clear-token-btn").addEventListener("click", () => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    tokenInput.value = "";
    void loadStatus();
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
