/**
 * Normalized media result schemas returned by every provider and MCP tool.
 */

export type Orientation = "landscape" | "portrait" | "square" | "any";
export type DetectedOrientation = "landscape" | "portrait" | "square" | "unknown";
export type ImageType = "photo" | "illustration" | "icon" | "gif" | "any";
export type VideoQuality = "hd" | "fhd" | "4k";
export type AudioType = "music" | "sfx" | "any";

export interface ImageResult {
  id: string;
  source: string;
  title: string;
  url: string;
  thumbnail_url?: string | undefined;
  width: number;
  height: number;
  orientation: DetectedOrientation;
  license: string;
  author: string;
  page_url?: string | undefined;
  sub_source?: string | undefined;
}

export interface VideoResult {
  id: string;
  source: string;
  title: string;
  video_url: string;
  preview_images: string[];
  duration: number;
  width: number;
  height: number;
  aspect_ratio?: string | undefined;
  fps?: number | undefined;
  license: string;
  author?: string | undefined;
  page_url?: string | undefined;
}

export interface AudioResult {
  id: string;
  source: string;
  title: string;
  audio_url: string;
  audio_type: "music" | "sfx";
  duration: number;
  license: string;
  author?: string | undefined;
  page_url?: string | undefined;
}

export type MediaResult = ImageResult | VideoResult | AudioResult;

/** Classify pixel dimensions into landscape / portrait / square / unknown. */
export function detectOrientation(width: number, height: number): DetectedOrientation {
  if (!width || !height) {
    return "unknown";
  }
  const ratio = width / height;
  if (ratio >= 1.05) {
    return "landscape";
  }
  if (ratio <= 0.95) {
    return "portrait";
  }
  return "square";
}

/** Check whether pixel dimensions satisfy the requested orientation filter. */
export function matchesOrientation(width: number, height: number, wanted: Orientation): boolean {
  if (wanted === "any") {
    return true;
  }
  if (!width || !height) {
    return false;
  }
  const ratio = width / height;
  if (wanted === "landscape") {
    return ratio >= 1.0;
  }
  if (wanted === "portrait") {
    return ratio <= 1.0;
  }
  return ratio >= 0.9 && ratio <= 1.1;
}

const ASPECT_TARGETS: ReadonlyArray<readonly [string, number]> = [
  ["16:9", 16 / 9],
  ["9:16", 9 / 16],
  ["4:3", 4 / 3],
  ["3:4", 3 / 4],
  ["1:1", 1.0],
  ["21:9", 21 / 9],
  ["2:1", 2.0],
  ["1:2", 0.5],
  ["5:4", 5 / 4],
  ["4:5", 4 / 5]
];

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.trunc(a));
  let y = Math.abs(Math.trunc(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

/** Derive compact aspect ratio label such as "16:9" (±2% snap). */
export function aspectRatioOf(width: number, height: number): string | undefined {
  if (!width || !height) {
    return undefined;
  }
  const value = width / height;
  for (const [label, target] of ASPECT_TARGETS) {
    if (Math.abs(value - target) / target <= 0.02) {
      return label;
    }
  }
  const divisor = gcd(width, height);
  return `${Math.trunc(width / divisor)}:${Math.trunc(height / divisor)}`;
}

function omitUndefined(record: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (value !== undefined) {
      out[key] = value;
    }
  }
  return out;
}

export function classifyLicense(license: string): {
  commercial_ok: boolean;
  attribution_required: boolean;
} {
  const lower = (license || "").toLowerCase();
  const nonCommercial =
    /\bnc\b|by-nc|non[-_ ]commercial|\beditorial\b|v&a open access/i.test(lower);
  const noAttribution =
    lower.includes("no attribution") ||
    lower.includes("cc0") ||
    lower.includes("public domain");
  const attributionRequired =
    !noAttribution &&
    (lower.includes("cc-by") ||
      lower.includes("cc by") ||
      lower.includes("attribution") ||
      lower.includes("coverr") ||
      lower.includes("jamendo"));
  return {
    commercial_ok: !nonCommercial,
    attribution_required: attributionRequired
  };
}

/** Serialize ImageResult omitting undefined optional fields. */
export function serializeImageResult(item: ImageResult): Record<string, unknown> {
  const { commercial_ok, attribution_required } = classifyLicense(item.license);
  return omitUndefined({
    id: item.id,
    source: item.source,
    title: item.title,
    url: item.url,
    thumbnail_url: item.thumbnail_url,
    width: item.width,
    height: item.height,
    orientation: item.orientation,
    license: item.license,
    commercial_ok,
    attribution_required,
    author: item.author,
    page_url: item.page_url,
    sub_source: item.sub_source
  });
}

/** Serialize VideoResult deriving aspect_ratio when missing and omitting undefined optional fields. */
export function serializeVideoResult(item: VideoResult): Record<string, unknown> {
  const aspectRatio = item.aspect_ratio ?? aspectRatioOf(item.width, item.height);
  const { commercial_ok, attribution_required } = classifyLicense(item.license);
  return omitUndefined({
    id: item.id,
    source: item.source,
    title: item.title,
    video_url: item.video_url,
    preview_images: item.preview_images,
    duration: item.duration,
    width: item.width,
    height: item.height,
    aspect_ratio: aspectRatio,
    fps: item.fps,
    license: item.license,
    commercial_ok,
    attribution_required,
    author: item.author,
    page_url: item.page_url
  });
}

/** Serialize AudioResult omitting undefined optional fields. */
export function serializeAudioResult(item: AudioResult): Record<string, unknown> {
  const { commercial_ok, attribution_required } = classifyLicense(item.license);
  return omitUndefined({
    id: item.id,
    source: item.source,
    title: item.title,
    audio_url: item.audio_url,
    audio_type: item.audio_type,
    duration: item.duration,
    license: item.license,
    commercial_ok,
    attribution_required,
    author: item.author,
    page_url: item.page_url
  });
}
