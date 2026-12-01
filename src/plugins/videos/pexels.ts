import type { Orientation, VideoQuality, VideoResult } from "../../models.js";
import { matchesOrientation } from "../../models.js";
import { asArray, asString, isRecord, optionalString, pickVideoFile, toFloat, toInt } from "../../utils.js";
import { PEXELS_API_ROOT, pexelsHeaders, PEXELS_LICENSE_LABEL } from "../shared/constants.js";
import type { PluginRuntime, VideoPlugin } from "../types.js";

export const pexelsVideoPlugin: VideoPlugin = {
  id: "pexels",
  category: "videos",
  requiresKey: true,
  keyValue: (s) => s.pexelsApiKey,
  isEnabled: (s) => Boolean(s.pexelsApiKey),
  disabledReason: "PEXELS_API_KEY is not set",

  async searchVideos(
    ctx: PluginRuntime,
    query: string,
    orientation: Orientation,
    minDuration: number | undefined,
    maxDuration: number | undefined,
    quality: VideoQuality,
    limit: number
  ): Promise<VideoResult[]> {
    const params: Record<string, string | number> = {
      query,
      per_page: Math.max(1, Math.min(limit, 80)),
      page: 1
    };
    if (orientation === "landscape" || orientation === "portrait") {
      params["orientation"] = orientation;
    }

    const data = await ctx.getJsonRecord(`${PEXELS_API_ROOT}/videos/search`, {
      params,
      headers: pexelsHeaders(ctx.settings.pexelsApiKey)
    });

    const results: VideoResult[] = [];
    for (const rawVideo of asArray(data["videos"])) {
      if (!isRecord(rawVideo)) {
        continue;
      }
      const duration = toFloat(rawVideo["duration"]);
      if (minDuration !== undefined && minDuration > 0 && duration < minDuration) {
        continue;
      }
      if (maxDuration !== undefined && maxDuration > 0 && duration > maxDuration) {
        continue;
      }
      const width = toInt(rawVideo["width"]);
      const height = toInt(rawVideo["height"]);
      if (!matchesOrientation(width, height, orientation)) {
        continue;
      }

      const files: Record<string, unknown>[] = [];
      for (const rawFile of asArray(rawVideo["video_files"])) {
        if (!isRecord(rawFile)) {
          continue;
        }
        const fileType = asString(rawFile["file_type"]);
        const link = asString(rawFile["link"]);
        if (fileType === "video/mp4" || link.endsWith(".mp4")) {
          files.push(rawFile);
        }
      }
      const best = pickVideoFile(files, quality);
      if (!best) {
        continue;
      }

      const previews: string[] = [];
      const mainImg = optionalString(rawVideo["image"]);
      if (mainImg) {
        previews.push(mainImg);
      }
      for (const rawPic of asArray(rawVideo["video_pictures"])) {
        if (!isRecord(rawPic)) {
          continue;
        }
        const link = optionalString(rawPic["link"]);
        if (link && !previews.includes(link)) {
          previews.push(link);
        }
        if (previews.length >= 4) {
          break;
        }
      }

      const userObj = isRecord(rawVideo["user"]) ? rawVideo["user"] : {};
      const user = asString(userObj["name"]).trim();
      const idText = asString(rawVideo["id"]);

      results.push({
        id: `pexels_${idText}`,
        source: "pexels",
        title: user ? `Video by ${user}` : `Pexels video ${idText}`,
        video_url: best.url,
        preview_images: previews,
        duration,
        width: best.width || width,
        height: best.height || height,
        fps: best.fps,
        license: PEXELS_LICENSE_LABEL,
        author: user ? `${user} (Pexels)` : undefined,
        page_url: optionalString(rawVideo["url"])
      });
    }
    return results;
  }
};
