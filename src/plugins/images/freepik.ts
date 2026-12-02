import type { ImageResult, ImageType, Orientation } from "../../models.js";
import { detectOrientation, matchesOrientation } from "../../models.js";
import { asArray, asString, isRecord, optionalString, toInt } from "../../utils.js";
import { FREEPIK_API_ROOT, freepikHeaders, FREEPIK_LICENSE_LABEL } from "../shared/constants.js";
import type { ImagePlugin, PluginRuntime } from "../types.js";

function parseSize(raw: unknown): { width: number; height: number } {
  if (typeof raw !== "string") {
    return { width: 0, height: 0 };
  }
  const match = raw.match(/(\d+)\s*[xX×]\s*(\d+)/);
  if (!match) {
    return { width: 0, height: 0 };
  }
  return { width: toInt(match[1]), height: toInt(match[2]) };
}

export const freepikImagePlugin: ImagePlugin = {
  id: "freepik",
  category: "images",
  aliases: ["magnific"],
  requiresKey: true,
  paid: true,
  keyValue: (s) => s.freepikApiKey,
  isEnabled: (s) => Boolean(s.freepikApiKey),
  disabledReason: "FREEPIK_API_KEY is not set (pay-as-you-go API at freepik.com/api)",
  imageMode: "general",

  async searchImages(
    ctx: PluginRuntime,
    query: string,
    orientation: Orientation,
    imageType: ImageType,
    limit: number
  ): Promise<ImageResult[]> {
    const params: Record<string, string | number> = {
      term: query,
      limit: Math.max(1, Math.min(limit, 50)),
      page: 1
    };
    if (orientation === "landscape") {
      params["filters[orientation][landscape]"] = 1;
    } else if (orientation === "portrait") {
      params["filters[orientation][portrait]"] = 1;
    } else if (orientation === "square") {
      params["filters[orientation][square]"] = 1;
    }
    if (imageType === "photo") {
      params["filters[content_type][photo]"] = 1;
    } else if (imageType === "illustration") {
      params["filters[content_type][vector]"] = 1;
    }

    const data = await ctx.getJsonRecord(`${FREEPIK_API_ROOT}/resources`, {
      params,
      headers: freepikHeaders(ctx.settings.freepikApiKey)
    });

    const results: ImageResult[] = [];
    for (const raw of asArray(data["data"])) {
      if (!isRecord(raw)) {
        continue;
      }
      const imageObj = isRecord(raw["image"]) ? raw["image"] : {};
      const sourceObj = isRecord(imageObj["source"]) ? imageObj["source"] : {};
      const url = optionalString(sourceObj["url"]);
      if (!url) {
        continue;
      }
      const { width, height } = parseSize(sourceObj["size"]);
      if (width > 0 && height > 0 && !matchesOrientation(width, height, orientation)) {
        continue;
      }
      const authorObj = isRecord(raw["author"]) ? raw["author"] : {};
      const authorName = asString(authorObj["name"]).trim();
      const idText = asString(raw["id"]);
      const title = asString(raw["title"]).trim();

      results.push({
        id: `freepik_${idText}`,
        source: "freepik",
        title: title || `Freepik asset ${idText}`,
        url,
        thumbnail_url: url,
        width,
        height,
        orientation: width > 0 && height > 0 ? detectOrientation(width, height) : orientation === "any" ? "landscape" : orientation,
        license: FREEPIK_LICENSE_LABEL,
        author: authorName ? `${authorName} (Freepik)` : "",
        page_url: optionalString(raw["url"])
      });
    }
    return results;
  }
};
