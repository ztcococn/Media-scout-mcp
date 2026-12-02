import type { ImageResult, ImageType, Orientation } from "../../models.js";
import { detectOrientation, matchesOrientation } from "../../models.js";
import { asArray, asString, isRecord, optionalString, toInt } from "../../utils.js";
import {
  commonsLicenseLabel,
  metadataText,
  queryCommonsPages,
  stripFilePrefix
} from "../shared/wikimedia.js";
import type { ImagePlugin, PluginRuntime } from "../types.js";

const FILETYPE_MAP: Record<ImageType, string> = {
  photo: "bitmap",
  illustration: "drawing",
  icon: "bitmap|drawing",
  gif: "bitmap",
  any: "bitmap|drawing"
};

export const wikimediaImagePlugin: ImagePlugin = {
  id: "wikimedia",
  category: "images",
  aliases: ["wikipedia", "commons", "wikimedia_commons"],
  isEnabled: (s) => s.enableWikimedia,
  disabledReason: "ENABLE_WIKIMEDIA=0",
  imageMode: "general",

  async searchImages(
    ctx: PluginRuntime,
    query: string,
    orientation: Orientation,
    imageType: ImageType,
    limit: number
  ): Promise<ImageResult[]> {
    const filetype = FILETYPE_MAP[imageType] ?? FILETYPE_MAP.any;
    const pages = await queryCommonsPages(ctx, {
      action: "query",
      format: "json",
      formatversion: "2",
      generator: "search",
      gsrsearch: `${query} filetype:${filetype}`,
      gsrnamespace: "6",
      gsrlimit: String(Math.min(50, Math.max(limit + 4, 10))),
      prop: "imageinfo",
      iiprop: "url|size|mime|extmetadata",
      iiurlwidth: "640"
    });

    const results: ImageResult[] = [];
    for (const page of pages) {
      const info = asArray(page["imageinfo"])[0];
      if (!isRecord(info)) {
        continue;
      }
      const width = toInt(info["width"]);
      const height = toInt(info["height"]);
      if (!matchesOrientation(width, height, orientation)) {
        continue;
      }
      const mime = asString(info["mime"]);
      if (mime && !mime.startsWith("image/")) {
        continue;
      }
      const url = optionalString(info["url"]);
      if (!url) {
        continue;
      }
      const meta = isRecord(info["extmetadata"]) ? info["extmetadata"] : {};
      const pageId = asString(page["pageid"]);
      const title = metadataText(meta, "ObjectName") || stripFilePrefix(asString(page["title"]));
      const artist = metadataText(meta, "Artist").slice(0, 120);

      results.push({
        id: `wikimedia_${pageId}`,
        source: "wikimedia",
        title: title || `Commons file ${pageId}`,
        url,
        thumbnail_url: optionalString(info["thumburl"]) ?? url,
        width,
        height,
        orientation: detectOrientation(width, height),
        license: commonsLicenseLabel(meta),
        author: artist || "Wikimedia Commons contributors",
        page_url: optionalString(info["descriptionurl"])
      });
    }
    return results;
  }
};
