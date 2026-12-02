/**
 * Parallel batch source connectivity testing & scheduled auto-sync.
 * Tests all cards with auto-test enabled, skips cards where the user turned off
 * the card's test switch, and auto-enables passing sources / auto-disables failing ones.
 */
import type { ConfigurableKey, Settings } from "./config.js";
import { buildSettings, PLUGIN_TOGGLE_SPECS } from "./config.js";
import { loadConfigFromD1, saveConfigToD1, saveInternalConfigToD1 } from "./db.js";
import type { Env } from "./env.js";
import type { FetchLike } from "./http.js";
import { HttpClient } from "./http.js";
import { categoryPluginToggles, PluginRegistry, sourceStatus } from "./plugins/index.js";

export interface BatchSourceTestItemResult {
  source: string;
  ok: boolean;
  status: "passed" | "failed" | "skipped";
  latency_ms: number;
  results: number;
  error?: string | undefined;
}

export interface BatchSourceTestSummary {
  ok: true;
  mode: "manual" | "auto";
  ran_at: number;
  duration_ms: number;
  passed: number;
  failed: number;
  skipped: number;
  results: BatchSourceTestItemResult[];
  sources: ReturnType<typeof sourceStatus>;
  plugin_toggles: ReturnType<typeof categoryPluginToggles>;
}

const TEST_CONCURRENCY = 5;

async function testSingleSourceForBatch(
  sourceName: string,
  registry: PluginRegistry,
  settings: Settings,
  configured: boolean
): Promise<BatchSourceTestItemResult> {
  if (!configured) {
    return {
      source: sourceName,
      ok: false,
      status: "failed",
      latency_ms: 0,
      results: 0,
      error: "Missing API key"
    };
  }

  const probe = registry.getProbePluginForTest(sourceName);
  if (!probe) {
    return {
      source: sourceName,
      ok: false,
      status: "failed",
      latency_ms: 0,
      results: 0,
      error: "Source plugin unavailable"
    };
  }

  if (!probe.plugin.isEnabled(settings)) {
    return {
      source: sourceName,
      ok: false,
      status: "failed",
      latency_ms: 0,
      results: 0,
      error: probe.plugin.disabledReason || "Missing API key"
    };
  }

  const startedAt = Date.now();
  try {
    let resultsCount = 0;
    if (probe.plugin.category === "images") {
      const imgType = probe.plugin.imageMode === "icon_only" ? "icon" : "any";
      const res = await probe.plugin.searchImages(probe.runtime, "test", "any", imgType, 1);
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
    if (resultsCount === 0 && warnings.length > 0) {
      return {
        source: sourceName,
        ok: false,
        status: "failed",
        latency_ms: Date.now() - startedAt,
        results: 0,
        error: warnings[0]?.slice(0, 180) ?? "Probe returned warnings"
      };
    }

    return {
      source: sourceName,
      ok: true,
      status: "passed",
      latency_ms: Date.now() - startedAt,
      results: resultsCount
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    return {
      source: sourceName,
      ok: false,
      status: "failed",
      latency_ms: Date.now() - startedAt,
      results: 0,
      error: msg.slice(0, 180)
    };
  }
}

export async function runBatchSourceTest(
  env: Env,
  settings: Settings,
  options: { fetchImpl?: FetchLike | undefined; mode: "manual" | "auto" }
): Promise<BatchSourceTestSummary> {
  const startedAt = Date.now();
  const statusMap = sourceStatus(settings);
  const allNames = Object.keys(statusMap);

  const http = new HttpClient({
    timeoutMs: Math.min(settings.httpTimeoutMs, 10000),
    userAgent: settings.userAgent,
    fetchImpl: options.fetchImpl
  });
  const registry = new PluginRegistry(settings, http);

  const resultsByIndex: Array<BatchSourceTestItemResult | undefined> = new Array<BatchSourceTestItemResult | undefined>(allNames.length);
  const toTestIndices: number[] = [];

  for (let i = 0; i < allNames.length; i++) {
    const name = allNames[i];
    if (!name) {
      continue;
    }
    const entry = statusMap[name];
    if (!entry || !entry.auto_test_enabled) {
      resultsByIndex[i] = {
        source: name,
        ok: Boolean(entry?.enabled),
        status: "skipped",
        latency_ms: 0,
        results: 0
      };
      continue;
    }
    toTestIndices.push(i);
  }

  let cursor = 0;
  const workerCount = Math.min(TEST_CONCURRENCY, Math.max(1, toTestIndices.length));
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (cursor < toTestIndices.length) {
        const idx = toTestIndices[cursor];
        cursor += 1;
        if (idx === undefined) {
          break;
        }
        const name = allNames[idx];
        if (!name) {
          continue;
        }
        const entry = statusMap[name];
        const configured = entry ? Boolean(entry.key_last4 || !hasRequiredKey(name, settings, entry.reason)) : true;
        resultsByIndex[idx] = await testSingleSourceForBatch(name, registry, settings, configured);
      }
    })
  );

  const toggleUpdates: Partial<Record<ConfigurableKey, string>> = {};
  let passed = 0;
  let failed = 0;
  let skipped = 0;

  for (const item of resultsByIndex) {
    if (!item) {
      continue;
    }
    if (item.status === "skipped") {
      skipped += 1;
      continue;
    }
    if (item.status === "passed") {
      passed += 1;
    } else {
      failed += 1;
    }
    for (const spec of PLUGIN_TOGGLE_SPECS) {
      if (spec.sourceId !== item.source) {
        continue;
      }
      const currentToggle = settings.pluginToggles[spec.category][spec.sourceId];
      if (currentToggle?.fromEnv) {
        continue;
      }
      toggleUpdates[spec.key] = item.status === "passed" ? "true" : "false";
    }
  }

  if (Object.keys(toggleUpdates).length > 0) {
    await saveConfigToD1(env.DB, toggleUpdates);
  }

  const ranAt = Math.floor(Date.now() / 1000);
  const durationMs = Date.now() - startedAt;
  const compactSummary = JSON.stringify({
    mode: options.mode,
    ran_at: ranAt,
    duration_ms: durationMs,
    passed,
    failed,
    skipped
  });

  await saveInternalConfigToD1(env.DB, {
    auto_test_last_run_at: String(ranAt),
    auto_test_last_summary: compactSummary
  });

  const updatedSettings = buildSettings(env, await loadConfigFromD1(env.DB));
  return {
    ok: true,
    mode: options.mode,
    ran_at: ranAt,
    duration_ms: durationMs,
    passed,
    failed,
    skipped,
    results: resultsByIndex.filter((r): r is BatchSourceTestItemResult => Boolean(r)),
    sources: sourceStatus(updatedSettings),
    plugin_toggles: categoryPluginToggles(updatedSettings)
  };
}

