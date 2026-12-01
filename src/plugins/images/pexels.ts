import type { ImageResult, ImageType, Orientation } from "../../models.js";
import { detectOrientation, matchesOrientation } from "../../models.js";
import { asArray, asString, isRecord, optionalString, toInt } from "../../utils.js";
import { PEXELS_API_ROOT, pexelsHeaders, PEXELS_LICENSE_LABEL } from "../shared/constants.js";
import type { ImagePlugin, PluginRuntime } from "../types.js";

export const pexelsImagePlugin: ImagePlugin = {
  id: "pexels",
  category: "images",
  requiresKey: true,
  keyValue: (s) => s.pexelsApiKey,
  isEnabled: (s) => Boolean(s.pexelsApiKey),
  disabledReason: "PEXELS_API_KEY is not set",
  imageMode: "photography_only",

  async searchImages(
    ctx: PluginRuntime,
    query: string,
    orientation: Orientation,
    _imageType: ImageType,
    limit: number
  ): Promise<ImageResult[]> {
    const params: Record<string, string | number> = {
      query,
      per_page: Math.max(1, Math.min(limit, 80)),
      page: 1
    };
    if (orientation === "landscape" || orientation === "portrait" || orientation === "square") {
      params["orientation"] = orientation;
    }

    const data = await ctx.getJsonRecord(`${PEXELS_API_ROOT}/v1/search`, {
      params,
      headers: pexelsHeaders(ctx.settings.pexelsApiKey)
    });

    const results: ImageResult[] = [];
    for (const rawPhoto of asArray(data["photos"])) {
      if (!isRecord(rawPhoto)) {
        continue;
      }
      const src = isRecord(rawPhoto["src"]) ? rawPhoto["src"] : {};
      const url = optionalString(src["original"]) ?? optionalString(src["large2x"]);
      if (!url) {
        continue;
      }
      const width = toInt(rawPhoto["width"]);
      const height = toInt(rawPhoto["height"]);
      if (!matchesOrientation(width, height, orientation)) {
        continue;
      }
      const photographer = asString(rawPhoto["photographer"]).trim();
      const alt = asString(rawPhoto["alt"]).trim();
      const idText = asString(rawPhoto["id"]);

      results.push({
        id: `pexels_${idText}`,
        source: "pexels",
        title: alt || (photographer ? `Photo by ${photographer}` : `Pexels photo ${idText}`),
        url,
        thumbnail_url: optionalString(src["medium"]) ?? optionalString(src["small"]) ?? url,
        width,
        height,
        orientation: detectOrientation(width, height),
        license: PEXELS_LICENSE_LABEL,
        author: photographer ? `${photographer} (Pexels)` : "",
        page_url: optionalString(rawPhoto["url"])
      });
    }
    return results;
  }
};
