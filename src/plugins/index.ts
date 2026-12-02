/**
 * Plugin Registry — collects category plugins from `images/`, `videos/`, and `audio/`,
 * resolves aliases, applies per-category plugin toggles and tier filtering, and exposes admin metadata.
 */
import type { PluginToggleKey, Settings } from "../config.js";
import { isPluginCategoryEnabled, PLUGIN_TOGGLE_SPECS } from "../config.js";
import type { HttpClient } from "../http.js";
import type { ImageType } from "../models.js";
import { AUDIO_PLUGINS } from "./audio/index.js";
import { IMAGE_PLUGINS } from "./images/index.js";
import { createPluginRuntime } from "./shared/runtime.js";
import type {
  AnyMediaPlugin,
  AudioPlugin,
  ImagePlugin,
  PluginCategory,
  PluginRuntime,
  VideoPlugin
} from "./types.js";
import { VIDEO_PLUGINS } from "./videos/index.js";

export type Capability = PluginCategory;

export interface SourceStatusEntry {
  enabled: boolean;
  master_enabled: boolean;
  auto_test_enabled: boolean;
  configured: boolean;
  paid: boolean;
  key_last4?: string | undefined;
  reason: string;
  masked: string;
  capabilities: PluginCategory[];
}

export interface PluginToggleEntry {
  key: PluginToggleKey;
  id: string;
  category: PluginCategory;
  toggle_enabled: boolean;
  active: boolean;
  from_env: boolean;
  requires_key: boolean;
  configured: boolean;
  disabled_reason: string;
}

export interface ResolvedPlugin<TPlugin extends AnyMediaPlugin = AnyMediaPlugin> {
  plugin: TPlugin;
  runtime: PluginRuntime;
}

const ALL_PLUGINS: readonly AnyMediaPlugin[] = [
  ...IMAGE_PLUGINS,
  ...VIDEO_PLUGINS,
  ...AUDIO_PLUGINS
];

function buildAliasMap(plugins: readonly AnyMediaPlugin[]): Map<string, string> {
  const aliases = new Map<string, string>();
  for (const plugin of plugins) {
    aliases.set(plugin.id.toLowerCase(), plugin.id);
    for (const alias of plugin.aliases ?? []) {
      aliases.set(alias.toLowerCase(), plugin.id);
    }
  }
  return aliases;
}

const SOURCE_ALIASES = buildAliasMap(ALL_PLUGINS);

function isOpenverseImageActive(settings: Settings): boolean {
  const toggle = settings.pluginToggles.images["openverse"];
  if (toggle && !toggle.enabled) {
    return false;
  }
  return Boolean(settings.openverseApiKey) || settings.enableOpenverse;
}

function isPluginActive(plugin: AnyMediaPlugin, settings: Settings): boolean {
  if (settings.disabledSources.includes(plugin.id)) {
    return false;
  }
  if (!isPluginCategoryEnabled(settings, plugin.category, plugin.id)) {
    return false;
  }
  if (!plugin.isEnabled(settings)) {
    return false;
  }
  if (plugin.category === "images" && plugin.openverseImageGate && !isOpenverseImageActive(settings)) {
    return false;
  }
  return true;
}

/** Aggregated per-source enablement and masked key state for the admin UI. */
export function sourceStatus(settings: Settings): Record<string, SourceStatusEntry> {
  const out: Record<string, SourceStatusEntry> = {};

  for (const plugin of ALL_PLUGINS) {
    const existing = out[plugin.id];
    const active = isPluginActive(plugin, settings);
    const keyVal = plugin.keyValue ? plugin.keyValue(settings) : "";
    const requiresKey = Boolean(plugin.requiresKey);
    const configured = requiresKey ? Boolean(keyVal) : active;
    const keyLast4 = keyVal ? keyVal.slice(-4) : undefined;
    const paid = Boolean(plugin.paid);
    const masked = keyLast4
      ? `Configured (****${keyLast4})`
      : requiresKey
        ? plugin.disabledReason
        : "No key required";

    const masterEnabled = !settings.disabledSources.includes(plugin.id);
    if (!existing) {
      out[plugin.id] = {
        enabled: active,
        master_enabled: masterEnabled,
        auto_test_enabled: masterEnabled,
        configured,
        paid,
        key_last4: keyLast4,
        reason: plugin.disabledReason,
        masked,
        capabilities: [plugin.category]
      };
    } else {
      if (!existing.capabilities.includes(plugin.category)) {
        existing.capabilities.push(plugin.category);
      }
      existing.enabled = existing.enabled || active;
      existing.configured = existing.configured || configured;
      existing.paid = existing.paid || paid;
      if (!existing.key_last4 && keyLast4) {
        existing.key_last4 = keyLast4;
      }
    }
  }

  return out;
}

