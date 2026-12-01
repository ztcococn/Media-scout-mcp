import type { ImageResult, ImageType, Orientation } from "../../models.js";
import { detectOrientation, matchesOrientation } from "../../models.js";
import { asArray, asString, isRecord, optionalString, toInt } from "../../utils.js";
import type { ImagePlugin, PluginRuntime } from "../types.js";

const API = "https://openaccess-api.clevelandart.org/api/artworks/";
const LICENSE_LABEL =
  "CC0 1.0 Public Domain (Cleveland Museum of Art) — commercial use allowed, no attribution required";

function firstCreator(item: Record<string, unknown>): string {
  for (const rawCreator of asArray(item["creators"])) {
    if (!isRecord(rawCreator)) {
      continue;
    }
    const desc = asString(rawCreator["description"]).trim();
    if (desc) {
      return desc.slice(0, 120);
    }
  }
  return "Cleveland Museum of Art";
}

export const clevelandImagePlugin: ImagePlugin = {
  id: "cleveland",
  category: "images",
  aliases: ["cleveland_art", "cma"],
  isEnabled: (s) => s.enableCleveland,
  disabledReason: "ENABLE_CLEVELAND=0",
  imageMode: "general",

  async searchImages(
    ctx: PluginRuntime,
    query: string,
    orientation: Orientation,
    _imageType: ImageType,
    limit: number
  ): Promise<ImageResult[]> {
    const fetchLimit = orientation === "any" ? limit : Math.min(40, Math.max(limit * 3, 12));
    const data = await ctx.getJsonRecord(API, {
      params: {
        q: query,
        cc0: 1,
        has_image: 1,
        limit: Math.max(1, Math.min(fetchLimit, 40))
      }
    });

    const results: ImageResult[] = [];
    for (const rawItem of asArray(data["data"])) {
      if (!isRecord(rawItem)) {
        continue;
      }
      const images = isRecord(rawItem["images"]) ? rawItem["images"] : {};
      const printImg = isRecord(images["print"]) ? images["print"] : {};
      const webImg = isRecord(images["web"]) ? images["web"] : {};

      const fullUrl = optionalString(printImg["url"]) ?? optionalString(webImg["url"]);
      if (!fullUrl) {
        continue;
      }
      const thumbUrl = optionalString(webImg["url"]) ?? fullUrl;

      const width = toInt(printImg["width"]) || toInt(webImg["width"]);
      const height = toInt(printImg["height"]) || toInt(webImg["height"]);
      if (!matchesOrientation(width, height, orientation)) {
        continue;
      }

      const idText = asString(rawItem["id"]);
      const title = asString(rawItem["title"]).trim() || `Cleveland artwork ${idText}`;

      results.push({
        id: `cleveland_${idText}`,
        source: "cleveland",
        title,
        url: fullUrl,
        thumbnail_url: thumbUrl,
        width,
        height,
        orientation: detectOrientation(width, height),
        license: LICENSE_LABEL,
        author: firstCreator(rawItem),
        page_url: optionalString(rawItem["url"])
      });

      if (results.length >= limit) {
        break;
      }
    }
    return results;
  }
};
