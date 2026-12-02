import type { ImageResult, ImageType, Orientation } from "../../models.js";
import { detectOrientation, matchesOrientation } from "../../models.js";
import { asArray, asString, isRecord, optionalString, toInt } from "../../utils.js";
import {
  SHUTTERSTOCK_API_ROOT,
  shutterstockHeaders,
  SHUTTERSTOCK_LICENSE_LABEL
} from "../shared/constants.js";
import type { ImagePlugin, PluginRuntime } from "../types.js";

export const shutterstockImagePlugin: ImagePlugin = {
  id: "shutterstock",
  category: "images",
  aliases: ["sstk"],
  requiresKey: true,
  paid: true,
  keyValue: (s) => s.shutterstockApiToken,
  isEnabled: (s) => Boolean(s.shutterstockApiToken),
  disabledReason: "SHUTTERSTOCK_API_TOKEN is not set (commercial API at shutterstock.com/developers)",
  imageMode: "general",

  async searchImages(
    ctx: PluginRuntime,
    query: string,
    orientation: Orientation,
    imageType: ImageType,
    limit: number
  ): Promise<ImageResult[]> {
    const params: Record<string, string | number> = {
      query,
      per_page: Math.max(1, Math.min(limit, 50)),
      page: 1
    };
    if (orientation === "landscape") {
      params["orientation"] = "horizontal";
    } else if (orientation === "portrait") {
      params["orientation"] = "vertical";
    }
    if (imageType === "photo") {
      params["image_type"] = "photo";
    } else if (imageType === "illustration") {
      params["image_type"] = "illustration";
    }

    const data = await ctx.getJsonRecord(`${SHUTTERSTOCK_API_ROOT}/images/search`, {
      params,
      headers: shutterstockHeaders(ctx.settings.shutterstockApiToken)
    });

    const results: ImageResult[] = [];
    for (const raw of asArray(data["data"])) {
      if (!isRecord(raw)) {
        continue;
      }
      const assets = isRecord(raw["assets"]) ? raw["assets"] : {};
      const primary =
        (isRecord(assets["preview_1500"]) ? assets["preview_1500"] : undefined) ??
        (isRecord(assets["preview_1000"]) ? assets["preview_1000"] : undefined) ??
        (isRecord(assets["huge_thumb"]) ? assets["huge_thumb"] : undefined) ??
        (isRecord(assets["preview"]) ? assets["preview"] : undefined);
      const thumbObj = isRecord(assets["large_thumb"]) ? assets["large_thumb"] : primary;
      const url = primary ? optionalString(primary["url"]) : undefined;
      if (!url) {
        continue;
      }
      const width = primary ? toInt(primary["width"]) : 0;
      const height = primary ? toInt(primary["height"]) : 0;
      if (width > 0 && height > 0 && !matchesOrientation(width, height, orientation)) {
        continue;
      }
      const idText = asString(raw["id"]);
      const desc = asString(raw["description"]).trim();

      results.push({
        id: `shutterstock_${idText}`,
        source: "shutterstock",
        title: desc || `Shutterstock image ${idText}`,
        url,
        thumbnail_url: (thumbObj ? optionalString(thumbObj["url"]) : undefined) ?? url,
        width,
        height,
        orientation: width > 0 && height > 0 ? detectOrientation(width, height) : orientation === "any" ? "landscape" : orientation,
        license: SHUTTERSTOCK_LICENSE_LABEL,
        author: "Shutterstock Contributor",
        page_url: idText ? `https://www.shutterstock.com/image/${idText}` : undefined
      });
    }
    return results;
  }
};
