export const COVERR_API = "https://api.coverr.co";
export const COVERR_LICENSE_LABEL =
  "Coverr License — commercial use allowed; free demo API tier requires attribution to Coverr and the creator (see coverr.co/license)";

export function coverrHeaders(apiKey: string): Record<string, string> {
  return { "x-api-key": apiKey, Accept: "application/json" };
}

export const PEXELS_API_ROOT = "https://api.pexels.com";
export const PEXELS_LICENSE_LABEL =
  "Pexels License — free for commercial and personal use, no attribution required";

export function pexelsHeaders(apiKey: string): Record<string, string> {
  return { Authorization: apiKey, Accept: "application/json" };
}

export const PIXABAY_LICENSE_LABEL =
  "Pixabay Content License — free for commercial use, no attribution required";
