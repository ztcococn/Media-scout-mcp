import type { ImageResult, ImageType, Orientation } from "../../models.js";
import { detectOrientation, matchesOrientation } from "../../models.js";
import { asArray, asString, isRecord, optionalString, toInt } from "../../utils.js";
import { PIXABAY_LICENSE_LABEL } from "../shared/constants.js";
import type { ImagePlugin, PluginRuntime } from "../types.js";

const IMAGE_API = "https://pixabay.com/api";

export const pixabayImagePlugin: ImagePlugin = {
  id: "pixabay",
  category: "images",
  requiresKey: true,
  keyValue: (s) => s.pixabayApiKey,
  isEnabled: (s) => Boolean(s.pixabayApiKey),
  disabledReason: "PIXABAY_API_KEY is not set",
  imageMode: "general",

  async searchImages(
    ctx: PluginRuntime,
    query: string,
    orientation: Orientation,
    imageType: ImageType,
    limit: number
  ): Promise<ImageResult[]> {
    const params: Record<string, string | number> = {
      key: ctx.settings.pixabayApiKey,
      q: query,
      per_page: Math.max(3, Math.min(limit, 80)),
      safesearch: "true",
      image_type: imageType === "photo" ? "photo" : imageType === "illustration" ? "illustration" : "all"
    };
    if (orientation === "landscape") {
      params["orientation"] = "horizontal";
    } else if (orientation === "portrait") {
      params["orientation"] = "vertical";
    }

    const data = await ctx.getJsonRecord(IMAGE_API, { params });
    const results: ImageResult[] = [];
    for (const rawHit of asArray(data["hits"])) {
      if (!isRecord(rawHit)) {
        continue;
      }
      const w0 = toInt(rawHit["imageWidth"]);
      const h0 = toInt(rawHit["imageHeight"]);
      let width = w0;
      let height = h0;
      if (w0 && h0 && Math.max(w0, h0) > 1280) {
        const scale = 1280 / Math.max(w0, h0);
        width = Math.round(w0 * scale);
        height = Math.round(h0 * scale);
      }
      if (!matchesOrientation(width || w0, height || h0, orientation)) {
        continue;
      }
      const url = optionalString(rawHit["largeImageURL"]) ?? optionalString(rawHit["webformatURL"]);
      if (!url) {
        continue;
      }
      const idText = asString(rawHit["id"]);
      const tags = asString(rawHit["tags"]).replace(/,/g, ", ").trim();
      const user = asString(rawHit["user"]).trim();

      results.push({
        id: `pixabay_${idText}`,
        source: "pixabay",
        title: tags || `Pixabay image ${idText}`,
        url,
        thumbnail_url:
          optionalString(rawHit["webformatURL"]) ?? optionalString(rawHit["previewURL"]) ?? url,
        width,
        height,
        orientation: detectOrientation(width, height),
        license: PIXABAY_LICENSE_LABEL,
        author: user ? `${user} (Pixabay)` : "(Pixabay)",
        page_url: optionalString(rawHit["pageURL"])
      });
    }
    return results;
  }
};
