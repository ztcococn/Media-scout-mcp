/**
 * Aggregation layer — concurrent fan-out to category plugins, per-plugin timeout budget,
 * graceful degradation, round-robin merging, and response envelope construction.
 */
import type { AudioType, ImageType, MediaResult, Orientation, VideoQuality } from "./models.js";
import { serializeAudioResult, serializeImageResult, serializeVideoResult } from "./models.js";
import type { PluginRegistry } from "./plugins/index.js";
import type { PluginRuntime } from "./plugins/types.js";
import { interleaveResults } from "./utils.js";

const MAX_PER_SOURCE_FETCH = 80;
const PLUGIN_BUDGET_MS = 8000;
const CJK_RE = /[\u4e00-\u9fff]/;

export interface SearchEnvelope {
  query: string;
  returned: number;
  results: Record<string, unknown>[];
  sources_used: string[];
  errors: string[];
  notes: string[];
  [extra: string]: unknown;
}

function excMessage(reason: unknown): string {
  if (reason instanceof Error) {
    return `${reason.name}: ${reason.message}`.slice(0, 280);
  }
  return String(reason).slice(0, 280);
}

function withBudget<T>(promise: Promise<T>, budgetMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} exceeded ${budgetMs}ms aggregation budget`));
    }, budgetMs);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    );
  });
}

export function emptyEnvelope(
  query: string,
  error: string,
  extra?: Record<string, unknown>
): SearchEnvelope {
  return {
    query,
    returned: 0,
    results: [],
    sources_used: [],
    errors: [error],
    notes: [],
    ...extra
  };
}

async function gatherPlugins<T extends MediaResult>(
  tasks: ReadonlyArray<{ id: string; runtime: PluginRuntime; promise: Promise<T[]> }>,
  errors: string[]
): Promise<T[][]> {
  const settled = await Promise.allSettled(
    tasks.map((t) => withBudget(t.promise, PLUGIN_BUDGET_MS, t.id))
  );
  const ok: T[][] = [];

  for (let i = 0; i < tasks.length; i++) {
    const task = tasks[i];
    const outcome = settled[i];
    if (!task || !outcome) {
      continue;
    }
    errors.push(...task.runtime.drainWarnings());
    if (outcome.status === "rejected") {
      errors.push(`${task.id}: ${excMessage(outcome.reason)}`);
    } else if (outcome.value.length > 0) {
      ok.push(outcome.value);
    }
  }
  return ok;
}

export async function aggregateImages(
  registry: PluginRegistry,
  options: {
    query: string;
    orientation: Orientation;
    imageType: ImageType;
    sources: string;
    limit: number;
  }
): Promise<SearchEnvelope> {
  const errors: string[] = [];
  const { plugins: resolvedPlugins, notes, errors: resolveErrors } = registry.resolveImages(
    options.sources,
    options.imageType
  );
  errors.push(...resolveErrors);

  const requested = (options.sources || "auto").trim().toLowerCase();
  const isAutoSources = requested === "" || requested === "auto" || requested === "all";
  let plugins = resolvedPlugins;
  const hasCjk = CJK_RE.test(options.query);
  if (isAutoSources && !hasCjk && plugins.length > 1) {
    const withoutCn = plugins.filter((p) => p.plugin.id !== "cn_web");
    if (withoutCn.length > 0 && withoutCn.length < plugins.length) {
      plugins = withoutCn;
      notes.push("cn_web skipped for non-Chinese auto query (pass sources='cn_web' to include it explicitly)");
    }
  } else if (isAutoSources && hasCjk && plugins.length > 1) {
    const englishOnlyArchives = new Set(["artic", "met", "cleveland", "vam", "nasa", "inaturalist"]);
    const filtered = plugins.filter((p) => !englishOnlyArchives.has(p.plugin.id));
    if (filtered.length > 0 && filtered.length < plugins.length) {
      plugins = filtered;
      notes.push("English-only museum/archive sources skipped for Chinese auto query (pass explicit sources to include)");
    }
  }

  if (plugins.length === 0) {
    if (errors.length === 0) {
      errors.push(
        "no image source is enabled — set PEXELS_API_KEY / PIXABAY_API_KEY, or keep Wikimedia Commons / cn_search enabled"
      );
    }
    const firstError = errors[0] ?? "no image source is enabled";
    return emptyEnvelope(options.query, firstError, { errors });
  }

  const perSource = Math.max(
    1,
    Math.min(MAX_PER_SOURCE_FETCH, Math.ceil(options.limit / plugins.length) + 3)
  );
  const lists = await gatherPlugins(
    plugins.map(({ plugin, runtime }) => ({
      id: plugin.id,
      runtime,
      promise: plugin.searchImages(
        runtime,
        options.query,
        options.orientation,
        options.imageType,
        perSource
      )
    })),
    errors
  );

  const merged = interleaveResults(lists, options.limit);
  const sourcesUsed = Array.from(new Set(merged.map((r) => r.source))).sort();
  if (sourcesUsed.includes("cn_web")) {
    notes.push(
      "cn_web images are scraped from public web-search engines (license=web_search_non_commercial) — verify copyright before any use; page_url points to the origin page."
    );
  }

  return {
    query: options.query,
    returned: merged.length,
    results: merged.map(serializeImageResult),
    sources_used: sourcesUsed,
    errors,
    notes,
    orientation: options.orientation,
    image_type: options.imageType
  };
}

export async function aggregateVideos(
  registry: PluginRegistry,
  options: {
    query: string;
    orientation: Orientation;
    minDuration?: number | undefined;
    maxDuration?: number | undefined;
    quality: VideoQuality;
    limit: number;
    sources?: string | undefined;
  }
): Promise<SearchEnvelope> {
  const errors: string[] = [];
  const { plugins, notes, errors: resolveErrors } = registry.resolveVideos(
    options.sources ?? "auto"
  );
  errors.push(...resolveErrors);

  if (
    options.minDuration !== undefined &&
    options.maxDuration !== undefined &&
    options.minDuration > options.maxDuration
  ) {
    errors.push("min_duration is greater than max_duration — no results possible");
    return emptyEnvelope(options.query, errors[0] ?? "invalid duration range", { errors });
  }

  if (plugins.length === 0) {
    if (errors.length === 0) {
      errors.push(
        "no video source is enabled — video search needs PEXELS_API_KEY, PIXABAY_API_KEY, COVERR_API_KEY, or keep the keyless sources enabled"
      );
    }
    return emptyEnvelope(options.query, errors[0] ?? "no video source is enabled", { errors });
  }

  const perSource = Math.max(1, Math.min(MAX_PER_SOURCE_FETCH, options.limit * 2 + 4));
  const lists = await gatherPlugins(
    plugins.map(({ plugin, runtime }) => ({
      id: plugin.id,
      runtime,
      promise: plugin.searchVideos(
        runtime,
        options.query,
        options.orientation,
        options.minDuration,
        options.maxDuration,
        options.quality,
        perSource
      )
    })),
    errors
  );

  const merged = interleaveResults(lists, options.limit);
  const sourcesUsed = Array.from(new Set(merged.map((r) => r.source))).sort();
  if (sourcesUsed.includes("coverr")) {
    notes.push(
      "coverr assets: commercial use allowed, but the free demo API tier requires attribution to Coverr and the creator (coverr.co/license)."
    );
  }
  for (const key of ["mixkit", "nasa"]) {
    if (sourcesUsed.includes(key)) {
      notes.push(
        `${key} results have no reliable duration/dimensions in the source catalog — verify the file after download; duration filters were not applied to this source.`
      );
    }
  }

  return {
    query: options.query,
    returned: merged.length,
    results: merged.map(serializeVideoResult),
    sources_used: sourcesUsed,
    errors,
    notes,
    orientation: options.orientation,
    quality: options.quality
  };
}

export async function aggregateAudio(
  registry: PluginRegistry,
  options: {
    query: string;
    audioType: AudioType;
    minDuration?: number | undefined;
    maxDuration?: number | undefined;
    limit: number;
    sources?: string | undefined;
  }
): Promise<SearchEnvelope> {
  const errors: string[] = [];
  if (options.audioType !== "music" && options.audioType !== "sfx" && options.audioType !== "any") {
    return emptyEnvelope(
      options.query,
      `invalid audio_type '${String(options.audioType)}' (music | sfx | any)`
    );
  }

  const { plugins, notes, errors: resolveErrors } = registry.resolveAudio(
    options.sources ?? "auto"
  );
  errors.push(...resolveErrors);

  if (
    options.minDuration !== undefined &&
    options.maxDuration !== undefined &&
    options.minDuration > options.maxDuration
  ) {
    errors.push("min_duration is greater than max_duration — no results possible");
    return emptyEnvelope(options.query, errors[0] ?? "invalid duration range", { errors });
  }

  if (plugins.length === 0) {
    if (errors.length === 0) {
      errors.push(
        "no audio source is enabled — audio search works keyless via openverse/mixkit/wikimedia, with COVERR_API_KEY as an extra"
      );
    }
    return emptyEnvelope(options.query, errors[0] ?? "no audio source is enabled", { errors });
  }

  const perSource = Math.max(1, Math.min(MAX_PER_SOURCE_FETCH, options.limit * 2 + 4));
  const lists = await gatherPlugins(
    plugins.map(({ plugin, runtime }) => ({
      id: plugin.id,
      runtime,
      promise: plugin.searchAudio(
        runtime,
        options.query,
        options.audioType,
        options.minDuration,
        options.maxDuration,
        perSource
      )
    })),
    errors
  );

  const merged = interleaveResults(lists, options.limit);
  const sourcesUsed = Array.from(new Set(merged.map((r) => r.source))).sort();
  if (sourcesUsed.includes("coverr")) {
    notes.push(
      "coverr assets: commercial use allowed, but the free demo API tier requires attribution to Coverr and the creator (coverr.co/license)."
    );
  }
  if (sourcesUsed.includes("mixkit")) {
    notes.push(
      "mixkit catalog pages carry no durations — duration filters were not applied to this source."
    );
  }

  return {
    query: options.query,
    returned: merged.length,
    results: merged.map(serializeAudioResult),
    sources_used: sourcesUsed,
    errors,
    notes,
    audio_type: options.audioType
  };
}
