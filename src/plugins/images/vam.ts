import type { ImageResult, ImageType, Orientation } from "../../models.js";
import { asArray, asString, isRecord, optionalString } from "../../utils.js";
import type { ImagePlugin, PluginRuntime } from "../types.js";

const API = "https://api.vam.ac.uk/v2/objects/search";
const LICENSE_LABEL =
  "Victoria and Albert Museum Open Access — high-res IIIF imagery for non-commercial & editorial use (check item rights)";

export const vamImagePlugin: ImagePlugin = {
  id: "vam",
  category: "images",
  aliases: ["victoria_albert", "va_museum"],
  isEnabled: (s) => s.enableVam,
  disabledReason: "ENABLE_VAM=0",
  imageMode: "general",

  async searchImages(
    ctx: PluginRuntime,
    query: string,
    orientation: Orientation,
    _imageType: ImageType,
    limit: number
  ): Promise<ImageResult[]> {
    const data = await ctx.getJsonRecord(API, {
      params: {
        q: query,
        images_exist: 1,
        page_size: Math.max(1, Math.min(limit, 30))
      },
      headers: { Accept: "application/json" }
    });

    const results: ImageResult[] = [];
    for (const raw of asArray(data["records"])) {
      if (!isRecord(raw)) {
        continue;
      }
      const images = isRecord(raw["_images"]) ? raw["_images"] : {};
      const iiifBase = optionalString(images["_iiif_image_base_url"]);
      const thumbFallback = optionalString(images["_primary_thumbnail"]);
      if (!iiifBase && !thumbFallback) {
        continue;
      }
      const normalizedBase = iiifBase ? iiifBase.replace(/\/+$/, "") : "";
      const fullUrl = normalizedBase
        ? `${normalizedBase}/full/!1600,1600/0/default.jpg`
        : (thumbFallback ?? "");
      const thumbUrl = normalizedBase
        ? `${normalizedBase}/full/!600,600/0/default.jpg`
        : (thumbFallback ?? fullUrl);

      const sysNum = asString(raw["systemNumber"]).trim();
      const title =
        asString(raw["_primaryTitle"]).trim() ||
        asString(raw["objectType"]).trim() ||
        `V&A object ${sysNum}`;
      const makerObj = isRecord(raw["_primaryMaker"]) ? raw["_primaryMaker"] : {};
      const maker = asString(makerObj["name"]).trim();

      results.push({
        id: `vam_${sysNum}`,
        source: "vam",
        title,
        url: fullUrl,
        thumbnail_url: thumbUrl,
        width: 0,
        height: 0,
        orientation: orientation === "any" ? "landscape" : orientation,
        license: LICENSE_LABEL,
        author: maker || "Victoria and Albert Museum, London",
        page_url: sysNum ? `https://collections.vam.ac.uk/item/${sysNum}/` : undefined
      });

      if (results.length >= limit) {
        break;
      }
    }
    return results;
  }
};
