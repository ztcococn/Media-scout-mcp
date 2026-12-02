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

export const FREESOUND_API_ROOT = "https://freesound.org/apiv2";
export const JAMENDO_API_ROOT = "https://api.jamendo.com/v3.0";

export const FREEPIK_API_ROOT = "https://api.freepik.com/v1";
export const FREEPIK_LICENSE_LABEL =
  "Freepik Commercial API License — pay-as-you-go API; call the download endpoint before production use";

export function freepikHeaders(apiKey: string): Record<string, string> {
  return { "x-freepik-api-key": apiKey, Accept: "application/json" };
}

export const SHUTTERSTOCK_API_ROOT = "https://api.shutterstock.com/v2";
export const SHUTTERSTOCK_LICENSE_LABEL =
  "Shutterstock Commercial License — paid API subscription / licensing pack required for watermark-free downloads";

export function shutterstockHeaders(apiToken: string): Record<string, string> {
  return { Authorization: `Bearer ${apiToken}`, Accept: "application/json" };
}

export const KLIPY_API_ROOT = "https://api.klipy.com/api/v1";
export const KLIPY_LICENSE_LABEL =
  "KLIPY GIF API — free API key; check platform attribution & terms before commercial redistribution";

export const EPIDEMIC_SOUND_API_ROOT = "https://api.epidemicsound.com/v0";
export const EPIDEMIC_SOUND_LICENSE_LABEL =
  "Epidemic Sound Commercial API License — cleared for commercial use under your API plan";

export function epidemicSoundHeaders(apiKey: string): Record<string, string> {
  return { Authorization: `Bearer ${apiKey}`, Accept: "application/json" };
}
