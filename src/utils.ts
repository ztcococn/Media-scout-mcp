/**
 * Shared pure helpers for plugins, aggregator, and runtime narrowing.
 */
import type { MediaResult, VideoQuality } from "./models.js";

const TAG_RE = /<[^>]+>/g;
const WS_RE = /\s+/g;

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  "#39": "'"
};

export const TIER_PREFERENCE: Record<VideoQuality, readonly ("4k" | "fhd" | "hd" | "sd")[]> = {
  hd: ["hd", "fhd", "4k", "sd"],
  fhd: ["fhd", "4k", "hd", "sd"],
  "4k": ["4k", "fhd", "hd", "sd"]
};

export const TIER_TARGET_HEIGHT: Record<"4k" | "fhd" | "hd" | "sd", number> = {
  "4k": 2160,
  fhd: 1080,
  hd: 720,
  sd: 480
};

/** Decode common HTML entities (including numeric decimal/hex character references). */
export function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z0-9#]+);/g, (full, code: string) => {
    const named = NAMED_ENTITIES[code];
    if (named !== undefined) {
      return named;
    }
    if (code.startsWith("#x") || code.startsWith("#X")) {
      const cp = Number.parseInt(code.slice(2), 16);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
    }
    if (code.startsWith("#")) {
      const cp = Number.parseInt(code.slice(1), 10);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
    }
    return full;
  });
}

/** Strip HTML tags, decode entities, normalize whitespace, and clamp length. */
export function stripHtml(text: string, maxLen = 200): string {
  if (!text) {
    return "";
  }
  const decoded = decodeHtmlEntities(text.replace(TAG_RE, " "));
  return decoded.replace(WS_RE, " ").trim().slice(0, maxLen);
}

/** Extract hostname:port (netloc equivalent) from a URL string. */
export function domainOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "";
  }
}

/** Deterministic synchronous hex hash (dual 32-bit FNV-1a) for stable short IDs. */
export function shortHash(text: string, length = 12): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5 ^ 0x9e3779b9;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= c + (i & 0xff);
    h2 = Math.imul(h2, 0x01000193) >>> 0;
  }
  const hex = h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
  return hex.slice(0, Math.max(1, Math.min(length, hex.length)));
}

/** Parse integers leniently (handles numeric strings and floats), defaulting to 0. */
export function toInt(value: unknown): number {
  if (typeof value === "number") {
    return Number.isFinite(value) ? Math.trunc(value) : 0;
  }
  if (typeof value === "string") {
    const parsed = Number.parseFloat(value.trim());
    return Number.isFinite(parsed) ? Math.trunc(parsed) : 0;
  }
  return 0;
}

/** Parse finite floats leniently, defaulting to 0. */
export function toFloat(value: unknown): number {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : 0;
  }
  if (typeof value === "string") {
    const parsed = Number.parseFloat(value.trim());
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

/** Type guard for plain non-null JSON object records. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Extract a trimmed string or empty string from an unknown value. */
export function asString(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return "";
}

/** Extract an array of unknown items or an empty array. */
export function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/** Extract an optional trimmed non-empty string. */
export function optionalString(value: unknown): string | undefined {
  const s = asString(value).trim();
  return s.length > 0 ? s : undefined;
}

/** Extract a canonical dedupe key from any media result. */
export function resultKey(item: MediaResult): string {
  if ("url" in item) {
    return item.url || item.id;
  }
  if ("video_url" in item) {
    return item.video_url || item.id;
  }
  return item.audio_url || item.id;
}

/** Minimal in-isolate TTL cache for scraped-page / collections metadata. */
export class TTLCache<T> {
  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private readonly store = new Map<string, { expiresAt: number; value: T }>();

  constructor(ttlSeconds = 600, maxEntries = 256) {
    this.ttlMs = ttlSeconds * 1000;
    this.maxEntries = maxEntries;
  }

  get(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) {
      return undefined;
    }
    if (entry.expiresAt < Date.now()) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key: string, value: T): void {
    if (this.store.size >= this.maxEntries) {
      const evictCount = Math.max(1, Math.floor(this.maxEntries / 4));
      let count = 0;
      for (const k of this.store.keys()) {
        this.store.delete(k);
        count++;
        if (count >= evictCount) {
          break;
        }
      }
    }
    this.store.set(key, { expiresAt: Date.now() + this.ttlMs, value });
  }

  clear(): void {
    this.store.clear();
  }
}

