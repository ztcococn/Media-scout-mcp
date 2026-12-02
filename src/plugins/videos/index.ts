import type { VideoPlugin } from "../types.js";
import { archiveVideoPlugin } from "./archive.js";
import { coverrVideoPlugin } from "./coverr.js";
import { mixkitVideoPlugin } from "./mixkit.js";
import { nasaVideoPlugin } from "./nasa.js";
import { pexelsVideoPlugin } from "./pexels.js";
import { pixabayVideoPlugin } from "./pixabay.js";
import { shutterstockVideoPlugin } from "./shutterstock.js";
import { wikimediaVideoPlugin } from "./wikimedia.js";

/**
 * All video B-roll search plugins.
 * To add a new video source: create a file in `src/plugins/videos/` exporting
 * a `VideoPlugin` and append it to this list.
 */
export const VIDEO_PLUGINS: readonly VideoPlugin[] = [
  pexelsVideoPlugin,
  pixabayVideoPlugin,
  coverrVideoPlugin,
  shutterstockVideoPlugin,
  wikimediaVideoPlugin,
  nasaVideoPlugin,
  archiveVideoPlugin,
  mixkitVideoPlugin
];
