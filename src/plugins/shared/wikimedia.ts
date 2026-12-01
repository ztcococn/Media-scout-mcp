import { asArray, asString, isRecord, stripHtml } from "../../utils.js";
import type { PluginRuntime } from "../types.js";

export const WIKIMEDIA_API = "https://commons.wikimedia.org/w/api.php";

export function metadataText(meta: Record<string, unknown>, key: string): string {
  const node = meta[key];
  if (!isRecord(node)) {
    return "";
  }
  return stripHtml(asString(node["value"]));
}

export function stripFilePrefix(title: string): string {
  return title.startsWith("File:") ? title.slice(5) : title;
}

export function commonsLicenseLabel(meta: Record<string, unknown>): string {
  const licenseShort = metadataText(meta, "LicenseShortName");
  return licenseShort
    ? `${licenseShort} (Wikimedia Commons)`
    : "Free license — see Commons file page";
}

export async function queryCommonsPages(
  ctx: PluginRuntime,
  params: Record<string, string>
): Promise<Record<string, unknown>[]> {
  const data = await ctx.getJsonRecord(WIKIMEDIA_API, { params });
  const queryObj = isRecord(data["query"]) ? data["query"] : {};
  return asArray(queryObj["pages"]).filter(isRecord);
}
