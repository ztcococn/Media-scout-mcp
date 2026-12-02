import type { ImageResult, ImageType, Orientation } from "../../models.js";
import { detectOrientation, matchesOrientation } from "../../models.js";
import { asArray, asString, isRecord, optionalString, toInt } from "../../utils.js";
import type { ImagePlugin, PluginRuntime } from "../types.js";

const API = "https://api.artic.edu/api/v1/artworks/search";
const DEFAULT_IIIF = "https://www.artic.edu/iiif/2";
const LICENSE_LABEL =
  "CC0 1.0 Public Domain (Art Institute of Chicago) — commercial use allowed, no attribution required";

export const articImagePlugin: ImagePlugin = {
  id: "artic",
  category: "images",
  aliases: ["chicago_art", "art_institute_chicago"],
  isEnabled: (s) => s.enableArtic,
  disabledReason: "ENABLE_ARTIC=0",
  imageMode: "general",

  async searchImages(
    ctx: PluginRuntime,
    query: string,
    orientation: Orientation,
    _imageType: ImageType,
    limit: number
  ): Promise<ImageResult[]> {
    const fetchLimit = orientation === "any" ? limit : Math.min(30, Math.max(limit * 3, 12));
    const data = await ctx.getJsonRecord(API, {
      params: {
        q: query,
        "query[term][is_public_domain]": "true",
        fields: "id,title,artist_title,image_id,is_public_domain,thumbnail",
        limit: Math.max(1, Math.min(fetchLimit, 30))
      },
      headers: {
        Accept: "application/json",
        "AIC-User-Agent": ctx.settings.userAgent
      }
    });

    const configObj = isRecord(data["config"]) ? data["config"] : {};
    const iiifBase = (optionalString(configObj["iiif_url"]) ?? DEFAULT_IIIF).replace(/\/+$/, "");

    const results: ImageResult[] = [];
    for (const rawItem of asArray(data["data"])) {
      if (!isRecord(rawItem) || rawItem["is_public_domain"] !== true) {
        continue;
      }
      const imageId = optionalString(rawItem["image_id"]);
      if (!imageId) {
        continue;
      }
      const thumbObj = isRecord(rawItem["thumbnail"]) ? rawItem["thumbnail"] : {};
      const width = toInt(thumbObj["width"]);
      const height = toInt(thumbObj["height"]);
      if (width > 0 && height > 0 && !matchesOrientation(width, height, orientation)) {
        continue;
      }

      const idText = asString(rawItem["id"]);
      const title = asString(rawItem["title"]).trim() || `Art Institute of Chicago #${idText}`;
      const artist = asString(rawItem["artist_title"]).trim();

      results.push({
        id: `artic_${idText}`,
        source: "artic",
        title,
        url: `${iiifBase}/${imageId}/full/1686,/0/default.jpg`,
        thumbnail_url: `${iiifBase}/${imageId}/full/843,/0/default.jpg`,
        width,
        height,
        orientation:
          width > 0 && height > 0
            ? detectOrientation(width, height)
            : orientation === "any"
              ? "landscape"
              : orientation,
        license: LICENSE_LABEL,
        author: artist || "Art Institute of Chicago",
        page_url: idText ? `https://www.artic.edu/artworks/${idText}` : undefined
      });

      if (results.length >= limit) {
        break;
      }
    }
    return results;
  }
};
