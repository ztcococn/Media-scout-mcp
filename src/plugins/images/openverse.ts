import type { ImageResult, ImageType, Orientation } from "../../models.js";
import { detectOrientation, matchesOrientation } from "../../models.js";
import { asArray, asString, isRecord, optionalString, toInt } from "../../utils.js";
import { OPENVERSE_API, openverseHeaders, openverseLicenseLabel } from "../shared/openverse.js";
import type { ImagePlugin, PluginRuntime } from "../types.js";

export const openverseImagePlugin: ImagePlugin = {
  id: "openverse",
  category: "images",
  aliases: ["creative_commons", "cc"],
  requiresKey: true,
  keyValue: (s) => s.openverseApiKey,
  isEnabled: () => true,
  disabledReason:
    "OPENVERSE_API_KEY is not set — audio is keyless; the IMAGE tier is gated (anonymous: 5 req/hour), set the free key or ENABLE_OPENVERSE=1",
  imageMode: "general",
  openverseImageGate: true,

  async searchImages(
    ctx: PluginRuntime,
    query: string,
    orientation: Orientation,
    _imageType: ImageType,
    limit: number
  ): Promise<ImageResult[]> {
    const params: Record<string, string | number> = {
      q: query,
      page_size: Math.max(1, Math.min(limit, 20)),
      license_type: "commercial"
    };
    const data = await ctx.getJsonRecord(`${OPENVERSE_API}/images/`, {
      params,
      headers: openverseHeaders(ctx.settings.openverseApiKey)
    });

    const results: ImageResult[] = [];
    for (const rawItem of asArray(data["results"])) {
      if (!isRecord(rawItem)) {
        continue;
      }
      const url = optionalString(rawItem["url"]);
      if (!url) {
        continue;
      }
      const width = toInt(rawItem["width"]);
      const height = toInt(rawItem["height"]);
      if (!matchesOrientation(width, height, orientation)) {
        continue;
      }
      const creator = asString(rawItem["creator"]).trim();
      const providerName = asString(rawItem["provider"]) || "openverse";
      const idStr = asString(rawItem["id"]);
      const title = asString(rawItem["title"]).trim();

      results.push({
        id: `openverse_${idStr.slice(0, 12)}`,
        source: "openverse",
        title: title || `Openverse image ${idStr.slice(0, 8)}`,
        url,
        thumbnail_url: optionalString(rawItem["thumbnail"]) ?? url,
        width,
        height,
        orientation: detectOrientation(width, height),
        license: openverseLicenseLabel(rawItem),
        author: creator ? `${creator} (${providerName})` : providerName,
        page_url: optionalString(rawItem["foreign_landing_url"])
      });
    }
    return results;
  }
};
