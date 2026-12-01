import type { Settings } from "../../config.js";
import type { HttpClient, HttpRequestOptions } from "../../http.js";
import { asString, isRecord } from "../../utils.js";
import type { PluginRuntime } from "../types.js";

export function createPluginRuntime(
  pluginId: string,
  http: HttpClient,
  settings: Settings
): PluginRuntime {
  let warnings: string[] = [];

  return {
    http,
    settings,
    warn(message: string): void {
      warnings.push(message);
    },
    drainWarnings(): string[] {
      const drained = warnings;
      warnings = [];
      return drained;
    },
    async getJsonRecord(
      url: string,
      options: HttpRequestOptions = {}
    ): Promise<Record<string, unknown>> {
      const data = await http.getJson(url, options);
      if (!isRecord(data)) {
        throw new Error(`${pluginId}: unexpected non-object JSON response`);
      }
      const err = data["error"];
      if (err !== undefined && err !== null && err !== false && err !== "") {
        const detail =
          typeof err === "string"
            ? err
            : isRecord(err)
              ? asString(err["info"] ?? err["message"])
              : JSON.stringify(err);
        throw new Error(`${pluginId}: API error — ${detail || "unknown"}`);
      }
      return data;
    }
  };
}