export function classifyTier(width: number, height: number): "4k" | "fhd" | "hd" | "sd" {
  const shorter = Math.min(width || 0, height || 0);
  if (shorter >= 1600) {
    return "4k";
  }
  if (shorter >= 1000) {
    return "fhd";
  }
  if (shorter >= 640) {
    return "hd";
  }
  return "sd";
}

export interface PickedVideoFile {
  url: string;
  width: number;
  height: number;
  fps: number | undefined;
  tier: "4k" | "fhd" | "hd" | "sd";
}

/**
 * Choose the best direct MP4 file for the requested quality tier.
 * Preference: requested tier first, then higher tiers, then lower tiers.
 */
export function pickVideoFile(
  files: readonly Record<string, unknown>[],
  quality: VideoQuality
): PickedVideoFile | undefined {
  const candidates: PickedVideoFile[] = [];
  for (const file of files) {
    const url =
      optionalString(file["link"]) ??
      optionalString(file["url"]) ??
      optionalString(file["file_url"]) ??
      optionalString(file["video_url"]);
    if (!url) {
      continue;
    }
    const width = toInt(file["width"]);
    const height = toInt(file["height"]);
    const rawFps = toFloat(file["fps"]);
    candidates.push({
      url,
      width,
      height,
      fps: rawFps > 0 ? rawFps : undefined,
      tier: classifyTier(width, height)
    });
  }
  if (candidates.length === 0) {
    return undefined;
  }

  const order = TIER_PREFERENCE[quality] ?? TIER_PREFERENCE.fhd;
  for (const tier of order) {
    const sameTier = candidates.filter((c) => c.tier === tier);
    if (sameTier.length > 0) {
      const target = TIER_TARGET_HEIGHT[tier];
      return sameTier.reduce((best, curr) => {
        const bestDist = Math.abs(Math.log2(Math.max(1, best.height || 1)) - Math.log2(target));
        const currDist = Math.abs(Math.log2(Math.max(1, curr.height || 1)) - Math.log2(target));
        return currDist < bestDist ? curr : best;
      });
    }
  }

  return candidates.reduce((best, curr) =>
    Math.min(curr.width, curr.height) > Math.min(best.width, best.height) ? curr : best
  );
}

/** Deduplicate items by canonical URL/ID while preserving order. */
export function dedupeByUrl<T extends MediaResult>(items: readonly T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    const key = resultKey(item);
    if (!key || seen.has(key)) {
      continue;
    }
    seen.add(key);
    out.push(item);
  }
  return out;
}

/** Round-robin merge of per-source lists, deduped by URL and capped at `limit`. */
export function interleaveResults<T extends MediaResult>(
  lists: readonly (readonly T[])[],
  limit: number
): T[] {
  const out: T[] = [];
  const seen = new Set<string>();
  const pos = new Array<number>(lists.length).fill(0);

  while (out.length < limit) {
    let progressed = false;
    for (let i = 0; i < lists.length; i++) {
      const list = lists[i];
      if (!list) {
        continue;
      }
      let idx = pos[i] ?? 0;
      while (idx < list.length) {
        const item = list[idx];
        idx++;
        pos[i] = idx;
        if (!item) {
          continue;
        }
        const key = resultKey(item);
        if (!key || seen.has(key)) {
          continue;
        }
        seen.add(key);
        out.push(item);
        progressed = true;
        break;
      }
      if (out.length >= limit) {
        break;
      }
    }
    if (!progressed) {
      break;
    }
  }
  return out;
}
