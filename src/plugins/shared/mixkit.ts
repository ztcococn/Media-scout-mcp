import { stripHtml, TTLCache } from "../../utils.js";
import type { PluginRuntime } from "../types.js";

export const MIXKIT_LICENSE_LABEL = "Mixkit License — free for commercial use, no attribution required";
const MIXKIT_TIMEOUT_MS = 10000;

const BROWSER_HEADERS: Record<string, string> = {
  "User-Agent":
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml"
};

const ISOLATE_PAGE_CACHE = new TTLCache<string>(600);

export function clearMixkitCache(): void {
  ISOLATE_PAGE_CACHE.clear();
}

export function slugifyMixkitQuery(query: string): string {
  return query
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function mixkitTitleFromSlug(slug: string): string {
  const clean = stripHtml(slug.replace(/-/g, " ").trim());
  if (!clean) {
    return "";
  }
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

export function uniqueMixkitLinks(
  htmlText: string,
  linkRe: RegExp
): Array<{ slug: string; id: string }> {
  const seen = new Set<string>();
  const ordered: Array<{ slug: string; id: string }> = [];
  const re = new RegExp(linkRe.source, linkRe.flags);
  let match: RegExpExecArray | null;
  while ((match = re.exec(htmlText)) !== null) {
    const slug = match[1];
    const itemId = match[2];
    if (!slug || !itemId || seen.has(itemId)) {
      continue;
    }
    seen.add(itemId);
    ordered.push({ slug, id: itemId });
  }
  return ordered;
}

export async function fetchMixkitPage(ctx: PluginRuntime, url: string): Promise<string> {
  const cached = ISOLATE_PAGE_CACHE.get(url);
  if (cached !== undefined) {
    return cached;
  }
  const html = await ctx.http.getText(url, {
    headers: BROWSER_HEADERS,
    timeoutMs: MIXKIT_TIMEOUT_MS
  });
  ISOLATE_PAGE_CACHE.set(url, html);
  return html;
}
