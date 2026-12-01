import type { Orientation, VideoQuality, VideoResult } from "../../models.js";
import { matchesOrientation } from "../../models.js";
import { asArray, asString, isRecord, optionalString, toFloat, toInt } from "../../utils.js";
import type { PluginRuntime, VideoPlugin } from "../types.js";

const SEARCH_URL = "https://archive.org/advancedsearch.php";
const LICENSE_LABEL =
  "Public Domain (Internet Archive — Prelinger collection) — free for commercial use";
const MAX_METADATA_FETCHES = 5;

export function iaLengthToSeconds(raw: unknown): number {
  if (raw === null || raw === undefined) {
    return 0;
  }
  const text = asString(raw).trim();
  if (!text) {
    return 0;
  }
  if (text.includes(":")) {
    let seconds = 0;
    for (const part of text.split(":")) {
      const val = part ? toFloat(part) : 0;
      seconds = seconds * 60 + val;
    }
    return seconds;
  }
  return toFloat(text);
}

function pickMp4(files: readonly Record<string, unknown>[]): Record<string, unknown> | undefined {
  const candidates: Array<{ file: Record<string, unknown>; height: number }> = [];
  for (const file of files) {
    const name = asString(file["name"]);
    if (!name.toLowerCase().endsWith(".mp4")) {
      continue;
    }
    candidates.push({ file, height: toInt(file["height"]) });
  }
  if (candidates.length === 0) {
    return undefined;
  }
  const capped = candidates.filter((c) => c.height <= 2160);
  const pool = capped.length > 0 ? capped : candidates;
  return pool.reduce((best, curr) => (curr.height > best.height ? curr : best)).file;
}

export const archiveVideoPlugin: VideoPlugin = {
  id: "archive",
  category: "videos",
  aliases: ["internet_archive", "prelinger"],
  isEnabled: (s) => s.enableArchive,
  disabledReason: "ENABLE_ARCHIVE=0",

  async searchVideos(
    ctx: PluginRuntime,
    query: string,
    orientation: Orientation,
    minDuration: number | undefined,
    maxDuration: number | undefined,
    _quality: VideoQuality,
    limit: number
  ): Promise<VideoResult[]> {
    const rows = Math.max(1, Math.min(limit, MAX_METADATA_FETCHES));
    const data = await ctx.getJsonRecord(SEARCH_URL, {
      params: {
        q: `(${query}) AND mediatype:movies AND collection:prelinger`,
        "fl[]": ["identifier", "title"],
        rows: String(rows),
        page: "1",
        output: "json",
        sort: "-downloads"
      }
    });
    const responseObj = isRecord(data["response"]) ? data["response"] : {};
    const docs = asArray(responseObj["docs"]).filter(isRecord);

    const settled = await Promise.allSettled(
      docs.map(async (doc): Promise<VideoResult | undefined> => {
        const identifier = optionalString(doc["identifier"]);
        if (!identifier) {
          return undefined;
        }
        const encodedId = encodeURIComponent(identifier);
        const meta = await ctx.getJsonRecord(`https://archive.org/metadata/${encodedId}`);
        const files = asArray(meta["files"]).filter(isRecord);
        const chosen = pickMp4(files);
        if (!chosen) {
          return undefined;
        }
        const width = toInt(chosen["width"]);
        const height = toInt(chosen["height"]);
        if (!matchesOrientation(width, height, orientation)) {
          return undefined;
        }
        const duration = iaLengthToSeconds(chosen["length"]);
        if (minDuration !== undefined && minDuration > 0 && duration < minDuration) {
          return undefined;
        }
        if (maxDuration !== undefined && maxDuration > 0 && duration > maxDuration) {
          return undefined;
        }
        const fileName = encodeURIComponent(asString(chosen["name"]));
        return {
          id: `archive_${identifier}`,
          source: "archive",
          title: asString(doc["title"]).trim() || identifier,
          video_url: `https://archive.org/download/${encodedId}/${fileName}`,
          preview_images: [`https://archive.org/services/img/${encodedId}`],
          duration,
          width,
          height,
          license: LICENSE_LABEL,
          page_url: `https://archive.org/details/${encodedId}`
        };
      })
    );

    const results: VideoResult[] = [];
    for (const outcome of settled) {
      if (outcome.status === "rejected") {
        const errName = outcome.reason instanceof Error ? outcome.reason.name : "Error";
        ctx.warn(`archive: metadata fetch failed: ${errName}`.slice(0, 160));
      } else if (outcome.value !== undefined) {
        results.push(outcome.value);
      }
    }
    return results.slice(0, limit);
  }
};
