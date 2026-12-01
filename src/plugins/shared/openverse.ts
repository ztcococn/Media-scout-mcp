import { asString } from "../../utils.js";

export const OPENVERSE_API = "https://api.openverse.org/v1";
const ATTRIBUTION_REQUIRED = new Set(["by", "by-sa"]);

export function openverseHeaders(apiKey: string): Record<string, string> | undefined {
  const clean = apiKey.trim();
  return clean ? { Authorization: `Bearer ${clean}` } : undefined;
}

export function openverseLicenseLabel(item: Record<string, unknown>): string {
  const code = asString(item["license"]).toLowerCase();
  const version = asString(item["license_version"]).trim();
  const provider = asString(item["provider"]) || "openverse";
  let base: string;
  if (code === "cc0") {
    base = "CC0 — no rights reserved";
  } else if (code === "pdm") {
    base = "Public Domain Mark";
  } else if (code) {
    base = `CC ${code.toUpperCase()} ${version}`.trim();
  } else {
    base = "See source page for license";
  }
  const attr = ATTRIBUTION_REQUIRED.has(code)
    ? "attribution required"
    : "no attribution required";
  return `${base} (${attr}; via Openverse/${provider})`;
}