/** Grouped per-category plugin toggle state for the Admin UI. */
export function categoryPluginToggles(
  settings: Settings
): Record<PluginCategory, PluginToggleEntry[]> {
  const grouped: Record<PluginCategory, PluginToggleEntry[]> = {
    images: [],
    videos: [],
    audio: []
  };

  for (const spec of PLUGIN_TOGGLE_SPECS) {
    const plugin = ALL_PLUGINS.find(
      (item) => item.category === spec.category && item.id === spec.sourceId
    );
    if (!plugin) {
      continue;
    }
    const toggle = settings.pluginToggles[spec.category][spec.sourceId];
    const keyVal = plugin.keyValue ? plugin.keyValue(settings) : "";
    const requiresKey = Boolean(plugin.requiresKey);
    const configured = requiresKey ? Boolean(keyVal) : true;
    const toggleEnabled = toggle?.enabled ?? spec.defaultEnabled;
    const active = isPluginActive(plugin, settings);

    grouped[spec.category].push({
      key: spec.key,
      id: spec.sourceId,
      category: spec.category,
      toggle_enabled: toggleEnabled,
      active,
      from_env: toggle?.fromEnv ?? false,
      requires_key: requiresKey,
      configured,
      disabled_reason: active
        ? ""
        : settings.disabledSources.includes(spec.sourceId)
          ? "Card master switch is off"
          : !toggleEnabled
            ? `Disabled in ${spec.category}`
            : plugin.disabledReason
    });
  }

  return grouped;
}

export class PluginRegistry {
  readonly settings: Settings;
  private readonly http: HttpClient;
  private readonly byCategory: {
    images: readonly ImagePlugin[];
    videos: readonly VideoPlugin[];
    audio: readonly AudioPlugin[];
  };

  constructor(settings: Settings, http: HttpClient) {
    this.settings = settings;
    this.http = http;
    this.byCategory = {
      images: IMAGE_PLUGINS,
      videos: VIDEO_PLUGINS,
      audio: AUDIO_PLUGINS
    };
  }

  get availableNames(): string[] {
    return Array.from(new Set(ALL_PLUGINS.map((p) => p.id))).sort();
  }

  enabledNames(capability: Capability = "images"): string[] {
    const plugins = this.byCategory[capability];
    const names: string[] = [];
    for (const plugin of plugins) {
      if (isPluginActive(plugin, this.settings)) {
        names.push(plugin.id);
      }
    }
    return names.sort();
  }

  resolveImages(
    sources: string,
    imageType: ImageType = "any"
  ): { plugins: ResolvedPlugin<ImagePlugin>[]; notes: string[]; errors: string[] } {
    return this.resolveCategory("images", sources, imageType);
  }

  resolveVideos(
    sources: string
  ): { plugins: ResolvedPlugin<VideoPlugin>[]; notes: string[]; errors: string[] } {
    return this.resolveCategory("videos", sources, "any");
  }

  resolveAudio(
    sources: string
  ): { plugins: ResolvedPlugin<AudioPlugin>[]; notes: string[]; errors: string[] } {
    return this.resolveCategory("audio", sources, "any");
  }

