/**
 * Configuration resolution: Worker Env / Secrets > D1 provider_config > defaults.
 */
import type { Env } from "./env.js";

export const DEFAULT_USER_AGENT =
  "media-scout-mcp/0.2.0 (Cloudflare Workers MCP media search server; https://github.com/media-scout-mcp/media-scout-mcp)";

export type PluginCategoryKey = "images" | "videos" | "audio";

export const PLUGIN_TOGGLE_KEYS = [
  "enable_images_pexels",
  "enable_images_pixabay",
  "enable_images_unsplash",
  "enable_images_openverse",
  "enable_images_wikimedia",
  "enable_images_cn_web",
  "enable_images_nasa",
  "enable_images_iconify",
  "enable_images_cleveland",
  "enable_images_freepik",
  "enable_images_shutterstock",
  "enable_images_klipy",
  "enable_images_met",
  "enable_images_artic",
  "enable_images_vam",
  "enable_images_inaturalist",
  "enable_videos_pexels",
  "enable_videos_pixabay",
  "enable_videos_coverr",
  "enable_videos_wikimedia",
  "enable_videos_nasa",
  "enable_videos_archive",
  "enable_videos_mixkit",
  "enable_videos_shutterstock",
  "enable_audio_openverse",
  "enable_audio_coverr",
  "enable_audio_mixkit",
  "enable_audio_wikimedia",
  "enable_audio_freesound",
  "enable_audio_jamendo",
  "enable_audio_shutterstock",
  "enable_audio_epidemicsound"
] as const;

export type PluginToggleKey = (typeof PLUGIN_TOGGLE_KEYS)[number];

export const SECURITY_CONFIG_KEYS = [
  "security_block_crawlers",
  "security_rate_limit_enabled",
  "security_rate_limit_rpm",
  "security_bruteforce_enabled",
  "security_bruteforce_max_failures",
  "security_bruteforce_ban_sec"
] as const;

export type SecurityConfigKey = (typeof SECURITY_CONFIG_KEYS)[number];

export const CONFIGURABLE_KEYS = [
  "pexels_api_key",
  "pixabay_api_key",
  "unsplash_access_key",
  "openverse_api_key",
  "coverr_api_key",
  "freesound_api_key",
  "jamendo_client_id",
  "freepik_api_key",
  "shutterstock_api_token",
  "klipy_api_key",
  "epidemic_sound_api_key",
  "enable_openverse",
  "mcp_auth_token",
  "oauth_client_id",
  "oauth_client_secret",
  "auto_test_interval_sec",
  "disabled_sources",
  "auto_test_disabled_sources",
  ...PLUGIN_TOGGLE_KEYS,
  ...SECURITY_CONFIG_KEYS
] as const;

export type ConfigurableKey = (typeof CONFIGURABLE_KEYS)[number];

export const INTERNAL_CONFIG_KEYS = [
  "admin_user",
  "admin_pass_hash",
  "app_secret_internal",
  "auto_test_last_run_at",
  "auto_test_last_summary"
] as const;

export type InternalConfigKey = (typeof INTERNAL_CONFIG_KEYS)[number];
export type PersistedConfigKey = ConfigurableKey | InternalConfigKey;

export interface PluginToggleState {
  key: PluginToggleKey;
  category: PluginCategoryKey;
  sourceId: string;
  enabled: boolean;
  fromEnv: boolean;
}

export interface PluginToggleSpec {
  key: PluginToggleKey;
  category: PluginCategoryKey;
  sourceId: string;
  catEnvKey: keyof Env;
  legacyEnvKey?: keyof Env;
  defaultEnabled: boolean;
}

