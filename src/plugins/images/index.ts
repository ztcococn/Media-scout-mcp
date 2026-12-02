import type { ImagePlugin } from "../types.js";
import { clevelandImagePlugin } from "./cleveland.js";
import { cnWebImagePlugin } from "./cn_web.js";
import { freepikImagePlugin } from "./freepik.js";
import { iconifyImagePlugin } from "./iconify.js";
import { nasaImagePlugin } from "./nasa.js";
import { openverseImagePlugin } from "./openverse.js";
import { pexelsImagePlugin } from "./pexels.js";
import { pixabayImagePlugin } from "./pixabay.js";
import { shutterstockImagePlugin } from "./shutterstock.js";
import { unsplashImagePlugin } from "./unsplash.js";
import { wikimediaImagePlugin } from "./wikimedia.js";

/**
 * All image search plugins.
 * To add a new image source: create a file in `src/plugins/images/` exporting
 * an `ImagePlugin` and append it to this list.
 */
export const IMAGE_PLUGINS: readonly ImagePlugin[] = [
  pexelsImagePlugin,
  pixabayImagePlugin,
  unsplashImagePlugin,
  openverseImagePlugin,
  freepikImagePlugin,
  shutterstockImagePlugin,
  wikimediaImagePlugin,
  cnWebImagePlugin,
  nasaImagePlugin,
  iconifyImagePlugin,
  clevelandImagePlugin
];
