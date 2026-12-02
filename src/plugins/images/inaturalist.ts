import type { ImageResult, ImageType, Orientation } from "../../models.js";
import { detectOrientation, matchesOrientation } from "../../models.js";
import { asArray, asString, isRecord, optionalString, toInt } from "../../utils.js";
import type { ImagePlugin, PluginRuntime } from "../types.js";

const API = "https://api.inaturalist.org/v1/observations";

function upgradePhotoUrl(squareUrl: string, size: "large" | "medium"): string {
  return squareUrl.replace(/\/square(\.[a-zA-Z0-9]+)(\?.*)?$/, `/${size}$1$2`);
}

export const inaturalistImagePlugin: ImagePlugin = {
  id: "inaturalist",
  category: "images",
  aliases: ["inat", "wildlife"],
  isEnabled: (s) => s.enableInaturalist,
  disabledReason: "ENABLE_INATURALIST=0",
  imageMode: "photography_only",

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
        photos: "true",
        photo_license: "cc0,cc-by",
        per_page: Math.max(1, Math.min(fetchLimit, 30)),
        order_by: "votes"
      },
      headers: { Accept: "application/json" }
    });

    const results: ImageResult[] = [];
    for (const obs of asArray(data["results"])) {
      if (!isRecord(obs)) {
        continue;
      }
      const photos = asArray(obs["photos"]).filter(isRecord);
      const photo = photos[0];
      if (!photo) {
        continue;
      }
      const rawUrl = optionalString(photo["url"]);
      if (!rawUrl) {
        continue;
      }
      const dims = isRecord(photo["original_dimensions"]) ? photo["original_dimensions"] : {};
      const width = toInt(dims["width"]);
      const height = toInt(dims["height"]);
      if (width > 0 && height > 0 && !matchesOrientation(width, height, orientation)) {
        continue;
      }

      const obsId = asString(obs["id"]);
      const species = asString(obs["species_guess"]).trim() || asString(obs["taxon_geoprivacy"]).trim();
      const userObj = isRecord(obs["user"]) ? obs["user"] : {};
      const author = asString(userObj["name"]).trim() || asString(userObj["login"]).trim();
      const licenseCode = asString(photo["license_code"]).trim().toUpperCase() || "CC-BY";

      results.push({
        id: `inat_${obsId}`,
        source: "inaturalist",
        title: species || `iNaturalist observation #${obsId}`,
        url: upgradePhotoUrl(rawUrl, "large"),
        thumbnail_url: upgradePhotoUrl(rawUrl, "medium"),
        width,
        height,
        orientation:
          width > 0 && height > 0
            ? detectOrientation(width, height)
            : orientation === "any"
              ? "landscape"
              : orientation,
        license: `${licenseCode} (iNaturalist — commercial use allowed; credit observer for CC-BY)`,
        author: author ? `${author} (iNaturalist)` : "iNaturalist Observer",
        page_url: optionalString(obs["uri"])
      });

      if (results.length >= limit) {
        break;
      }
    }
    return results;
  }
};
