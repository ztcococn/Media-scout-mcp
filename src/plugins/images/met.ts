import type { ImageResult, ImageType, Orientation } from "../../models.js";
import { asArray, asString, optionalString } from "../../utils.js";
import type { ImagePlugin, PluginRuntime } from "../types.js";

const API_ROOT = "https://collectionapi.metmuseum.org/public/collection/v1.1/search";
const OBJECT_ROOT = "https://collectionapi.metmuseum.org/public/collection/v1/objects";
const LICENSE_LABEL =
  "CC0 1.0 Public Domain (The Metropolitan Museum of Art) — commercial use allowed, no attribution required";

export const metImagePlugin: ImagePlugin = {
  id: "met",
  category: "images",
  aliases: ["metmuseum", "the_met"],
  isEnabled: (s) => s.enableMet,
  disabledReason: "ENABLE_MET=0",
  imageMode: "general",

  async searchImages(
    ctx: PluginRuntime,
    query: string,
    orientation: Orientation,
    _imageType: ImageType,
    limit: number
  ): Promise<ImageResult[]> {
    const fetchIds = Math.min(20, Math.max(limit * 2, 8));
    const searchData = await ctx.getJsonRecord(API_ROOT, {
      params: {
        q: query,
        hasImages: "true",
        isPublicDomain: "true",
        limit: fetchIds
      }
    });

    const ids = asArray(searchData["objectIDs"])
      .map((id) => asString(id).trim())
      .filter(Boolean)
      .slice(0, fetchIds);
    if (ids.length === 0) {
      return [];
    }

    const objects = await Promise.all(
      ids.map(async (id) => {
        try {
          return await ctx.getJsonRecord(`${OBJECT_ROOT}/${id}`);
        } catch {
          return null;
        }
      })
    );

    const results: ImageResult[] = [];
    for (const obj of objects) {
      if (!obj || obj["isPublicDomain"] !== true) {
        continue;
      }
      const fullUrl = optionalString(obj["primaryImage"]);
      if (!fullUrl) {
        continue;
      }
      const thumbUrl = optionalString(obj["primaryImageSmall"]) ?? fullUrl;
      const idText = asString(obj["objectID"]);
      const title = asString(obj["title"]).trim() || `Met Museum artwork ${idText}`;
      const artist = asString(obj["artistDisplayName"]).trim();

      results.push({
        id: `met_${idText}`,
        source: "met",
        title,
        url: fullUrl,
        thumbnail_url: thumbUrl,
        width: 0,
        height: 0,
        orientation: orientation === "any" ? "landscape" : orientation,
        license: LICENSE_LABEL,
        author: artist || "The Metropolitan Museum of Art",
        page_url: optionalString(obj["objectURL"])
      });

      if (results.length >= limit) {
        break;
      }
    }
    return results;
  }
};
