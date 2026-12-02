/**
 * Core plugin interfaces for category-organized media source plugins
 * (`src/plugins/images`, `src/plugins/videos`, `src/plugins/audio`).
 */
import type { Settings } from "../config.js";
import type { HttpClient, HttpRequestOptions } from "../http.js";
import type {
  AudioResult,
  AudioType,
  ImageResult,
  ImageType,
  Orientation,
  VideoQuality,
  VideoResult
} from "../models.js";

export type PluginCategory = "images" | "videos" | "audio";
export type ImagePluginMode = "general" | "photography_only" | "icon_only" | "gif_only";

export interface PluginRuntime {
  readonly http: HttpClient;
  readonly settings: Settings;
  warn(message: string): void;
  drainWarnings(): string[];
  getJsonRecord(url: string, options?: HttpRequestOptions): Promise<Record<string, unknown>>;
}

export interface PluginDescriptor<TCategory extends PluginCategory = PluginCategory> {
  readonly id: string;
  readonly category: TCategory;
  readonly aliases?: readonly string[] | undefined;
  readonly requiresKey?: boolean | undefined;
  readonly paid?: boolean | undefined;
  readonly keyValue?: ((settings: Settings) => string) | undefined;
  readonly isEnabled: (settings: Settings) => boolean;
  readonly disabledReason: string;
  readonly imageMode?: ImagePluginMode | undefined;
  readonly openverseImageGate?: boolean | undefined;
}

export interface ImagePlugin extends PluginDescriptor<"images"> {
  searchImages(
    ctx: PluginRuntime,
    query: string,
    orientation: Orientation,
    imageType: ImageType,
    limit: number
  ): Promise<ImageResult[]>;
}

export interface VideoPlugin extends PluginDescriptor<"videos"> {
  searchVideos(
    ctx: PluginRuntime,
    query: string,
    orientation: Orientation,
    minDuration: number | undefined,
    maxDuration: number | undefined,
    quality: VideoQuality,
    limit: number
  ): Promise<VideoResult[]>;
}

export interface AudioPlugin extends PluginDescriptor<"audio"> {
  searchAudio(
    ctx: PluginRuntime,
    query: string,
    audioType: AudioType,
    minDuration: number | undefined,
    maxDuration: number | undefined,
    limit: number
  ): Promise<AudioResult[]>;
}

export type AnyMediaPlugin = ImagePlugin | VideoPlugin | AudioPlugin;
