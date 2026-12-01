import type { ImageResult, ImageType, Orientation } from "../../models.js";
import { detectOrientation, matchesOrientation } from "../../models.js";
import { asArray, asString, isRecord, optionalString, toInt } from "../../utils.js";
import type { ImagePlugin, PluginRuntime } from "../types.js";

const API = "https://api.unsplash.com";
const LICENSE_LABEL = "Unsplash License — free for commercial use, no attribution required";

export const unsplashImagePlugin: ImagePlugin = {
  id: "unsplash",
  category: "images",
  requiresKey: true,
  keyValue: (s) => s.unsplashAccessKey,
  isEnabled: (s) => Boolean(s.unsplashAccessKey),
  disabledReason: "UNSPLASH_ACCESS_KEY is not set (free key at unsplash.com/developers)",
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
      per_page: Math.max(1, Math.min(limit, 30))
    };
    if (orientation === "landscape" || orientation === "portrait" || orientation === "square") {
      params["orientation"] = orientation;
    }

    const data = await ctx.getJsonRecord(`${API}/search/photos`, {
      params,
      headers: {
        Authorization: `Client-ID ${ctx.settings.unsplashAccessKey}`,
        Accept: "application/json"
      }
    });

    const results: ImageResult[] = [];
    for (const rawPhoto of asArray(data["results"])) {
      if (!isRecord(rawPhoto)) {
        continue;
      }
      const urls = isRecord(rawPhoto["urls"]) ? rawPhoto["urls"] : {};
      const url = optionalString(urls["raw"]) ?? optionalString(urls["full"]);
      if (!url) {
        continue;
      }
      const width = toInt(rawPhoto["width"]);
      const height = toInt(rawPhoto["height"]);
      if (!matchesOrientation(width, height, orientation)) {
        continue;
      }
      const description =
        asString(rawPhoto["description"]).trim() || asString(rawPhoto["alt_description"]).trim();
      const userObj = isRecord(rawPhoto["user"]) ? rawPhoto["user"] : {};
      const user = asString(userObj["name"]).trim();
      const linksObj = isRecord(rawPhoto["links"]) ? rawPhoto["links"] : {};
      const idText = asString(rawPhoto["id"]);

      results.push({
        id: `unsplash_${idText}`,
        source: "unsplash",
        title: description || (user ? `Photo by ${user}` : `Unsplash photo ${idText}`),
        url,
        thumbnail_url: optionalString(urls["small"]) ?? optionalString(urls["thumb"]) ?? url,
        width,
        height,
        orientation: detectOrientation(width, height),
        license: LICENSE_LABEL,
        author: user ? `${user} (Unsplash)` : "(Unsplash)",
        page_url: optionalString(linksObj["html"])
      });
    }
    return results;
  }
};
