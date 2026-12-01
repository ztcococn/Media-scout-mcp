import type { AudioResult, AudioType } from "../../models.js";
import { asArray, asString, isRecord, optionalString, toInt } from "../../utils.js";
import { OPENVERSE_API, openverseHeaders, openverseLicenseLabel } from "../shared/openverse.js";
import type { AudioPlugin, PluginRuntime } from "../types.js";

export const openverseAudioPlugin: AudioPlugin = {
  id: "openverse",
  category: "audio",
  aliases: ["creative_commons", "cc"],
  requiresKey: true,
  keyValue: (s) => s.openverseApiKey,
  isEnabled: () => true,
  disabledReason: "OPENVERSE_API_KEY is optional for audio (20 req/min anonymous)",

  async searchAudio(
    ctx: PluginRuntime,
    query: string,
    audioType: AudioType,
    minDuration: number | undefined,
    maxDuration: number | undefined,
    limit: number
  ): Promise<AudioResult[]> {
    const params: Record<string, string | number> = {
      q: query,
      page_size: Math.max(1, Math.min(limit, 20)),
      license_type: "commercial"
    };
    if (audioType === "music") {
      params["category"] = "music";
    } else if (audioType === "sfx") {
      params["source"] = "freesound";
    }

    const data = await ctx.getJsonRecord(`${OPENVERSE_API}/audio/`, {
      params,
      headers: openverseHeaders(ctx.settings.openverseApiKey)
    });

    const results: AudioResult[] = [];
    for (const rawItem of asArray(data["results"])) {
      if (!isRecord(rawItem)) {
        continue;
      }
      const url = optionalString(rawItem["url"]);
      if (!url) {
        continue;
      }
      const duration = toInt(rawItem["duration"]) / 1000.0;
      if (minDuration !== undefined && minDuration > 0 && duration > 0 && duration < minDuration) {
        continue;
      }
      if (maxDuration !== undefined && maxDuration > 0 && duration > 0 && duration > maxDuration) {
        continue;
      }
      const creator = asString(rawItem["creator"]).trim();
      const providerName = asString(rawItem["provider"]) || "openverse";
      const category = asString(rawItem["category"]);
      const kind: "music" | "sfx" =
        audioType !== "any"
          ? audioType
          : category === "music"
            ? "music"
            : category === "sound_effect"
              ? "sfx"
              : providerName === "jamendo"
                ? "music"
                : "sfx";
      const idStr = asString(rawItem["id"]);
      const title = asString(rawItem["title"]).trim();

      results.push({
        id: `openverse_${idStr.slice(0, 12)}`,
        source: "openverse",
        title: title || `Openverse audio ${idStr.slice(0, 8)}`,
        audio_url: url,
        audio_type: kind,
        duration,
        license: openverseLicenseLabel(rawItem),
        author: creator ? `${creator} (${providerName})` : providerName,
        page_url: optionalString(rawItem["foreign_landing_url"])
      });
    }
    return results;
  }
};
