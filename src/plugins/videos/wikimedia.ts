import type { Orientation, VideoQuality, VideoResult } from "../../models.js";
import { matchesOrientation } from "../../models.js";
import { asArray, asString, isRecord, optionalString, toFloat, toInt } from "../../utils.js";
import {
  commonsLicenseLabel,
  metadataText,
  queryCommonsPages,
  stripFilePrefix
} from "../shared/wikimedia.js";
import type { PluginRuntime, VideoPlugin } from "../types.js";

export const wikimediaVideoPlugin: VideoPlugin = {
  id: "wikimedia",
  category: "videos",
  aliases: ["wikipedia", "commons", "wikimedia_commons"],
  isEnabled: (s) => s.enableWikimedia,
  disabledReason: "ENABLE_WIKIMEDIA=0",

  async searchVideos(
    ctx: PluginRuntime,
    query: string,
    orientation: Orientation,
    minDuration: number | undefined,
    maxDuration: number | undefined,
    _quality: VideoQuality,
    limit: number
  ): Promise<VideoResult[]> {
    const pages = await queryCommonsPages(ctx, {
      action: "query",
      format: "json",
      formatversion: "2",
      generator: "search",
      gsrsearch: `${query} filetype:video`,
      gsrnamespace: "6",
      gsrlimit: String(Math.min(50, Math.max(limit + 4, 10))),
      prop: "imageinfo",
      iiprop: "url|size|dimensions|mime|extmetadata",
      iiurlwidth: "640"
    });

    const results: VideoResult[] = [];
    for (const page of pages) {
      const info = asArray(page["imageinfo"])[0];
      if (!isRecord(info)) {
        continue;
      }
      const mime = asString(info["mime"]);
      if (mime && !mime.startsWith("video/")) {
        continue;
      }
      const url = optionalString(info["url"]);
      if (!url) {
        continue;
      }
      const width = toInt(info["width"]);
      const height = toInt(info["height"]);
      if (!matchesOrientation(width, height, orientation)) {
        continue;
      }
      const duration = toFloat(info["duration"]);
      if (minDuration !== undefined && minDuration > 0 && duration > 0 && duration < minDuration) {
        continue;
      }
      if (maxDuration !== undefined && maxDuration > 0 && duration > 0 && duration > maxDuration) {
        continue;
      }
      const meta = isRecord(info["extmetadata"]) ? info["extmetadata"] : {};
      const pageId = asString(page["pageid"]);
      const title = metadataText(meta, "ObjectName") || stripFilePrefix(asString(page["title"]));
      const artist = metadataText(meta, "Artist").slice(0, 120);
      const thumbUrl = optionalString(info["thumburl"]);

      results.push({
        id: `wikimedia_${pageId}`,
        source: "wikimedia",
        title: title || `Commons clip ${pageId}`,
        video_url: url,
        preview_images: thumbUrl ? [thumbUrl] : [],
        duration,
        width,
        height,
        license: commonsLicenseLabel(meta),
        author: artist || "Wikimedia Commons contributors",
        page_url: optionalString(info["descriptionurl"])
      });
    }
    return results;
  }
};
