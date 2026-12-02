import type { AudioResult, AudioType } from "../../models.js";
import { asArray, asString, isRecord, optionalString, toFloat } from "../../utils.js";
import { FREESOUND_API_ROOT } from "../shared/constants.js";
import type { AudioPlugin, PluginRuntime } from "../types.js";

export const freesoundAudioPlugin: AudioPlugin = {
  id: "freesound",
  category: "audio",
  aliases: ["fs", "freesound_sfx"],
  requiresKey: true,
  keyValue: (s) => s.freesoundApiKey,
  isEnabled: (s) => Boolean(s.freesoundApiKey),
  disabledReason: "FREESOUND_API_KEY is not set (free key at freesound.org/apiv2/apply)",

  async searchAudio(
    ctx: PluginRuntime,
    query: string,
    audioType: AudioType,
    minDuration: number | undefined,
    maxDuration: number | undefined,
    limit: number
  ): Promise<AudioResult[]> {
    const params: Record<string, string | number> = {
      query,
      token: ctx.settings.freesoundApiKey,
      page_size: Math.max(1, Math.min(limit, 50)),
      fields: "id,name,duration,username,license,url,previews,tags"
    };

    if (minDuration !== undefined || maxDuration !== undefined) {
      const lo = minDuration !== undefined && minDuration > 0 ? String(minDuration) : "*";
      const hi = maxDuration !== undefined && maxDuration > 0 ? String(maxDuration) : "*";
      params["filter"] = `duration:[${lo} TO ${hi}]`;
    }

    const data = await ctx.getJsonRecord(`${FREESOUND_API_ROOT}/search/text/`, {
      params,
      headers: { Accept: "application/json" }
    });

    const results: AudioResult[] = [];
    for (const raw of asArray(data["results"])) {
      if (!isRecord(raw)) {
        continue;
      }
      const previews = isRecord(raw["previews"]) ? raw["previews"] : {};
      const audioUrl =
        optionalString(previews["preview-hq-mp3"]) ??
        optionalString(previews["preview-lq-mp3"]) ??
        optionalString(previews["preview-hq-ogg"]) ??
        optionalString(previews["preview-lq-ogg"]);
      if (!audioUrl) {
        continue;
      }
      const duration = toFloat(raw["duration"]);
      if (minDuration !== undefined && minDuration > 0 && duration > 0 && duration < minDuration) {
        continue;
      }
      if (maxDuration !== undefined && maxDuration > 0 && duration > 0 && duration > maxDuration) {
        continue;
      }
      const idText = asString(raw["id"]);
      const name = asString(raw["name"]).trim();
      const username = asString(raw["username"]).trim();
      const licenseUrl = asString(raw["license"]).trim();
      const inferredType: AudioType = audioType === "music" ? "music" : "sfx";

      results.push({
        id: `freesound_${idText}`,
        source: "freesound",
        title: name || `Freesound ${idText}`,
        audio_url: audioUrl,
        audio_type: inferredType,
        duration,
        license: licenseUrl ? `Creative Commons (${licenseUrl})` : "Creative Commons (Freesound)",
        author: username ? `${username} (Freesound)` : undefined,
        page_url: optionalString(raw["url"])
      });
    }
    return results;
  }
};