export const PLUGIN_TOGGLE_SPECS: readonly PluginToggleSpec[] = [
  { key: "enable_images_pexels", category: "images", sourceId: "pexels", catEnvKey: "ENABLE_IMAGES_PEXELS", defaultEnabled: true },
  { key: "enable_images_pixabay", category: "images", sourceId: "pixabay", catEnvKey: "ENABLE_IMAGES_PIXABAY", defaultEnabled: true },
  { key: "enable_images_unsplash", category: "images", sourceId: "unsplash", catEnvKey: "ENABLE_IMAGES_UNSPLASH", defaultEnabled: true },
  { key: "enable_images_freepik", category: "images", sourceId: "freepik", catEnvKey: "ENABLE_IMAGES_FREEPIK", defaultEnabled: true },
  { key: "enable_images_shutterstock", category: "images", sourceId: "shutterstock", catEnvKey: "ENABLE_IMAGES_SHUTTERSTOCK", defaultEnabled: true },
  { key: "enable_images_klipy", category: "images", sourceId: "klipy", catEnvKey: "ENABLE_IMAGES_KLIPY", defaultEnabled: true },
  { key: "enable_images_met", category: "images", sourceId: "met", catEnvKey: "ENABLE_IMAGES_MET", legacyEnvKey: "ENABLE_MET", defaultEnabled: false },
  { key: "enable_images_artic", category: "images", sourceId: "artic", catEnvKey: "ENABLE_IMAGES_ARTIC", legacyEnvKey: "ENABLE_ARTIC", defaultEnabled: false },
  { key: "enable_images_vam", category: "images", sourceId: "vam", catEnvKey: "ENABLE_IMAGES_VAM", legacyEnvKey: "ENABLE_VAM", defaultEnabled: false },
  { key: "enable_images_inaturalist", category: "images", sourceId: "inaturalist", catEnvKey: "ENABLE_IMAGES_INATURALIST", legacyEnvKey: "ENABLE_INATURALIST", defaultEnabled: true },
  {
    key: "enable_images_openverse",
    category: "images",
    sourceId: "openverse",
    catEnvKey: "ENABLE_IMAGES_OPENVERSE",
    legacyEnvKey: "ENABLE_OPENVERSE",
    defaultEnabled: false
  },
  {
    key: "enable_images_wikimedia",
    category: "images",
    sourceId: "wikimedia",
    catEnvKey: "ENABLE_IMAGES_WIKIMEDIA",
    legacyEnvKey: "ENABLE_WIKIMEDIA",
    defaultEnabled: true
  },
  {
    key: "enable_images_cn_web",
    category: "images",
    sourceId: "cn_web",
    catEnvKey: "ENABLE_IMAGES_CN_WEB",
    legacyEnvKey: "ENABLE_CN_SEARCH",
    defaultEnabled: true
  },
  {
    key: "enable_images_nasa",
    category: "images",
    sourceId: "nasa",
    catEnvKey: "ENABLE_IMAGES_NASA",
    legacyEnvKey: "ENABLE_NASA",
    defaultEnabled: true
  },
  {
    key: "enable_images_iconify",
    category: "images",
    sourceId: "iconify",
    catEnvKey: "ENABLE_IMAGES_ICONIFY",
    legacyEnvKey: "ENABLE_ICONIFY",
    defaultEnabled: true
  },
  {
    key: "enable_images_cleveland",
    category: "images",
    sourceId: "cleveland",
    catEnvKey: "ENABLE_IMAGES_CLEVELAND",
    legacyEnvKey: "ENABLE_CLEVELAND",
    defaultEnabled: false
  },
  { key: "enable_videos_pexels", category: "videos", sourceId: "pexels", catEnvKey: "ENABLE_VIDEOS_PEXELS", defaultEnabled: true },
  { key: "enable_videos_pixabay", category: "videos", sourceId: "pixabay", catEnvKey: "ENABLE_VIDEOS_PIXABAY", defaultEnabled: true },
  { key: "enable_videos_coverr", category: "videos", sourceId: "coverr", catEnvKey: "ENABLE_VIDEOS_COVERR", defaultEnabled: true },
  { key: "enable_videos_shutterstock", category: "videos", sourceId: "shutterstock", catEnvKey: "ENABLE_VIDEOS_SHUTTERSTOCK", defaultEnabled: true },
  {
    key: "enable_videos_wikimedia",
    category: "videos",
    sourceId: "wikimedia",
    catEnvKey: "ENABLE_VIDEOS_WIKIMEDIA",
    legacyEnvKey: "ENABLE_WIKIMEDIA",
    defaultEnabled: true
  },
  {
    key: "enable_videos_nasa",
    category: "videos",
    sourceId: "nasa",
    catEnvKey: "ENABLE_VIDEOS_NASA",
    legacyEnvKey: "ENABLE_NASA",
    defaultEnabled: true
  },
  {
    key: "enable_videos_archive",
    category: "videos",
    sourceId: "archive",
    catEnvKey: "ENABLE_VIDEOS_ARCHIVE",
    legacyEnvKey: "ENABLE_ARCHIVE",
    defaultEnabled: true
  },
  {
    key: "enable_videos_mixkit",
    category: "videos",
    sourceId: "mixkit",
    catEnvKey: "ENABLE_VIDEOS_MIXKIT",
    legacyEnvKey: "ENABLE_MIXKIT",
    defaultEnabled: true
  },
  { key: "enable_audio_openverse", category: "audio", sourceId: "openverse", catEnvKey: "ENABLE_AUDIO_OPENVERSE", defaultEnabled: true },
  { key: "enable_audio_coverr", category: "audio", sourceId: "coverr", catEnvKey: "ENABLE_AUDIO_COVERR", defaultEnabled: true },
  { key: "enable_audio_freesound", category: "audio", sourceId: "freesound", catEnvKey: "ENABLE_AUDIO_FREESOUND", defaultEnabled: true },
  { key: "enable_audio_jamendo", category: "audio", sourceId: "jamendo", catEnvKey: "ENABLE_AUDIO_JAMENDO", defaultEnabled: true },
  { key: "enable_audio_shutterstock", category: "audio", sourceId: "shutterstock", catEnvKey: "ENABLE_AUDIO_SHUTTERSTOCK", defaultEnabled: true },
  { key: "enable_audio_epidemicsound", category: "audio", sourceId: "epidemicsound", catEnvKey: "ENABLE_AUDIO_EPIDEMICSOUND", defaultEnabled: true },
  {
    key: "enable_audio_mixkit",
    category: "audio",
    sourceId: "mixkit",
    catEnvKey: "ENABLE_AUDIO_MIXKIT",
    legacyEnvKey: "ENABLE_MIXKIT",
    defaultEnabled: true
  },
  {
    key: "enable_audio_wikimedia",
    category: "audio",
    sourceId: "wikimedia",
    catEnvKey: "ENABLE_AUDIO_WIKIMEDIA",
    legacyEnvKey: "ENABLE_WIKIMEDIA",
    defaultEnabled: true
  }
];

