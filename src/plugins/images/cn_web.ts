import type { DetectedOrientation, ImageResult, ImageType, Orientation } from "../../models.js";
import { detectOrientation, matchesOrientation } from "../../models.js";
import {
  asArray,
  asString,
  decodeHtmlEntities,
  dedupeByUrl,
  domainOf,
  interleaveResults,
  isRecord,
  optionalString,
  shortHash,
  stripHtml,
  toInt
} from "../../utils.js";
import type { ImagePlugin, PluginRuntime } from "../types.js";

const LICENSE_LABEL = "web_search_non_commercial";
const ENGINE_TIMEOUT_MS = 10000;

const BROWSER_HEADERS: Record<string, string> = {
  "User-Agent":
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
  "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8"
};

const BING_ASPECT: Partial<Record<Orientation, string>> = {
  landscape: "+filterui:aspect-wide",
  portrait: "+filterui:aspect-tall",
  square: "+filterui:aspect-square"
};

const BING_TYPE: Partial<Record<ImageType, string>> = {
  photo: "+filterui:photo-photo",
  illustration: "+filterui:photo-illustration"
};

const BING_TAG_RE = /<a\b[^>]*class="iusc"[^>]*>/gi;
const STYLE_RE = /height\s*:\s*(\d+)\s*px\s*;\s*width\s*:\s*(\d+)\s*px/i;

function resultId(url: string): string {
  return `cn_web_${shortHash(url)}`;
}

function isHttpUrl(url: string | undefined): url is string {
  return typeof url === "string" && (url.startsWith("http://") || url.startsWith("https://"));
}

function bestBaiduUrl(entry: Record<string, unknown>): string | undefined {
  for (const rep of asArray(entry["replaceUrl"])) {
    if (!isRecord(rep)) {
      continue;
    }
    for (const key of ["objURL", "ObjURL"]) {
      const value = optionalString(rep[key]);
      if (isHttpUrl(value)) {
        return value;
      }
    }
  }
  for (const key of ["middleURL", "hoverURL", "mouseURL", "thumbURL"]) {
    const value = optionalString(entry[key]);
    if (isHttpUrl(value)) {
      return value;
    }
  }
  return undefined;
}

async function searchBing(
  ctx: PluginRuntime,
  query: string,
  orientation: Orientation,
  imageType: ImageType,
  want: number
): Promise<ImageResult[]> {
  const params: Record<string, string | number> = {
    q: query,
    first: 1,
    count: 35,
    mkt: "zh-CN",
    mmasync: 1,
    adlt: "moderate"
  };
  const filters: string[] = [];
  const aspectFilter = BING_ASPECT[orientation];
  if (aspectFilter) {
    filters.push(aspectFilter);
  }
  const typeFilter = BING_TYPE[imageType];
  if (typeFilter) {
    filters.push(typeFilter);
  }
  if (filters.length > 0) {
    params["qft"] = filters.join("");
  }

  const htmlText = await ctx.http.getText("https://cn.bing.com/images/async", {
    params,
    headers: BROWSER_HEADERS,
    timeoutMs: ENGINE_TIMEOUT_MS
  });

  const items: ImageResult[] = [];
  const tagRe = new RegExp(BING_TAG_RE.source, BING_TAG_RE.flags);
  let tagMatch: RegExpExecArray | null;
  while ((tagMatch = tagRe.exec(htmlText)) !== null) {
    const tag = tagMatch[0];
    const attrMatch = /m="([^"]+)"/.exec(tag) ?? /m='([^']+)'/.exec(tag);
    const rawJson = attrMatch?.[1];
    if (!rawJson) {
      continue;
    }
    let payloadUnknown: unknown;
    try {
      payloadUnknown = JSON.parse(decodeHtmlEntities(rawJson)) as unknown;
    } catch {
      continue;
    }
    if (!isRecord(payloadUnknown)) {
      continue;
    }
    const murl = optionalString(payloadUnknown["murl"]);
    if (!isHttpUrl(murl)) {
      continue;
    }
    const width = toInt(payloadUnknown["w"]);
    const height = toInt(payloadUnknown["h"]);
    let orientationVal: DetectedOrientation = detectOrientation(width, height);
    if (orientationVal === "unknown") {
      const styleMatch = STYLE_RE.exec(tag);
      if (styleMatch?.[1] && styleMatch[2]) {
        const th = Number.parseInt(styleMatch[1], 10);
        const tw = Number.parseInt(styleMatch[2], 10);
        if (tw > 0 && th > 0) {
          const ratio = tw / th;
          orientationVal = ratio >= 1.05 ? "landscape" : ratio <= 0.95 ? "portrait" : "square";
        }
      } else if (orientation !== "any") {
        continue;
      }
    }
    if (orientation !== "any" && orientationVal !== "unknown" && orientationVal !== orientation) {
      continue;
    }
    const title = stripHtml(asString(payloadUnknown["t"] ?? payloadUnknown["desc"]));
    items.push({
      id: resultId(murl),
      source: "cn_web",
      sub_source: "bing_cn",
      title: title || domainOf(murl),
      url: murl,
      thumbnail_url: optionalString(payloadUnknown["turl"]) ?? murl,
      width,
      height,
      orientation: orientationVal,
      license: LICENSE_LABEL,
      author: title || domainOf(murl),
      page_url: optionalString(payloadUnknown["purl"])
    });
  }
  return dedupeByUrl(items).slice(0, want);
}

