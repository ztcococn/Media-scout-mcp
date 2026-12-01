import type { Orientation, VideoQuality, VideoResult } from "../../models.js";
import { matchesOrientation } from "../../models.js";
import { asArray, asString, isRecord, optionalString, pickVideoFile, toFloat, toInt } from "../../utils.js";
import { PIXABAY_LICENSE_LABEL } from "../shared/constants.js";
import type { PluginRuntime, VideoPlugin } from "../types.js";

const VIDEO_API = "https://pixabay.com/api/videos";

export const pixabayVideoPlugin: VideoPlugin = {
  id: "pixabay",
  category: "videos",
  requiresKey: true,
  keyValue: (s) => s.pixabayApiKey,
  isEnabled: (s) => Boolean(s.pixabayApiKey),
  disabledReason: "PIXABAY_API_KEY is not set",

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
      key: ctx.settings.pixabayApiKey,
      q: query,
      video_type: "all",
      per_page: Math.max(3, Math.min(limit, 50)),
      safesearch: "true"
    };

    const data = await ctx.getJsonRecord(VIDEO_API, { params });
    const results: VideoResult[] = [];
    for (const rawHit of asArray(data["hits"])) {
      if (!isRecord(rawHit)) {
        continue;
      }
      const duration = toFloat(rawHit["duration"]);
      if (minDuration !== undefined && minDuration > 0 && duration < minDuration) {
        continue;
      }
      if (maxDuration !== undefined && maxDuration > 0 && duration > maxDuration) {
        continue;
      }
      const videosObj = isRecord(rawHit["videos"]) ? rawHit["videos"] : {};
      const tierFiles = Object.values(videosObj).filter(isRecord);
      if (tierFiles.length === 0) {
        continue;
      }
      const largest = tierFiles.reduce((best, curr) => {
        const currArea = toInt(curr["width"]) * toInt(curr["height"]);
        const bestArea = toInt(best["width"]) * toInt(best["height"]);
        return currArea > bestArea ? curr : best;
      });
      const refW = toInt(largest["width"]);
      const refH = toInt(largest["height"]);
      if (!matchesOrientation(refW, refH, orientation)) {
        continue;
      }
      const best = pickVideoFile(tierFiles, quality);
      if (!best) {
        continue;
      }
      const pictureId = asString(rawHit["picture_id"]).trim();
      const previews = pictureId
        ? [
            `https://i.vimeocdn.com/video/${pictureId}_640x360.jpg`,
            `https://i.vimeocdn.com/video/${pictureId}_295x166.jpg`
          ]
        : [];
      const idText = asString(rawHit["id"]);
      const tags = asString(rawHit["tags"]).replace(/,/g, ", ").trim();
      const user = asString(rawHit["user"]).trim();

      results.push({
        id: `pixabay_${idText}`,
        source: "pixabay",
        title: tags || `Pixabay video ${idText}`,
        video_url: best.url,
        preview_images: previews,
        duration,
        width: best.width,
        height: best.height,
        fps: best.fps,
        license: PIXABAY_LICENSE_LABEL,
        author: user ? `${user} (Pixabay)` : "(Pixabay)",
        page_url: optionalString(rawHit["pageURL"])
      });
    }
    return results;
  }
};
