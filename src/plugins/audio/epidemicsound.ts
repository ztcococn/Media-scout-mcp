import type { AudioResult, AudioType } from "../../models.js";
import { asArray, asString, isRecord, optionalString, toFloat } from "../../utils.js";
import {
  EPIDEMIC_SOUND_API_ROOT,
  EPIDEMIC_SOUND_LICENSE_LABEL,
  epidemicSoundHeaders
} from "../shared/constants.js";
import type { AudioPlugin, PluginRuntime } from "../types.js";

export const epidemicSoundAudioPlugin: AudioPlugin = {
  id: "epidemicsound",
  category: "audio",
  aliases: ["epidemic", "epidemic_sound"],
  requiresKey: true,
  paid: true,
  keyValue: (s) => s.epidemicSoundApiKey,
  isEnabled: (s) => Boolean(s.epidemicSoundApiKey),
  disabledReason: "EPIDEMIC_SOUND_API_KEY is not set (free dev tier / commercial API at developers.epidemicsound.com)",

  async searchAudio(
    ctx: PluginRuntime,
    query: string,
    audioType: AudioType,
    minDuration: number | undefined,
    maxDuration: number | undefined,
    limit: number
  ): Promise<AudioResult[]> {
    const headers = epidemicSoundHeaders(ctx.settings.epidemicSoundApiKey);
    const results: AudioResult[] = [];

    if (audioType !== "sfx") {
      const musicLimit = audioType === "any" ? Math.max(1, Math.ceil(limit / 2)) : limit;
      const data = await ctx.getJsonRecord(`${EPIDEMIC_SOUND_API_ROOT}/tracks/search`, {
        params: { term: query, limit: Math.max(1, Math.min(musicLimit, 20)) },
        headers
      });
      const candidates = asArray(data["tracks"]).filter(isRecord).slice(0, musicLimit);
      const resolved = await Promise.all(
        candidates.map(async (item) => {
          const idText = asString(item["id"]).trim();
          if (!idText) {
            return null;
          }
          const duration = toFloat(item["length"]);
          if (minDuration !== undefined && minDuration > 0 && duration > 0 && duration < minDuration) {
            return null;
          }
          if (maxDuration !== undefined && maxDuration > 0 && duration > 0 && duration > maxDuration) {
            return null;
          }
          try {
            const dl = await ctx.getJsonRecord(
              `${EPIDEMIC_SOUND_API_ROOT}/tracks/${encodeURIComponent(idText)}/download`,
              { params: { format: "mp3", quality: "normal" }, headers }
            );
            const audioUrl = optionalString(dl["url"]);
            if (!audioUrl) {
              return null;
            }
            const artists = asArray(item["mainArtists"])
              .map((a) => (typeof a === "string" ? a.trim() : ""))
              .filter(Boolean);
            return {
              id: `epidemicsound_${idText}`,
              source: "epidemicsound",
              title: asString(item["title"]).trim() || `Epidemic Sound ${idText}`,
              audio_url: audioUrl,
              audio_type: "music" as const,
              duration,
              license: EPIDEMIC_SOUND_LICENSE_LABEL,
              author: artists.length > 0 ? `${artists.join(", ")} (Epidemic Sound)` : "Epidemic Sound",
              page_url: `https://www.epidemicsound.com/track/${idText}/`
            } satisfies AudioResult;
          } catch {
            return null;
          }
        })
      );
      for (const r of resolved) {
        if (r) {
          results.push(r);
        }
      }
    }

    if (audioType !== "music" && results.length < limit) {
      const sfxLimit = limit - results.length;
      const data = await ctx.getJsonRecord(`${EPIDEMIC_SOUND_API_ROOT}/sound-effects/search`, {
        params: { term: query, limit: Math.max(1, Math.min(sfxLimit, 20)) },
        headers
      });
      const candidates = asArray(data["soundEffects"]).filter(isRecord).slice(0, sfxLimit);
      const resolved = await Promise.all(
        candidates.map(async (item) => {
          const idText = asString(item["id"]).trim();
          if (!idText) {
            return null;
          }
          const duration = toFloat(item["length"]);
          if (minDuration !== undefined && minDuration > 0 && duration > 0 && duration < minDuration) {
            return null;
          }
          if (maxDuration !== undefined && maxDuration > 0 && duration > 0 && duration > maxDuration) {
            return null;
          }
          try {
            const dl = await ctx.getJsonRecord(
              `${EPIDEMIC_SOUND_API_ROOT}/sound-effects/${encodeURIComponent(idText)}/preview`,
              { headers }
            );
            const audioUrl = optionalString(dl["url"]);
            if (!audioUrl) {
              return null;
            }
            return {
              id: `epidemicsound_sfx_${idText}`,
              source: "epidemicsound",
              title: asString(item["title"]).trim() || `Epidemic Sound SFX ${idText}`,
              audio_url: audioUrl,
              audio_type: "sfx" as const,
              duration,
              license: EPIDEMIC_SOUND_LICENSE_LABEL,
              author: "Epidemic Sound SFX",
              page_url: `https://www.epidemicsound.com/sound-effects/tracks/${idText}/`
            } satisfies AudioResult;
          } catch {
            return null;
          }
        })
      );
      for (const r of resolved) {
        if (r) {
          results.push(r);
        }
      }
    }

    return results.slice(0, limit);
  }
};