async function searchBaidu(
  ctx: PluginRuntime,
  query: string,
  orientation: Orientation,
  want: number
): Promise<ImageResult[]> {
  const raw = await ctx.http.getJson("https://image.baidu.com/search/acjson", {
    params: {
      tn: "resultjson_com",
      ipn: "rj",
      ct: "201326592",
      fp: "result",
      word: query,
      queryWord: query,
      cl: "2",
      lm: "-1",
      ie: "utf-8",
      oe: "utf-8",
      face: "0",
      istype: "2",
      nc: "1",
      pn: 0,
      rn: Math.min(30, Math.max(want, 10)),
      gsm: "0"
    },
    headers: { ...BROWSER_HEADERS, Referer: "https://image.baidu.com/" },
    timeoutMs: ENGINE_TIMEOUT_MS
  });
  if (!isRecord(raw)) {
    throw new Error("non-object JSON response");
  }
  if (raw["antiFlag"]) {
    throw new Error(`blocked by anti-spider: ${asString(raw["message"]) || "forbidden"}`);
  }

  const items: ImageResult[] = [];
  for (const entry of asArray(raw["data"])) {
    if (!isRecord(entry)) {
      continue;
    }
    const url = bestBaiduUrl(entry);
    if (!url) {
      continue;
    }
    const width = toInt(entry["width"]);
    const height = toInt(entry["height"]);
    if (!matchesOrientation(width, height, orientation)) {
      continue;
    }
    const title = stripHtml(asString(entry["fromPageTitle"] ?? entry["title"]));
    items.push({
      id: resultId(url),
      source: "cn_web",
      sub_source: "baidu",
      title: title || domainOf(url),
      url,
      thumbnail_url: optionalString(entry["thumbURL"]) ?? optionalString(entry["middleURL"]) ?? url,
      width,
      height,
      orientation: detectOrientation(width, height),
      license: LICENSE_LABEL,
      author: title || domainOf(url),
      page_url: optionalString(entry["fromURL"]) ?? optionalString(entry["fromUrl"])
    });
  }
  return dedupeByUrl(items).slice(0, want);
}

async function searchSogou(
  ctx: PluginRuntime,
  query: string,
  orientation: Orientation,
  want: number
): Promise<ImageResult[]> {
  const raw = await ctx.http.getJson("https://pic.sogou.com/napi/pc/searchList", {
    params: {
      mode: "1",
      start: 0,
      xml_len: Math.min(48, Math.max(want, 12)),
      query
    },
    headers: {
      ...BROWSER_HEADERS,
      Referer: "https://pic.sogou.com/",
      "X-Requested-With": "XMLHttpRequest"
    },
    timeoutMs: ENGINE_TIMEOUT_MS
  });
  if (!isRecord(raw)) {
    throw new Error("non-object JSON response");
  }
  const status = raw["status"];
  if (status !== undefined && status !== null && status !== 0) {
    throw new Error(`forbidden: ${asString(raw["info"] ?? status)}`);
  }

  const dataObj = isRecord(raw["data"]) ? raw["data"] : {};
  const items: ImageResult[] = [];
  for (const item of asArray(dataObj["items"])) {
    if (!isRecord(item)) {
      continue;
    }
    let url =
      optionalString(item["oriPicUrl"]) ??
      optionalString(item["picUrl"]) ??
      optionalString(item["picUrlPath"]);
    if (url && url.startsWith("/")) {
      url = `https://pic.sogou.com${url}`;
    }
    if (!isHttpUrl(url)) {
      continue;
    }
    const width = toInt(item["width"]);
    const height = toInt(item["height"]);
    if (!matchesOrientation(width, height, orientation)) {
      continue;
    }
    const title = stripHtml(asString(item["title"]));
    const author = stripHtml(asString(item["author_name"] ?? item["authorName"]));
    items.push({
      id: resultId(url),
      source: "cn_web",
      sub_source: "sogou",
      title: title || domainOf(url),
      url,
      thumbnail_url:
        optionalString(item["thumbImageUrl"]) ?? optionalString(item["thumbUrl"]) ?? url,
      width,
      height,
      orientation: detectOrientation(width, height),
      license: LICENSE_LABEL,
      author: author || title || domainOf(url),
      page_url: optionalString(item["pageUrl"]) ?? optionalString(item["page_url"])
    });
  }
  return dedupeByUrl(items).slice(0, want);
}

