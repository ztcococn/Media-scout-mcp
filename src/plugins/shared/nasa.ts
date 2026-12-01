import { asArray, isRecord, optionalString } from "../../utils.js";
import type { PluginRuntime } from "../types.js";

export const NASA_API = "https://images-api.nasa.gov/search";
export const NASA_LICENSE_LABEL =
  "Public Domain (NASA) — verify the copyright field for third-party content";
export const NASA_TIMEOUT_MS = 12000;

export function nasaItemData(item: Record<string, unknown>): Record<string, unknown> {
  const first = asArray(item["data"])[0];
  return isRecord(first) ? first : {};
}

export function nasaItemThumb(item: Record<string, unknown>): string | undefined {
  for (const link of asArray(item["links"])) {
    if (!isRecord(link)) {
      continue;
    }
    const href = optionalString(link["href"]);
    if (href && (href.endsWith(".jpg") || href.endsWith(".png"))) {
      return href;
    }
  }
  return undefined;
}

export async function searchNasaCatalog(
  ctx: PluginRuntime,
  query: string,
  mediaType: "image" | "video",
  limit: number
): Promise<Record<string, unknown>[]> {
  const data = await ctx.getJsonRecord(NASA_API, {
    params: {
      q: query,
      media_type: mediaType,
      page_size: Math.max(1, Math.min(limit, 100))
    },
    timeoutMs: NASA_TIMEOUT_MS
  });
  const collection = isRecord(data["collection"]) ? data["collection"] : {};
  return asArray(collection["items"]).filter(isRecord);
}
