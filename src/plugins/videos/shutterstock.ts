import type { Orientation, VideoQuality, VideoResult } from "../../models.js";
import { asArray, asString, isRecord, optionalString, toFloat } from "../../utils.js";
import {
  SHUTTERSTOCK_API_ROOT,
  shutterstockHeaders,
  SHUTTERSTOCK_LICENSE_LABEL
} from "../shared/constants.js";
import type { PluginRuntime, VideoPlugin } from "../types.js";

export const shutterstockVideoPlugin: VideoPlugin = {
  id: "shutterstock",
  category: "videos",
  aliases: ["sstk"],
  requiresKey: true,
  paid: true,
  keyValue: (s) => s.shutterstockApiToken,
  isEnabled: (s) => Boolean(s.shutterstockApiToken),
  disabledReason: "SHUTTERSTOCK_API_TOKEN is not set (commercial API at shutterstock.com/developers)",

  async searchVideos(
    ctx: PluginRuntime,
    query: string,
    _orientation: Orientation,
    minDuration: number | undefined,
    maxDuration: number | undefined,
    _quality: VideoQuality,
    limit: number
  ): Promise<VideoResult[]> {
    const params: Record<string, string | number> = {
      query,
      per_page: Math.max(1, Math.min(limit, 50)),
      page: 1
    };
    if (minDuration !== undefined && minDuration > 0) {
      params["duration_from"] = Math.floor(minDuration);
    }
    if (maxDuration !== undefined && maxDuration > 0) {
      params["duration_to"] = Math.ceil(maxDuration);
    }

    const data = await ctx.getJsonRecord(`${SHUTTERSTOCK_API_ROOT}/videos/search`, {
      params,
      headers: shutterstockHeaders(ctx.settings.shutterstockApiToken)
    });

    const results: VideoResult[] = [];
    for (const raw of asArray(data["data"])) {
      if (!isRecord(raw)) {
        continue;
      }
      const assets = isRecord(raw["assets"]) ? raw["assets"] : {};
      const mp4Obj = isRecord(assets["preview_mp4"]) ? assets["preview_mp4"] : undefined;
      const webmObj = isRecord(assets["preview_webm"]) ? assets["preview_webm"] : undefined;
      const videoUrl =
        (mp4Obj ? optionalString(mp4Obj["url"]) : undefined) ??
        (webmObj ? optionalString(webmObj["url"]) : undefined);
      if (!videoUrl) {
        continue;
      }
      const duration = toFloat(raw["duration"]);
      if (minDuration !== undefined && minDuration > 0 && duration > 0 && duration < minDuration) {
        continue;
      }
      if (maxDuration !== undefined && maxDuration > 0 && duration > 0 && duration > maxDuration) {
        continue;
      }
      const previews: string[] = [];
      const thumbJpg = isRecord(assets["thumb_jpg"]) ? optionalString(assets["thumb_jpg"]["url"]) : undefined;
      if (thumbJpg) {
        previews.push(thumbJpg);
      }
      const thumbJpgs = isRecord(assets["thumb_jpgs"]) ? asArray(assets["thumb_jpgs"]["urls"]) : [];
      for (const u of thumbJpgs) {
        const s = optionalString(u);
        if (s && !previews.includes(s)) {
          previews.push(s);
        }
        if (previews.length >= 4) {
          break;
        }
      }
      const idText = asString(raw["id"]);
      const desc = asString(raw["description"]).trim();

      results.push({
        id: `shutterstock_${idText}`,
        source: "shutterstock",
        title: desc || `Shutterstock video ${idText}`,
        video_url: videoUrl,
        preview_images: previews,
        duration,
        width: 0,
        height: 0,
        license: SHUTTERSTOCK_LICENSE_LABEL,
        author: "Shutterstock Contributor",
        page_url: idText ? `https://www.shutterstock.com/video/clip-${idText}` : undefined
      });
    }
    return results;
  }
};