async function searchSo360(
  ctx: PluginRuntime,
  query: string,
  orientation: Orientation,
  want: number
): Promise<ImageResult[]> {
  const raw = await ctx.http.getJson("https://image.so.com/j", {
    params: {
      q: query,
      src: "srp",
      pn: Math.min(30, Math.max(want, 10)),
      sn: 0
    },
    headers: { ...BROWSER_HEADERS, Referer: "https://image.so.com/" },
    timeoutMs: ENGINE_TIMEOUT_MS
  });
  if (!isRecord(raw)) {
    throw new Error("non-object JSON response");
  }

  const items: ImageResult[] = [];
  for (const item of asArray(raw["list"])) {
    if (!isRecord(item)) {
      continue;
    }
    const url = optionalString(item["img"]) ?? optionalString(item["link"]);
    if (!isHttpUrl(url)) {
      continue;
    }
    const width = toInt(item["width"]);
    const height = toInt(item["height"]);
    if (!matchesOrientation(width, height, orientation)) {
      continue;
    }
    const title = stripHtml(asString(item["title"] ?? item["litetitle"]));
    items.push({
      id: resultId(url),
      source: "cn_web",
      sub_source: "so_360",
      title: title || domainOf(url),
      url,
      thumbnail_url: optionalString(item["thumb"]) ?? optionalString(item["thumb_bak"]) ?? url,
      width,
      height,
      orientation: detectOrientation(width, height),
      license: LICENSE_LABEL,
      author: title || domainOf(url)
    });
  }
  return dedupeByUrl(items).slice(0, want);
}

export const cnWebImagePlugin: ImagePlugin = {
  id: "cn_web",
  category: "images",
  aliases: ["cn_search", "cn", "china", "bing_cn", "web_search"],
  isEnabled: (s) => s.enableCnSearch,
  disabledReason: "ENABLE_CN_SEARCH=0",
  imageMode: "general",

  async searchImages(
    ctx: PluginRuntime,
    query: string,
    orientation: Orientation,
    imageType: ImageType,
    limit: number
  ): Promise<ImageResult[]> {
    const want = Math.max(4, Math.min(limit * 2, 40));
    const engines: Array<{ name: string; run: () => Promise<ImageResult[]> }> =
      imageType === "illustration"
        ? [{ name: "bing", run: () => searchBing(ctx, query, orientation, imageType, want) }]
        : [
            { name: "bing", run: () => searchBing(ctx, query, orientation, imageType, want) },
            { name: "baidu", run: () => searchBaidu(ctx, query, orientation, want) },
            { name: "sogou", run: () => searchSogou(ctx, query, orientation, want) },
            { name: "so360", run: () => searchSo360(ctx, query, orientation, want) }
          ];

    const settled = await Promise.allSettled(engines.map((e) => e.run()));
    const ok: ImageResult[][] = [];
    const engineErrors: string[] = [];

    for (let i = 0; i < engines.length; i++) {
      const engine = engines[i];
      const outcome = settled[i];
      if (!engine || !outcome) {
        continue;
      }
      if (outcome.status === "rejected") {
        const msg =
          outcome.reason instanceof Error
            ? `${outcome.reason.name}: ${outcome.reason.message}`
            : String(outcome.reason);
        engineErrors.push(`cn_web/${engine.name}: ${msg}`.slice(0, 200));
      } else if (outcome.value.length > 0) {
        ok.push(outcome.value);
      }
    }

    if (ok.length === 0 && engineErrors.length > 0) {
      for (const msg of engineErrors) {
        ctx.warn(msg);
      }
      throw new Error(engineErrors.join("; "));
    }
    return interleaveResults(ok, limit);
  }
};
