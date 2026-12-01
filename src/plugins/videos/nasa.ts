import type { Orientation, VideoQuality, VideoResult } from "../../models.js";
import { asString, optionalString } from "../../utils.js";
import {
  NASA_LICENSE_LABEL,
  NASA_TIMEOUT_MS,
  nasaItemData,
  nasaItemThumb,
  searchNasaCatalog
} from "../shared/nasa.js";
import type { PluginRuntime, VideoPlugin } from "../types.js";

const MAX_VIDEO_ASSET_FETCHES = 5;

export const nasaVideoPlugin: VideoPlugin = {
  id: "nasa",
  category: "videos",
  isEnabled: (s) => s.enableNasa,
  disabledReason: "ENABLE_NASA=0",

  async searchVideos(
    ctx: PluginRuntime,
    query: string,
    orientation: Orientation,
    minDuration: number | undefined,
    maxDuration: number | undefined,
    _quality: VideoQuality,
    limit: number
  ): Promise<VideoResult[]> {
    if (orientation !== "any") {
      ctx.warn("nasa: catalog carries no dimensions/durations — only available for orientation=any");
      return [];
    }
    if ((minDuration !== undefined && minDuration > 0) || (maxDuration !== undefined && maxDuration > 0)) {
      ctx.warn("nasa: catalog carries no durations — cannot honor duration filters");
      return [];
    }

    const resolveCount = Math.max(1, Math.min(limit, MAX_VIDEO_ASSET_FETCHES));
    const items = await searchNasaCatalog(ctx, query, "video", resolveCount);
    const settled = await Promise.allSettled(
      items.slice(0, resolveCount).map(async (item): Promise<VideoResult | undefined> => {
        const data = nasaItemData(item);
        const nasaId = optionalString(data["nasa_id"]);
        if (!nasaId) {
          return undefined;
        }
        const encodedId = encodeURIComponent(nasaId);
        const assetsUrl = `https://images-assets.nasa.gov/video/${encodedId}/collection.json`;
        const rawAssets = await ctx.http.getJson(assetsUrl, { timeoutMs: NASA_TIMEOUT_MS });
        if (!Array.isArray(rawAssets)) {
          return undefined;
        }
        const assets = rawAssets.filter((u): u is string => typeof u === "string");
        const mp4s = assets.filter((u) => u.endsWith(".mp4"));
        const chosenMp4 =
          mp4s.find((u) => u.endsWith("~small.mp4")) ??
          mp4s.find((u) => u.endsWith("~orig.mp4")) ??
          mp4s[0];
        if (!chosenMp4) {
          return undefined;
        }
        const videoUrl = chosenMp4.replace("http://", "https://");
        const previews = assets
          .filter((u) => u.endsWith("~preview.jpg") || u.endsWith("~thumb.jpg"))
          .map((u) => u.replace("http://", "https://"));
        if (previews.length === 0) {
          const thumb = nasaItemThumb(item);
          if (thumb) {
            previews.push(thumb);
          }
        }
        return {
          id: `nasa_${nasaId}`,
          source: "nasa",
          title: asString(data["title"]).trim() || `NASA video ${nasaId}`,
          video_url: videoUrl,
          preview_images: previews.slice(0, 3),
          duration: 0,
          width: 0,
          height: 0,
          license: NASA_LICENSE_LABEL,
          author: "NASA",
          page_url: `https://images.nasa.gov/details/${encodedId}`
        };
      })
    );

    const results: VideoResult[] = [];
    for (const outcome of settled) {
      if (outcome.status === "rejected") {
        const errName = outcome.reason instanceof Error ? outcome.reason.name : "Error";
        ctx.warn(`nasa: asset resolution failed: ${errName}`.slice(0, 160));
      } else if (outcome.value !== undefined) {
        results.push(outcome.value);
      }
    }
    return results;
  }
};