export interface SecurityPolicySettings {
  blockCrawlers: boolean;
  rateLimitEnabled: boolean;
  rateLimitRpm: number;
  bruteforceEnabled: boolean;
  bruteforceMaxFailures: number;
  bruteforceBanSeconds: number;
}

export interface Settings {
  pexelsApiKey: string;
  pixabayApiKey: string;
  unsplashAccessKey: string;
  openverseApiKey: string;
  enableOpenverse: boolean;
  coverrApiKey: string;
  freesoundApiKey: string;
  jamendoClientId: string;
  freepikApiKey: string;
  shutterstockApiToken: string;
  klipyApiKey: string;
  epidemicSoundApiKey: string;
  enableWikimedia: boolean;
  enableCnSearch: boolean;
  enableMixkit: boolean;
  enableNasa: boolean;
  enableArchive: boolean;
  enableIconify: boolean;
  enableCleveland: boolean;
  enableMet: boolean;
  enableArtic: boolean;
  enableVam: boolean;
  enableInaturalist: boolean;
  pluginToggles: Record<PluginCategoryKey, Record<string, PluginToggleState>>;
  httpTimeoutMs: number;
  userAgent: string;
  logLevel: string;
  authToken: string;
  authTokenFromEnv: boolean;
  adminUser: string;
  adminPassEnv: string;
  adminPassHash: string;
  adminFromEnv: boolean;
  appSecret: string;
  appSecretInternal: string;
  appSecretFromEnv: boolean;
  oauthClientId: string;
  oauthClientSecret: string;
  oauthFromEnv: boolean;
  oauthRedirectAllowlist: string[];
  publicMcpUrl: string;
  adminOrigin: string;
  security: SecurityPolicySettings;
  autoTestIntervalSec: number;
  disabledSources: string[];
  autoTestDisabledSources: string[];
  autoTestLastRunAt: number;
  autoTestLastSummary: string;
}

const BOOL_CONFIG_KEYS = new Set<string>([
  "enable_openverse",
  ...PLUGIN_TOGGLE_KEYS,
  "security_block_crawlers",
  "security_rate_limit_enabled",
  "security_bruteforce_enabled"
]);