function hasRequiredKey(
  sourceId: string,
  settings: Settings,
  reason: string
): boolean {
  // For sources that require a key, check if keyValue is empty via reason/key presence
  const map: Record<string, string> = {
    pexels: settings.pexelsApiKey,
    pixabay: settings.pixabayApiKey,
    unsplash: settings.unsplashAccessKey,
    coverr: settings.coverrApiKey,
    freesound: settings.freesoundApiKey,
    jamendo: settings.jamendoClientId,
    freepik: settings.freepikApiKey,
    shutterstock: settings.shutterstockApiToken,
    klipy: settings.klipyApiKey,
    epidemicsound: settings.epidemicSoundApiKey
  };
  if (sourceId in map) {
    return (map[sourceId] ?? "").length === 0;
  }
  return reason.toLowerCase().includes("missing") && false;
}

export async function maybeRunScheduledAutoTest(
  env: Env,
  options: { fetchImpl?: FetchLike | undefined } = {}
): Promise<BatchSourceTestSummary | undefined> {
  const d1Config = await loadConfigFromD1(env.DB);
  const settings = buildSettings(env, d1Config);
  if (settings.autoTestIntervalSec <= 0) {
    return undefined;
  }
  const nowSec = Math.floor(Date.now() / 1000);
  if (nowSec - settings.autoTestLastRunAt < settings.autoTestIntervalSec) {
    return undefined;
  }
  return runBatchSourceTest(env, settings, { ...options, mode: "auto" });
}
