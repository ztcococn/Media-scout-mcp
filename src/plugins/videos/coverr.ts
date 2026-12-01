import type { Orientation, VideoQuality, VideoResult } from "../../models.js";
import { asArray, asString, isRecord, optionalString, stripHtml, toFloat, toInt } from "../../utils.js";
import { COVERR_API, coverrHeaders, COVERR_LICENSE_LABEL } from "../shared/constants.js";
import type { PluginRuntime, VideoPlugin } from "../types.js";

function ratioOf(hit: Record<string, unknown>): number | undefined {
  const mw = toInt(hit["max_width"]);
  const mh = toInt(hit["max_height"]);
  if (mw && mh) {
    return mw / mh;
  }
  const aspect = hit["aspect_ratio"];
  if (typeof aspect === "string" && aspect.includes(":")) {
    const [a, b] = aspect.split(":", 2);
    const aw = toInt(a);
    const bh = toInt(b);
    if (aw && bh) {
      return aw / bh;
    }
  }
  return undefined;
}

function orientationOk(hit: Record<string, unknown>, orientation: Orientation): boolean {
  if (orientation === "any") {
    return true;
  }
  const isVertical = hit["is_vertical"];
  const ratio = ratioOf(hit);
  if (orientation === "portrait") {
    return isVertical === true || (ratio !== undefined && ratio <= 1.0);
  }
  if (orientation === "landscape") {
    return isVertical !== true && (ratio === undefined || ratio >= 1.0);
  }
  return ratio !== undefined && ratio >= 0.9 && ratio <= 1.1;
}

export const coverrVideoPlugin: VideoPlugin = {
  id: "coverr",
  category: "videos",
  requiresKey: true,
  keyValue: (s) => s.coverrApiKey,
  isEnabled: (s) => Boolean(s.coverrApiKey),
  disabledReason: "COVERR_API_KEY is not set (free key at coverr.co/developers)",

  async searchVideos(
    ctx: PluginRuntime,
    query: string,
    orientation: Orientation,
    minDuration: number | undefined,
    maxDuration: number | undefined,
    _quality: VideoQuality,
    limit: number
  ): Promise<VideoResult[]> {
    const params: Record<string, string | number> = {
      query,
      page_size: Math.max(1, Math.min(limit, 40)),
      urls: "true",
      filter: "is_premium:false"
    };
    const data = await ctx.getJsonRecord(`${COVERR_API}/videos`, {
      params,
      headers: coverrHeaders(ctx.settings.coverrApiKey)
    });

    const results: VideoResult[] = [];
    for (const rawHit of asArray(data["hits"])) {
      if (!isRecord(rawHit) || rawHit["is_premium"] === true) {
        continue;
      }
      const duration = toFloat(rawHit["duration"]);
      if (minDuration !== undefined && minDuration > 0 && duration < minDuration) {
        continue;
      }
      if (maxDuration !== undefined && maxDuration > 0 && duration > maxDuration) {
        continue;
      }
      if (!orientationOk(rawHit, orientation)) {
        continue;
      }
      const urls = isRecord(rawHit["urls"]) ? rawHit["urls"] : {};
      const videoUrl = optionalString(urls["mp4_download"]) ?? optionalString(urls["mp4"]);
      if (!videoUrl) {
        continue;
      }
      const previews: string[] = [];
      const poster = optionalString(rawHit["poster"]);
      const thumb = optionalString(rawHit["thumbnail"]);
      if (poster) {
        previews.push(poster);
      }
      if (thumb) {
        previews.push(thumb);
      }
      const idText = asString(rawHit["id"]);
      const titleText = stripHtml(asString(rawHit["title"] ?? rawHit["description"]));

      results.push({
        id: `coverr_${idText}`,
        source: "coverr",
        title: titleText || `Coverr clip ${idText}`,
        video_url: videoUrl,
        preview_images: previews.slice(0, 3),
        duration,
        width: toInt(rawHit["max_width"]),
        height: toInt(rawHit["max_height"]),
        license: COVERR_LICENSE_LABEL
      });
    }
    return results;
  }
};