const INT_CONFIG_LIMITS: Record<string, { min: number; max: number; fallback: number }> = {
  security_rate_limit_rpm: { min: 10, max: 6000, fallback: 120 },
  security_bruteforce_max_failures: { min: 2, max: 50, fallback: 5 },
  security_bruteforce_ban_sec: { min: 60, max: 604800, fallback: 1800 },
  auto_test_interval_sec: { min: 0, max: 604800, fallback: 21600 }
};

export function isConfigurableKey(key: string): key is ConfigurableKey {
  return (CONFIGURABLE_KEYS as readonly string[]).includes(key);
}

export function isPersistedConfigKey(key: string): key is PersistedConfigKey {
  return isConfigurableKey(key) || (INTERNAL_CONFIG_KEYS as readonly string[]).includes(key);
}

export function isBooleanConfigKey(key: string): boolean {
  return BOOL_CONFIG_KEYS.has(key);
}

export function parseBool(value: string | undefined, defaultValue: boolean): boolean {
  if (value === undefined || value.trim() === "") {
    return defaultValue;
  }
  const normalized = value.trim().toLowerCase();
  return normalized === "1" || normalized === "true" || normalized === "yes" || normalized === "on";
}

function parsePositiveInt(value: string | undefined, defaultValue: number, name: string): number {
  if (value === undefined || value.trim() === "") {
    return defaultValue;
  }
  const parsed = Number.parseInt(value.trim(), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive integer`);
  }
  return parsed;
}

function clampConfigInt(value: string | undefined, limits: { min: number; max: number; fallback: number }): number {
  if (value === undefined || value.trim() === "") {
    return limits.fallback;
  }
  const parsed = Number.parseInt(value.trim(), 10);
  if (!Number.isFinite(parsed)) {
    return limits.fallback;
  }
  return Math.max(limits.min, Math.min(limits.max, parsed));
}

function pickKey(envValue: string | undefined, d1Value: string | undefined): string {
  const fromEnv = (envValue ?? "").trim();
  if (fromEnv.length > 0) {
    return fromEnv;
  }
  return (d1Value ?? "").trim();
}

function envString(env: Env, key: keyof Env): string {
  const val = env[key];
  return typeof val === "string" ? val.trim() : "";
}

function resolvePluginToggle(
  spec: PluginToggleSpec,
  env: Env,
  d1Config: Readonly<Record<string, string>>,
  openverseApiKey: string
): PluginToggleState {
  const catEnv = envString(env, spec.catEnvKey);
  if (catEnv) {
    return {
      key: spec.key,
      category: spec.category,
      sourceId: spec.sourceId,
      enabled: parseBool(catEnv, spec.defaultEnabled),
      fromEnv: true
    };
  }

  const legacyEnv = spec.legacyEnvKey ? envString(env, spec.legacyEnvKey) : "";
  if (legacyEnv) {
    return {
      key: spec.key,
      category: spec.category,
      sourceId: spec.sourceId,
      enabled: parseBool(legacyEnv, spec.defaultEnabled),
      fromEnv: true
    };
  }

  const stored = d1Config[spec.key];
  if (stored !== undefined && stored.trim() !== "") {
    return {
      key: spec.key,
      category: spec.category,
      sourceId: spec.sourceId,
      enabled: parseBool(stored, spec.defaultEnabled),
      fromEnv: false
    };
  }

  if (spec.key === "enable_images_openverse") {
    const legacyStored = d1Config["enable_openverse"];
    const enabled =
      legacyStored !== undefined && legacyStored.trim() !== ""
        ? parseBool(legacyStored, false)
        : Boolean(openverseApiKey);
    return {
      key: spec.key,
      category: spec.category,
      sourceId: spec.sourceId,
      enabled,
      fromEnv: false
    };
  }

  return {
    key: spec.key,
    category: spec.category,
    sourceId: spec.sourceId,
    enabled: spec.defaultEnabled,
    fromEnv: false
  };
}

function buildToggleMap(
  env: Env,
  d1Config: Readonly<Record<string, string>>,
  openverseApiKey: string
): Record<PluginCategoryKey, Record<string, PluginToggleState>> {
  const toggles: Record<PluginCategoryKey, Record<string, PluginToggleState>> = {
    images: {},
    videos: {},
    audio: {}
  };
  for (const spec of PLUGIN_TOGGLE_SPECS) {
    const state = resolvePluginToggle(spec, env, d1Config, openverseApiKey);
    toggles[spec.category][spec.sourceId] = state;
  }
  return toggles;
}

function parseAllowlist(raw: string | undefined): string[] {
  if (!raw) {
    return [];
  }
  return raw
    .split(/[,\n]/)
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

/**
 * Merge Cloudflare Worker Env/Secrets with D1-stored configuration.
 * Non-empty Env/Secrets always take precedence over D1 values.
 */
export function buildSettings(env: Env, d1Config: Readonly<Record<string, string>> = {}): Settings {
  const openverseApiKey = pickKey(env.OPENVERSE_API_KEY, d1Config["openverse_api_key"]);
  const pluginToggles = buildToggleMap(env, d1Config, openverseApiKey);
  const enableOpenverse = pluginToggles.images["openverse"]?.enabled ?? false;

  const envAdminUser = (env.ADMIN_USER ?? "").trim();
  const envAdminPass = (env.ADMIN_PASS ?? "").trim();
  const adminFromEnv = Boolean(envAdminUser && envAdminPass);
  const adminUser = adminFromEnv ? envAdminUser : (d1Config["admin_user"] ?? "").trim();
  const adminPassHash = adminFromEnv ? "" : (d1Config["admin_pass_hash"] ?? "").trim();

  const envAppSecret = (env.APP_SECRET ?? "").trim();
  const appSecretFromEnv = envAppSecret.length > 0;
  const appSecretInternal = (d1Config["app_secret_internal"] ?? "").trim();

  const security: SecurityPolicySettings = {
    blockCrawlers: parseBool(d1Config["security_block_crawlers"], true),
    rateLimitEnabled: parseBool(d1Config["security_rate_limit_enabled"], true),
    rateLimitRpm: clampConfigInt(
      d1Config["security_rate_limit_rpm"],
      INT_CONFIG_LIMITS["security_rate_limit_rpm"] ?? { min: 10, max: 6000, fallback: 120 }
    ),
    bruteforceEnabled: parseBool(d1Config["security_bruteforce_enabled"], true),
    bruteforceMaxFailures: clampConfigInt(
      d1Config["security_bruteforce_max_failures"],
      INT_CONFIG_LIMITS["security_bruteforce_max_failures"] ?? { min: 2, max: 50, fallback: 5 }
    ),
    bruteforceBanSeconds: clampConfigInt(
      d1Config["security_bruteforce_ban_sec"],
      INT_CONFIG_LIMITS["security_bruteforce_ban_sec"] ?? { min: 60, max: 604800, fallback: 1800 }
    )
  };

  return {
    pexelsApiKey: pickKey(env.PEXELS_API_KEY, d1Config["pexels_api_key"]),
    pixabayApiKey: pickKey(env.PIXABAY_API_KEY, d1Config["pixabay_api_key"]),
    unsplashAccessKey: pickKey(env.UNSPLASH_ACCESS_KEY, d1Config["unsplash_access_key"]),
    openverseApiKey,
    enableOpenverse,
    coverrApiKey: pickKey(env.COVERR_API_KEY, d1Config["coverr_api_key"]),
    freesoundApiKey: pickKey(env.FREESOUND_API_KEY, d1Config["freesound_api_key"]),
    jamendoClientId: pickKey(env.JAMENDO_CLIENT_ID, d1Config["jamendo_client_id"]),
    freepikApiKey: pickKey(env.FREEPIK_API_KEY, d1Config["freepik_api_key"]),
    shutterstockApiToken: pickKey(env.SHUTTERSTOCK_API_TOKEN, d1Config["shutterstock_api_token"]),
    klipyApiKey: pickKey(env.KLIPY_API_KEY, d1Config["klipy_api_key"]),
    epidemicSoundApiKey: pickKey(env.EPIDEMIC_SOUND_API_KEY, d1Config["epidemic_sound_api_key"]),
    enableWikimedia: parseBool(env.ENABLE_WIKIMEDIA, true),
    enableCnSearch: parseBool(env.ENABLE_CN_SEARCH, true),
    enableMixkit: parseBool(env.ENABLE_MIXKIT, true),
    enableNasa: parseBool(env.ENABLE_NASA, true),
    enableArchive: parseBool(env.ENABLE_ARCHIVE, true),
    enableIconify: parseBool(env.ENABLE_ICONIFY, true),
    enableCleveland: parseBool(env.ENABLE_CLEVELAND, true),
    enableMet: parseBool(env.ENABLE_MET, true),
    enableArtic: parseBool(env.ENABLE_ARTIC, true),
    enableVam: parseBool(env.ENABLE_VAM, true),
    enableInaturalist: parseBool(env.ENABLE_INATURALIST, true),
    pluginToggles,
    httpTimeoutMs: parsePositiveInt(env.HTTP_TIMEOUT_MS, 15000, "HTTP_TIMEOUT_MS"),
    userAgent: (env.USER_AGENT ?? "").trim() || DEFAULT_USER_AGENT,
    logLevel: (env.LOG_LEVEL ?? "INFO").trim().toUpperCase() || "INFO",
    authToken: pickKey(env.MCP_AUTH_TOKEN, d1Config["mcp_auth_token"]),
    authTokenFromEnv: Boolean((env.MCP_AUTH_TOKEN ?? "").trim()),
    adminUser,
    adminPassEnv: envAdminPass,
    adminPassHash,
    adminFromEnv,
    appSecret: envAppSecret || appSecretInternal,
    appSecretInternal,
    appSecretFromEnv,
    oauthClientId: pickKey(env.OAUTH_CLIENT_ID, d1Config["oauth_client_id"]),
    oauthClientSecret: pickKey(env.OAUTH_CLIENT_SECRET, d1Config["oauth_client_secret"]),
    oauthFromEnv: Boolean((env.OAUTH_CLIENT_ID ?? "").trim() || (env.OAUTH_CLIENT_SECRET ?? "").trim()),
    oauthRedirectAllowlist: parseAllowlist(env.OAUTH_REDIRECT_ALLOWLIST),
    publicMcpUrl: (env.PUBLIC_MCP_URL ?? "").trim(),
    adminOrigin: (env.ADMIN_ORIGIN ?? "").trim(),
    security,
    autoTestIntervalSec: clampConfigInt(
      d1Config["auto_test_interval_sec"],
      INT_CONFIG_LIMITS["auto_test_interval_sec"] ?? { min: 0, max: 604800, fallback: 21600 }
    ),
    disabledSources: parseAllowlist(d1Config["disabled_sources"] ?? d1Config["auto_test_disabled_sources"]),
    autoTestDisabledSources: parseAllowlist(d1Config["disabled_sources"] ?? d1Config["auto_test_disabled_sources"]),
    autoTestLastRunAt: Number.parseInt(d1Config["auto_test_last_run_at"] ?? "0", 10) || 0,
    autoTestLastSummary: (d1Config["auto_test_last_summary"] ?? "").trim()
  };
}

export function isPluginCategoryEnabled(
  settings: Settings,
  category: PluginCategoryKey,
  sourceId: string
): boolean {
  return settings.pluginToggles[category][sourceId]?.enabled ?? true;
}

/** Normalize validated updates from /admin/api/config into string values for D1 storage. */
export function normalizeConfigUpdates(
  rawUpdates: Readonly<Record<string, unknown>>
): Partial<Record<ConfigurableKey, string>> {
  const clean: Partial<Record<ConfigurableKey, string>> = {};
  for (const [key, value] of Object.entries(rawUpdates)) {
    if (!isConfigurableKey(key)) {
      continue;
    }
    if (isBooleanConfigKey(key)) {
      const boolVal =
        typeof value === "boolean"
          ? value
          : typeof value === "string"
            ? parseBool(value, false)
            : Boolean(value);
      clean[key] = boolVal ? "true" : "false";
      continue;
    }

    const intLimits = INT_CONFIG_LIMITS[key];
    if (intLimits) {
      const rawNum =
        typeof value === "number"
          ? String(Math.trunc(value))
          : typeof value === "string"
            ? value
            : String(intLimits.fallback);
      clean[key] = String(clampConfigInt(rawNum, intLimits));
      continue;
    }

    if (typeof value === "string") {
      clean[key] = value.trim();
    } else if (typeof value === "number" || typeof value === "boolean") {
      clean[key] = String(value);
    } else {
      clean[key] = "";
    }
  }
  return clean;
}
