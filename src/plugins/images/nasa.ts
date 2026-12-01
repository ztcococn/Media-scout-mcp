import type { ImageResult, ImageType, Orientation } from "../../models.js";
import { asString, optionalString } from "../../utils.js";
import {
  NASA_LICENSE_LABEL,
  nasaItemData,
  nasaItemThumb,
  searchNasaCatalog
} from "../shared/nasa.js";
import type { ImagePlugin, PluginRuntime } from "../types.js";

export const nasaImagePlugin: ImagePlugin = {
  id: "nasa",
  category: "images",
  isEnabled: (s) => s.enableNasa,
  disabledReason: "ENABLE_NASA=0",
  imageMode: "general",

  async searchImages(
    ctx: PluginRuntime,
    query: string,
    orientation: Orientation,
    _imageType: ImageType,
    limit: number
  ): Promise<ImageResult[]> {
    if (orientation !== "any") {
      ctx.warn("nasa: catalog carries no dimensions/durations — only available for orientation=any");
      return [];
    }
    const items = await searchNasaCatalog(ctx, query, "image", limit);
    const results: ImageResult[] = [];
    for (const item of items) {
      const data = nasaItemData(item);
      const nasaId = optionalString(data["nasa_id"]);
      if (!nasaId) {
        continue;
      }
      const encodedId = encodeURIComponent(nasaId);
      results.push({
        id: `nasa_${nasaId}`,
        source: "nasa",
        title: asString(data["title"]).trim() || `NASA image ${nasaId}`,
        url: `https://images-assets.nasa.gov/image/${encodedId}~orig.jpg`,
        thumbnail_url: nasaItemThumb(item),
        width: 0,
        height: 0,
        orientation: "unknown",
        license: NASA_LICENSE_LABEL,
        author: "NASA",
        page_url: `https://images.nasa.gov/details/${encodedId}`
      });
      if (results.length >= limit) {
        break;
      }
    }
    return results;
  }
};