  private resolveCategory<C extends Capability>(
    capability: C,
    sources: string,
    imageType: ImageType
  ): {
    plugins: ResolvedPlugin<Extract<AnyMediaPlugin, { category: C }>>[];
    notes: string[];
    errors: string[];
  } {
    type CatPlugin = Extract<AnyMediaPlugin, { category: C }>;
    const catalog = this.byCategory[capability] as readonly CatPlugin[];
    const byId = new Map<string, CatPlugin>(catalog.map((p) => [p.id, p]));

    const notes: string[] = [];
    const errors: string[] = [];
    const requested = (sources || "auto").trim().toLowerCase();

    let selectedIds: string[];
    if (requested === "" || requested === "auto" || requested === "all") {
      selectedIds = this.enabledNames(capability);
      if (capability === "images" && imageType === "icon") {
        selectedIds = selectedIds.filter((id) => byId.get(id)?.imageMode === "icon_only");
        if (selectedIds.length === 0) {
          notes.push("icon category: no icon source enabled (ENABLE_ICONIFY=0?)");
        }
      } else if (capability === "images" && imageType === "gif") {
        selectedIds = selectedIds.filter((id) => byId.get(id)?.imageMode === "gif_only");
        if (selectedIds.length === 0) {
          notes.push("gif category: no GIF source enabled (configure KLIPY_API_KEY and enable klipy)");
        }
      } else if (capability === "images") {
        const excluded = selectedIds.filter((id) => byId.get(id)?.imageMode === "icon_only");
        selectedIds = selectedIds.filter((id) => byId.get(id)?.imageMode !== "icon_only");
        if (excluded.length > 0) {
          notes.push(
            `${excluded.join(", ")} excluded for image_type=${imageType} (icon-only source — request image_type='icon' to use it)`
          );
        }
        if (imageType === "photo" || imageType === "illustration") {
          selectedIds = selectedIds.filter((id) => byId.get(id)?.imageMode !== "gif_only");
        }
      }

      if (capability === "images" && imageType === "illustration") {
        const skipped = selectedIds.filter((id) => byId.get(id)?.imageMode === "photography_only");
        selectedIds = selectedIds.filter((id) => byId.get(id)?.imageMode !== "photography_only");
        if (skipped.length > 0) {
          notes.push(`${skipped.join(", ")} skipped for image_type=illustration (photography-only sources)`);
        }
      }
    } else {
      selectedIds = [];
      for (const raw of requested.split(",")) {
        const trimmed = raw.trim().toLowerCase();
        if (!trimmed) {
          continue;
        }
        const canonical = SOURCE_ALIASES.get(trimmed);
        if (!canonical) {
          errors.push(`unknown source '${raw.trim()}' — available: ${this.availableNames.join(", ")}`);
          continue;
        }
        if (!selectedIds.includes(canonical)) {
          selectedIds.push(canonical);
        }
      }

      const validIds: string[] = [];
      for (const id of selectedIds) {
        const plugin = byId.get(id);
        if (!plugin) {
          const anyMatch = ALL_PLUGINS.find((p) => p.id === id);
          if (anyMatch && !anyMatch.isEnabled(this.settings)) {
            errors.push(`source '${id}' is not enabled (${anyMatch.disabledReason})`);
          } else {
            const noun = capability === "images" ? "image" : capability === "videos" ? "video" : "audio";
            errors.push(`source '${id}' does not provide ${noun} search`);
          }
          continue;
        }
        if (this.settings.disabledSources.includes(plugin.id)) {
          errors.push(`source '${id}' is disabled by its card master switch`);
          continue;
        }
        if (!isPluginCategoryEnabled(this.settings, capability, plugin.id)) {
          errors.push(`source '${id}' (${capability}) is disabled in settings`);
          continue;
        }
        if (!plugin.isEnabled(this.settings)) {
          errors.push(`source '${id}' is not enabled (${plugin.disabledReason})`);
          continue;
        }
        if (capability === "images" && plugin.openverseImageGate && !isOpenverseImageActive(this.settings)) {
          errors.push(
            "source 'openverse' image tier needs OPENVERSE_API_KEY or ENABLE_OPENVERSE=1 (anonymous: 5 req/hour) — audio search works keyless"
          );
          continue;
        }
        validIds.push(id);
      }
      selectedIds = validIds;
    }

    const resolved: ResolvedPlugin<CatPlugin>[] = [];
    for (const id of selectedIds) {
      const plugin = byId.get(id);
      if (plugin) {
        resolved.push({
          plugin,
          runtime: createPluginRuntime(plugin.id, this.http, this.settings)
        });
      }
    }

    return { plugins: resolved, notes, errors };
  }

  getProbePlugin(sourceId: string): ResolvedPlugin | undefined {
    for (const category of ["images", "videos", "audio"] as const) {
      const catalog = this.byCategory[category] as readonly AnyMediaPlugin[];
      const plugin = catalog.find((p) => p.id === sourceId && isPluginActive(p, this.settings));
      if (plugin) {
        return {
          plugin,
          runtime: createPluginRuntime(plugin.id, this.http, this.settings)
        };
      }
    }
    return undefined;
  }

  getProbePluginForTest(sourceId: string): ResolvedPlugin | undefined {
    const ordered = ["images", "videos", "audio"] as const;
    let fallback: AnyMediaPlugin | undefined;
    for (const category of ordered) {
      const catalog = this.byCategory[category] as readonly AnyMediaPlugin[];
      const plugin = catalog.find((p) => p.id === sourceId);
      if (!plugin) {
        continue;
      }
      if (!fallback) {
        fallback = plugin;
      }
      if (plugin.isEnabled(this.settings)) {
        return {
          plugin,
          runtime: createPluginRuntime(plugin.id, this.http, this.settings)
        };
      }
    }
    if (fallback) {
      return {
        plugin: fallback,
        runtime: createPluginRuntime(fallback.id, this.http, this.settings)
      };
    }
    return undefined;
  }
}
