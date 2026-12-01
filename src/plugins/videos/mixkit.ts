import type { Orientation, VideoQuality, VideoResult } from "../../models.js";
import {
  fetchMixkitPage,
  MIXKIT_LICENSE_LABEL,
  mixkitTitleFromSlug,
  slugifyMixkitQuery,
  uniqueMixkitLinks
} from "../shared/mixkit.js";
import type { PluginRuntime, VideoPlugin } from "../types.js";

const VIDEO_LINK_RE = /href="\/free-stock-video\/([a-z0-9-]+)-(\d{3,7})\/"/g;
const VIDEO_MP4_RE = /https:\/\/assets\.mixkit\.co\/videos\/(\d+)\/\1-(720|360)\.mp4/g;
const VIDEO_THUMB_RE = /https:\/\/assets\.mixkit\.co\/videos\/(\d+)\/\1-thumb-360-0\.jpg/g;

export const mixkitVideoPlugin: VideoPlugin = {
  id: "mixkit",
  category: "videos",
  isEnabled: (s) => s.enableMixkit,
  disabledReason: "ENABLE_MIXKIT=0",

  async searchVideos(
    ctx: PluginRuntime,
    query: string,
    orientation: Orientation,
    minDuration: number | undefined,
    maxDuration: number | undefined,
    _quality: VideoQuality,
    limit: number
  ): Promise<VideoResult[]> {
    if (orientation !== "any") {
      ctx.warn("mixkit: catalog pages carry no dimensions — videos are only offered for orientation=any");
      return [];
    }
    if ((minDuration !== undefined && minDuration > 0) || (maxDuration !== undefined && maxDuration > 0)) {
      ctx.warn("mixkit: catalog pages carry no durations — cannot honor duration filters");
      return [];
    }

    const slug = slugifyMixkitQuery(query);
    if (query.trim() && !slug) {
      ctx.warn("mixkit: English keywords required (non-ASCII query produced empty slug)");
      return [];
    }

    const htmlText = await fetchMixkitPage(
      ctx,
      `https://mixkit.co/free-stock-video/${slug ? `${slug}/` : ""}`
    );

    const mp4s = new Map<string, string>();
    const mp4Re = new RegExp(VIDEO_MP4_RE.source, VIDEO_MP4_RE.flags);
    let m: RegExpExecArray | null;
    while ((m = mp4Re.exec(htmlText)) !== null) {
      const itemId = m[1];
      const tier = m[2];
      const url = m[0];
      if (!itemId || !url) {
        continue;
      }
      const existing = mp4s.get(itemId);
      if (existing === undefined || (tier === "720" && existing.endsWith("-360.mp4"))) {
        mp4s.set(itemId, url);
      }
    }

    const thumbs = new Map<string, string>();
    const thumbRe = new RegExp(VIDEO_THUMB_RE.source, VIDEO_THUMB_RE.flags);
    while ((m = thumbRe.exec(htmlText)) !== null) {
      if (m[1] && m[0]) {
        thumbs.set(m[1], m[0]);
      }
    }

    const results: VideoResult[] = [];
    for (const item of uniqueMixkitLinks(htmlText, VIDEO_LINK_RE)) {
      const videoUrl = mp4s.get(item.id);
      if (!videoUrl) {
        continue;
      }
      const thumb = thumbs.get(item.id);
      results.push({
        id: `mixkit_${item.id}`,
        source: "mixkit",
        title: mixkitTitleFromSlug(item.slug),
        video_url: videoUrl,
        preview_images: thumb ? [thumb] : [],
        duration: 0,
        width: 0,
        height: 0,
        license: MIXKIT_LICENSE_LABEL,
        page_url: `https://mixkit.co/free-stock-video/${item.slug}-${item.id}/`
      });
      if (results.length >= limit) {
        break;
      }
    }
    return results;
  }
};
