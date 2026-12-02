import type { ImageResult, ImageType, Orientation } from "../../models.js";
import { detectOrientation, matchesOrientation } from "../../models.js";
import { asArray, asString, isRecord, optionalString, toInt } from "../../utils.js";
import { KLIPY_API_ROOT, KLIPY_LICENSE_LABEL } from "../shared/constants.js";
import type { ImagePlugin, PluginRuntime } from "../types.js";

function pickGifVariant(item: Record<string, unknown>): {
  url: string;
  thumb: string;
  width: number;
  height: number;
} | null {
  const fileObj = isRecord(item["file"])
    ? item["file"]
    : isRecord(item["files"])
      ? item["files"]
      : null;
  if (!fileObj) {
    return null;
  }
  const tiers = ["hd", "md", "sm", "xs"];
  let bestObj: Record<string, unknown> | null = null;
  let thumbObj: Record<string, unknown> | null = null;
  for (const tier of tiers) {
    const t = fileObj[tier];
    if (isRecord(t) && isRecord(t["gif"]) && optionalString(t["gif"]["url"])) {
      if (!bestObj) {
        bestObj = t["gif"];
      }
      thumbObj = t["gif"];
    }
  }
  if (!bestObj) {
    const directGif = isRecord(fileObj["gif"]) ? fileObj["gif"] : null;
    if (directGif && optionalString(directGif["url"])) {
      bestObj = directGif;
      thumbObj = directGif;
    }
  }
  if (!bestObj) {
    return null;
  }
  const url = optionalString(bestObj["url"]);
  if (!url) {
    return null;
  }
  return {
    url,
    thumb: (thumbObj ? optionalString(thumbObj["url"]) : undefined) ?? url,
    width: toInt(bestObj["width"]),
    height: toInt(bestObj["height"])
  };
}

export const klipyImagePlugin: ImagePlugin = {
  id: "klipy",
  category: "images",
  aliases: ["klipy_gif", "gif", "tenor"],
  requiresKey: true,
  keyValue: (s) => s.klipyApiKey,
  isEnabled: (s) => Boolean(s.klipyApiKey),
  disabledReason: "KLIPY_API_KEY is not set (free key at klipy.com/developers)",
  imageMode: "gif_only",

  async searchImages(
    ctx: PluginRuntime,
    query: string,
    orientation: Orientation,
    _imageType: ImageType,
    limit: number
  ): Promise<ImageResult[]> {
    const fetchLimit = Math.max(8, Math.min(orientation === "any" ? limit : limit * 3, 50));
    const apiKey = encodeURIComponent(ctx.settings.klipyApiKey);
    const data = await ctx.getJsonRecord(`${KLIPY_API_ROOT}/${apiKey}/gifs/search`, {
      params: {
        q: query,
        per_page: fetchLimit,
        page: 1,
        rating: "g"
      },
      headers: { Accept: "application/json" }
    });

    const dataObj = isRecord(data["data"]) ? data["data"] : null;
    const rawList = dataObj ? asArray(dataObj["data"]) : asArray(data["results"]);

    const results: ImageResult[] = [];
    for (const raw of rawList) {
      if (!isRecord(raw)) {
        continue;
      }
      const picked = pickGifVariant(raw);
      if (!picked) {
        continue;
      }
      if (picked.width > 0 && picked.height > 0 && !matchesOrientation(picked.width, picked.height, orientation)) {
        continue;
      }
      const idText = asString(raw["id"]) || asString(raw["slug"]);
      const slug = asString(raw["slug"]).trim();
      const title = asString(raw["title"]).trim() || `KLIPY GIF ${idText}`;

      results.push({
        id: `klipy_${idText}`,
        source: "klipy",
        title,
        url: picked.url,
        thumbnail_url: picked.thumb,
        width: picked.width,
        height: picked.height,
        orientation:
          picked.width > 0 && picked.height > 0
            ? detectOrientation(picked.width, picked.height)
            : orientation === "any"
              ? "landscape"
              : orientation,
        license: KLIPY_LICENSE_LABEL,
        author: "KLIPY",
        page_url: slug ? `https://klipy.com/gifs/${slug}` : undefined
      });

      if (results.length >= limit) {
        break;
      }
    }
    return results;
  }
};
