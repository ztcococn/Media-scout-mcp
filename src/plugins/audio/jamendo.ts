import type { AudioResult, AudioType } from "../../models.js";
import { asArray, asString, isRecord, optionalString, toFloat } from "../../utils.js";
import { JAMENDO_API_ROOT } from "../shared/constants.js";
import type { AudioPlugin, PluginRuntime } from "../types.js";

export const jamendoAudioPlugin: AudioPlugin = {
  id: "jamendo",
  category: "audio",
  aliases: ["jamendo_music"],
  requiresKey: true,
  keyValue: (s) => s.jamendoClientId,
  isEnabled: (s) => Boolean(s.jamendoClientId),
  disabledReason: "JAMENDO_CLIENT_ID is not set (free app client_id at devportal.jamendo.com)",

  async searchAudio(
    ctx: PluginRuntime,
    query: string,
    audioType: AudioType,
    minDuration: number | undefined,
    maxDuration: number | undefined,
    limit: number
  ): Promise<AudioResult[]> {
    if (audioType === "sfx") {
      ctx.warn("jamendo: music catalog only — no sound-effects coverage");
      return [];
    }

    const params: Record<string, string | number> = {
      client_id: ctx.settings.jamendoClientId,
      format: "json",
      search: query,
      limit: Math.max(1, Math.min(limit, 50)),
      audioformat: "mp32",
      audiodlformat: "mp32",
      include: "licenses"
    };

    const data = await ctx.getJsonRecord(`${JAMENDO_API_ROOT}/tracks/`, {
      params,
      headers: { Accept: "application/json" }
    });

    const results: AudioResult[] = [];
    for (const raw of asArray(data["results"])) {
      if (!isRecord(raw)) {
        continue;
      }
      const dlAllowed = raw["audiodownload_allowed"] !== false;
      const audioUrl =
        (dlAllowed ? optionalString(raw["audiodownload"]) : undefined) ??
        optionalString(raw["audio"]);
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
      const title = asString(raw["name"]).trim();
      const artist = asString(raw["artist_name"]).trim();
      const ccUrl = asString(raw["license_ccurl"]).trim();

      results.push({
        id: `jamendo_${idText}`,
        source: "jamendo",
        title: title || `Jamendo track ${idText}`,
        audio_url: audioUrl,
        audio_type: "music",
        duration,
        license: ccUrl
          ? `Creative Commons (${ccUrl}) — commercial use requires Jamendo Licensing`
          : "Creative Commons (Jamendo — non-commercial free, commercial license available)",
        author: artist ? `${artist} (Jamendo)` : undefined,
        page_url: optionalString(raw["shareurl"])
      });
    }
    return results;
  }
};
