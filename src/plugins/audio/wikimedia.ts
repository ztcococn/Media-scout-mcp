import type { AudioResult, AudioType } from "../../models.js";
import { asArray, asString, isRecord, optionalString, toFloat } from "../../utils.js";
import {
  commonsLicenseLabel,
  metadataText,
  queryCommonsPages,
  stripFilePrefix
} from "../shared/wikimedia.js";
import type { AudioPlugin, PluginRuntime } from "../types.js";

const SFX_TITLE_RE =
  /\b(sfx|sound effect|sound|noise|ambience|ambient|whoosh|click|bell|rain|wind|thunder|bird|door|footstep|applause)\b/i;

function classifyCommonsAudio(
  title: string,
  duration: number,
  requested: AudioType
): "music" | "sfx" {
  if (duration > 0) {
    return duration <= 30 ? "sfx" : "music";
  }
  if (SFX_TITLE_RE.test(title)) {
    return "sfx";
  }
  return requested === "sfx" ? "sfx" : "music";
}

export const wikimediaAudioPlugin: AudioPlugin = {
  id: "wikimedia",
  category: "audio",
  aliases: ["wikipedia", "commons", "wikimedia_commons"],
  isEnabled: (s) => s.enableWikimedia,
  disabledReason: "ENABLE_WIKIMEDIA=0",

  async searchAudio(
    ctx: PluginRuntime,
    query: string,
    audioType: AudioType,
    minDuration: number | undefined,
    maxDuration: number | undefined,
    limit: number
  ): Promise<AudioResult[]> {
    const pages = await queryCommonsPages(ctx, {
      action: "query",
      format: "json",
      formatversion: "2",
      generator: "search",
      gsrsearch: `${query} filetype:audio`,
      gsrnamespace: "6",
      gsrlimit: String(Math.min(50, Math.max(limit + 6, 12))),
      prop: "imageinfo",
      iiprop: "url|size|dimensions|mime|extmetadata"
    });

    const results: AudioResult[] = [];
    for (const page of pages) {
      const info = asArray(page["imageinfo"])[0];
      if (!isRecord(info)) {
        continue;
      }
      const mime = asString(info["mime"]).toLowerCase();
      if (mime && !mime.startsWith("audio/") && mime !== "application/ogg") {
        continue;
      }
      const url = optionalString(info["url"]);
      if (!url) {
        continue;
      }
      const duration = toFloat(info["duration"]);
      if (minDuration !== undefined && minDuration > 0 && duration > 0 && duration < minDuration) {
        continue;
      }
      if (maxDuration !== undefined && maxDuration > 0 && duration > 0 && duration > maxDuration) {
        continue;
      }
      const meta = isRecord(info["extmetadata"]) ? info["extmetadata"] : {};
      const pageId = asString(page["pageid"]);
      const title =
        metadataText(meta, "ObjectName") ||
        stripFilePrefix(asString(page["title"])) ||
        `Commons audio ${pageId}`;
      const inferredType = classifyCommonsAudio(title, duration, audioType);
      if (audioType !== "any" && inferredType !== audioType) {
        continue;
      }
      const artist = metadataText(meta, "Artist").slice(0, 120);

      results.push({
        id: `wikimedia_${pageId}`,
        source: "wikimedia",
        title,
        audio_url: url,
        audio_type: inferredType,
        duration,
        license: commonsLicenseLabel(meta),
        author: artist || "Wikimedia Commons contributors",
        page_url: optionalString(info["descriptionurl"])
      });
      if (results.length >= limit) {
        break;
      }
    }
    return results;
  }
};
