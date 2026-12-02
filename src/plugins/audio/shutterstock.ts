import type { AudioResult, AudioType } from "../../models.js";
import { asArray, asString, isRecord, optionalString, toFloat } from "../../utils.js";
import {
  SHUTTERSTOCK_API_ROOT,
  shutterstockHeaders,
  SHUTTERSTOCK_LICENSE_LABEL
} from "../shared/constants.js";
import type { AudioPlugin, PluginRuntime } from "../types.js";

export const shutterstockAudioPlugin: AudioPlugin = {
  id: "shutterstock",
  category: "audio",
  aliases: ["sstk"],
  requiresKey: true,
  paid: true,
  keyValue: (s) => s.shutterstockApiToken,
  isEnabled: (s) => Boolean(s.shutterstockApiToken),
  disabledReason: "SHUTTERSTOCK_API_TOKEN is not set (commercial API at shutterstock.com/developers)",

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
      per_page: Math.max(1, Math.min(limit, 50)),
      page: 1
    };
    if (minDuration !== undefined && minDuration > 0) {
      params["duration_from"] = Math.floor(minDuration);
    }
    if (maxDuration !== undefined && maxDuration > 0) {
      params["duration_to"] = Math.ceil(maxDuration);
    }

    const data = await ctx.getJsonRecord(`${SHUTTERSTOCK_API_ROOT}/audio/search`, {
      params,
      headers: shutterstockHeaders(ctx.settings.shutterstockApiToken)
    });

    const results: AudioResult[] = [];
    for (const raw of asArray(data["data"])) {
      if (!isRecord(raw)) {
        continue;
      }
      const assets = isRecord(raw["assets"]) ? raw["assets"] : {};
      const mp3Obj = isRecord(assets["preview_mp3"]) ? assets["preview_mp3"] : undefined;
      const oggObj = isRecord(assets["preview_ogg"]) ? assets["preview_ogg"] : undefined;
      const audioUrl =
        (mp3Obj ? optionalString(mp3Obj["url"]) : undefined) ??
        (oggObj ? optionalString(oggObj["url"]) : undefined);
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
      const title = asString(raw["title"]).trim() || asString(raw["description"]).trim();
      const artists = asArray(raw["artists"])
        .map((a) => (typeof a === "string" ? a.trim() : ""))
        .filter(Boolean);

      results.push({
        id: `shutterstock_${idText}`,
        source: "shutterstock",
        title: title || `Shutterstock audio ${idText}`,
        audio_url: audioUrl,
        audio_type: audioType === "sfx" ? "sfx" : "music",
        duration,
        license: SHUTTERSTOCK_LICENSE_LABEL,
        author: artists.length > 0 ? `${artists.join(", ")} (Shutterstock)` : "Shutterstock Audio",
        page_url: idText ? `https://www.shutterstock.com/music/track-${idText}` : undefined
      });
    }
    return results;
  }
};
