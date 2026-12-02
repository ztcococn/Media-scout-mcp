import type { AudioResult, AudioType } from "../../models.js";
import {
  fetchMixkitPage,
  MIXKIT_LICENSE_LABEL,
  mixkitTitleFromSlug,
  slugifyMixkitQuery,
  uniqueMixkitLinks
} from "../shared/mixkit.js";
import type { AudioPlugin, PluginRuntime } from "../types.js";

const MUSIC_LINK_RE = /href="\/free-stock-music\/([a-z0-9-]+)-(\d{2,7})\/"/g;
const MUSIC_MP3_RE = /https:\/\/assets\.mixkit\.co\/music\/(\d+)\/\1\.mp3/g;
const SFX_LINK_RE = /href="\/free-sound-effects\/([a-z0-9-]+)-(\d{2,7})\/"/g;
const SFX_MP3_RE = /https:\/\/assets\.mixkit\.co\/active_storage\/sfx\/(\d+)\/\1-preview\.mp3/g;

export const mixkitAudioPlugin: AudioPlugin = {
  id: "mixkit",
  category: "audio",
  isEnabled: (s) => s.enableMixkit,
  disabledReason: "ENABLE_MIXKIT=0",

  async searchAudio(
    ctx: PluginRuntime,
    query: string,
    audioType: AudioType,
    minDuration: number | undefined,
    maxDuration: number | undefined,
    limit: number
  ): Promise<AudioResult[]> {
    if ((minDuration !== undefined && minDuration > 0) || (maxDuration !== undefined && maxDuration > 0)) {
      ctx.warn("mixkit: catalog pages carry no durations — cannot honor duration filters");
      return [];
    }

    const slug = slugifyMixkitQuery(query);
    if (query.trim() && !slug) {
      ctx.warn("mixkit: English keywords required (non-ASCII query produced empty slug)");
      return [];
    }

    const pages: Array<{
      kind: "music" | "sfx";
      url: string;
      assetRe: RegExp;
      linkRe: RegExp;
    }> = [];

    if (audioType === "music" || audioType === "any") {
      pages.push({
        kind: "music",
        url: `https://mixkit.co/free-stock-music/${slug ? `${slug}/` : ""}`,
        assetRe: MUSIC_MP3_RE,
        linkRe: MUSIC_LINK_RE
      });
    }
    if (audioType === "sfx" || audioType === "any") {
      pages.push({
        kind: "sfx",
        url: `https://mixkit.co/free-sound-effects/${slug ? `${slug}/` : ""}`,
        assetRe: SFX_MP3_RE,
        linkRe: SFX_LINK_RE
      });
    }

    const gathered: Record<"music" | "sfx", AudioResult[]> = { music: [], sfx: [] };
    const slugTokens = slug ? slug.split("-").filter((t) => t.length >= 3) : [];
    for (const page of pages) {
      const candidateUrls = [page.url];
      if (slugTokens.length > 1) {
        const basePrefix = page.kind === "music" ? "https://mixkit.co/free-stock-music" : "https://mixkit.co/free-sound-effects";
        for (const tok of slugTokens.slice(0, 2)) {
          candidateUrls.push(`${basePrefix}/${tok}/`);
        }
      }
      let htmlText = "";
      let lastErr = "";
      let activeUrl = page.url;
      for (const candidateUrl of candidateUrls) {
        try {
          htmlText = await fetchMixkitPage(ctx, candidateUrl);
          activeUrl = candidateUrl;
          if (uniqueMixkitLinks(htmlText, page.linkRe).length > 0) {
            break;
          }
        } catch (err: unknown) {
          lastErr = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
        }
      }
      if (!htmlText) {
        if (lastErr) {
          ctx.warn(`mixkit/${page.kind}: ${lastErr}`.slice(0, 160));
        }
        continue;
      }

      const assets = new Map<string, string>();
      const assetRe = new RegExp(page.assetRe.source, page.assetRe.flags);
      let m: RegExpExecArray | null;
      while ((m = assetRe.exec(htmlText)) !== null) {
        if (m[1] && m[0]) {
          assets.set(m[1], m[0]);
        }
      }

      const baseUrl = activeUrl.replace(/\/+$/, "");
      for (const item of uniqueMixkitLinks(htmlText, page.linkRe)) {
        const audioUrl = assets.get(item.id);
        if (!audioUrl) {
          continue;
        }
        gathered[page.kind].push({
          id: `mixkit_${item.id}`,
          source: "mixkit",
          title: mixkitTitleFromSlug(item.slug),
          audio_url: audioUrl,
          audio_type: page.kind,
          duration: 0,
          license: MIXKIT_LICENSE_LABEL,
          page_url: `${baseUrl}/${item.slug}-${item.id}/`
        });
      }
    }

    const merged: AudioResult[] = [];
    while (merged.length < limit) {
      let progressed = false;
      for (const kind of ["music", "sfx"] as const) {
        const next = gathered[kind].shift();
        if (next) {
          merged.push(next);
          progressed = true;
        }
        if (merged.length >= limit) {
          break;
        }
      }
      if (!progressed) {
        break;
      }
    }
    return merged;
  }
};
