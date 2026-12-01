import type { ImageResult, ImageType, Orientation } from "../../models.js";
import { asArray, isRecord, optionalString, TTLCache } from "../../utils.js";
import type { ImagePlugin, PluginRuntime } from "../types.js";

const API = "https://api.iconify.design";
const ICONIFY_TIMEOUT_MS = 10000;

const KNOWN_SET_LICENSES: Record<string, string> = {
  mdi: "Apache 2.0",
  tabler: "MIT",
  lucide: "ISC (Lucide)",
  heroicons: "MIT",
  bootstrap: "MIT",
  octicons: "MIT",
  "simple-icons": "CC0",
  ionicons: "MIT",
  ri: "Apache 2.0 (Remix Icon)",
  "css.gg": "MIT",
  iconoir: "MIT",
  bx: "MIT (Boxicons)",
  "fa6-solid": "CC BY 4.0 (Font Awesome Free — attribution required)",
  "fa-solid": "CC BY 4.0 (Font Awesome Free — attribution required)",
  icons8: "Icons8 free tier — attribution required"
};

const ISOLATE_SEARCH_CACHE = new TTLCache<string[]>(600);
const ISOLATE_LICENSE_CACHE = new TTLCache<Record<string, string>>(600);

export function clearIconifyCache(): void {
  ISOLATE_SEARCH_CACHE.clear();
  ISOLATE_LICENSE_CACHE.clear();
}

async function lookupSetLicenses(
  ctx: PluginRuntime,
  iconNames: readonly string[]
): Promise<Record<string, string>> {
  const prefixes = Array.from(
    new Set(
      iconNames
        .map((n) => {
          const sep = n.indexOf(":");
          return sep > 0 ? n.slice(0, sep) : "";
        })
        .filter((p) => p.length > 0)
    )
  ).sort();

  if (prefixes.length === 0) {
    return {};
  }

  const cacheKey = `sets:${prefixes.join(",")}`;
  const cached = ISOLATE_LICENSE_CACHE.get(cacheKey);
  if (cached !== undefined) {
    return cached;
  }

  const licenses: Record<string, string> = {};
  try {
    const data = await ctx.getJsonRecord(`${API}/collections`, {
      params: { prefixes: prefixes.join(",") },
      timeoutMs: ICONIFY_TIMEOUT_MS
    });
    const collections = isRecord(data["collections"]) ? data["collections"] : {};
    for (const [prefix, info] of Object.entries(collections)) {
      if (!isRecord(info)) {
        continue;
      }
      const licenseInfo = isRecord(info["license"]) ? info["license"] : {};
      const label = optionalString(licenseInfo["spdx"]) ?? optionalString(licenseInfo["title"]);
      if (label) {
        licenses[prefix] = label;
      }
    }
  } catch (err: unknown) {
    const errName = err instanceof Error ? err.name : "Error";
    ctx.warn(`iconify: set-license lookup failed: ${errName}`.slice(0, 120));
  }

  ISOLATE_LICENSE_CACHE.set(cacheKey, licenses);
  return licenses;
}

export const iconifyImagePlugin: ImagePlugin = {
  id: "iconify",
  category: "images",
  aliases: ["icons", "icon"],
  isEnabled: (s) => s.enableIconify,
  disabledReason: "ENABLE_ICONIFY=0",
  imageMode: "icon_only",

  async searchImages(
    ctx: PluginRuntime,
    query: string,
    orientation: Orientation,
    imageType: ImageType,
    limit: number
  ): Promise<ImageResult[]> {
    if (imageType !== "icon") {
      return [];
    }
    if (orientation !== "any" && orientation !== "square") {
      ctx.warn("iconify: icons are square — only orientation=any|square is supported");
      return [];
    }
    const cleanQuery = query.trim();
    if (!cleanQuery) {
      return [];
    }

    const cacheKey = `search:${cleanQuery.toLowerCase()}:${limit}`;
    let iconNames = ISOLATE_SEARCH_CACHE.get(cacheKey);
    if (iconNames === undefined) {
      const data = await ctx.getJsonRecord(`${API}/search`, {
        params: { query: cleanQuery, limit: Math.max(1, Math.min(limit, 64)) },
        timeoutMs: ICONIFY_TIMEOUT_MS
      });
      iconNames = asArray(data["icons"]).filter((n): n is string => typeof n === "string");
      ISOLATE_SEARCH_CACHE.set(cacheKey, iconNames);
    }

    if (iconNames.length === 0) {
      return [];
    }

    const licenses = await lookupSetLicenses(ctx, iconNames);
    const results: ImageResult[] = [];
    for (const fullName of iconNames.slice(0, limit)) {
      const sep = fullName.indexOf(":");
      if (sep <= 0 || sep >= fullName.length - 1) {
        continue;
      }
      const prefix = fullName.slice(0, sep);
      const name = fullName.slice(sep + 1);
      const licenseLabel =
        licenses[prefix] ?? KNOWN_SET_LICENSES[prefix] ?? "See icon-set license (Iconify)";
      results.push({
        id: `iconify_${fullName.replace(/:/g, "_")}`,
        source: "iconify",
        title: name.replace(/-/g, " ").trim() || fullName,
        url: `${API}/${prefix}/${name}.svg?height=512`,
        thumbnail_url: `${API}/${prefix}/${name}.svg?height=64`,
        width: 0,
        height: 0,
        orientation: "square",
        license: licenseLabel,
        author: `${prefix} (Iconify)`,
        page_url: `https://icon-sets.iconify.design/${prefix}/${name}/`
      });
    }
    return results;
  }
};
