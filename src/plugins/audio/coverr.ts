import type { AudioResult, AudioType } from "../../models.js";
import { asArray, asString, isRecord, optionalString, stripHtml, toFloat } from "../../utils.js";
import { COVERR_API, coverrHeaders, COVERR_LICENSE_LABEL } from "../shared/constants.js";
import type { AudioPlugin, PluginRuntime } from "../types.js";

export const coverrAudioPlugin: AudioPlugin = {
  id: "coverr",
  category: "audio",
  requiresKey: true,
  keyValue: (s) => s.coverrApiKey,
  isEnabled: (s) => Boolean(s.coverrApiKey),
  disabledReason: "COVERR_API_KEY is not set (free key at coverr.co/developers)",

  async searchAudio(
    ctx: PluginRuntime,
    query: string,
    audioType: AudioType,
    minDuration: number | undefined,
    maxDuration: number | undefined,
    limit: number
  ): Promise<AudioResult[]> {
    if (audioType === "sfx") {
      ctx.warn("coverr: music catalog only — no sound-effects coverage");
      return [];
    }
    const params: Record<string, string | number> = {
      query,
      page_size: Math.max(1, Math.min(limit, 20)),
      filter: "is_premium:false"
    };
    const data = await ctx.getJsonRecord(`${COVERR_API}/audios`, {
      params,
      headers: coverrHeaders(ctx.settings.coverrApiKey)
    });

    const results: AudioResult[] = [];
    for (const rawHit of asArray(data["hits"])) {
      if (!isRecord(rawHit) || rawHit["is_premium"] === true) {
        continue;
      }
      const urls = isRecord(rawHit["urls"]) ? rawHit["urls"] : {};
      const audioUrl =
        optionalString(urls["mp3_download"]) ??
        optionalString(urls["mp3"]) ??
        optionalString(urls["url"]) ??
        optionalString(rawHit["file_url"]) ??
        optionalString(rawHit["url"]);
      if (!audioUrl) {
        continue;
      }
      const duration = toFloat(rawHit["duration"]);
      if (minDuration !== undefined && minDuration > 0 && duration > 0 && duration < minDuration) {
        continue;
      }
      if (maxDuration !== undefined && maxDuration > 0 && duration > 0 && duration > maxDuration) {
        continue;
      }
      const idText = asString(rawHit["id"]);
      const titleText = stripHtml(asString(rawHit["title"]));

      results.push({
        id: `coverr_${idText}`,
        source: "coverr",
        title: titleText || `Coverr track ${idText}`,
        audio_url: audioUrl,
        audio_type: "music",
        duration,
        license: COVERR_LICENSE_LABEL
      });
    }
    return results;
  }
};
