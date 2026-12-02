import type { ImageResult, ImageType, Orientation } from "../../models.js";
import { detectOrientation, matchesOrientation } from "../../models.js";
import { asArray, asString, isRecord, optionalString, toInt } from "../../utils.js";
import { TENOR_API_ROOT, TENOR_LICENSE_LABEL } from "../shared/constants.js";
import type { ImagePlugin, PluginRuntime } from "../types.js";

export const tenorImagePlugin: ImagePlugin = {
  id: "tenor",
  category: "images",
  aliases: ["tenor_gif", "gif"],
  requiresKey: true,
  keyValue: (s) => s.tenorApiKey,
  isEnabled: (s) => Boolean(s.tenorApiKey),
  disabledReason: "TENOR_API_KEY is not set (free key at developers.google.com/tenor)",
  imageMode: "general",

  async searchImages(
    ctx: PluginRuntime,
    query: string,
    orientation: Orientation,
    _imageType: ImageType,
    limit: number
  ): Promise<ImageResult[]> {
    const fetchLimit = orientation === "any" ? limit : Math.min(30, Math.max(limit * 3, 12));
    const data = await ctx.getJsonRecord(`${TENOR_API_ROOT}/search`, {
      params: {
        q: query,
        key: ctx.settings.tenorApiKey,
        client_key: "media-scout-mcp",
        media_filter: "gif,tinygif",
        limit: Math.max(1, Math.min(fetchLimit, 30))
      },
      headers: { Accept: "application/json" }
    });

    const results: ImageResult[] = [];
    for (const raw of asArray(data["results"])) {
      if (!isRecord(raw)) {
        continue;
      }
      const formats = isRecord(raw["media_formats"]) ? raw["media_formats"] : {};
      const gifObj = isRecord(formats["gif"]) ? formats["gif"] : {};
      const tinyObj = isRecord(formats["tinygif"]) ? formats["tinygif"] : gifObj;
      const url = optionalString(gifObj["url"]) ?? optionalString(tinyObj["url"]);
      if (!url) {
        continue;
      }
      const dims = asArray(gifObj["dims"]);
      const width = toInt(dims[0]);
      const height = toInt(dims[1]);
      if (width > 0 && height > 0 && !matchesOrientation(width, height, orientation)) {
        continue;
      }
      const idText = asString(raw["id"]);
      const title =
        asString(raw["content_description"]).trim() ||
        asString(raw["title"]).trim() ||
        `Tenor GIF ${idText}`;

      results.push({
        id: `tenor_${idText}`,
        source: "tenor",
        title,
        url,
        thumbnail_url: optionalString(tinyObj["url"]) ?? url,
        width,
        height,
        orientation:
          width > 0 && height > 0
            ? detectOrientation(width, height)
            : orientation === "any"
              ? "landscape"
              : orientation,
        license: TENOR_LICENSE_LABEL,
        author: "Tenor",
        page_url: optionalString(raw["itemurl"]) ?? optionalString(raw["url"])
      });

      if (results.length >= limit) {
        break;
      }
    }
    return results;
  }
};
