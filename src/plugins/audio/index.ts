import type { AudioPlugin } from "../types.js";
import { coverrAudioPlugin } from "./coverr.js";
import { epidemicSoundAudioPlugin } from "./epidemicsound.js";
import { freesoundAudioPlugin } from "./freesound.js";
import { jamendoAudioPlugin } from "./jamendo.js";
import { mixkitAudioPlugin } from "./mixkit.js";
import { openverseAudioPlugin } from "./openverse.js";
import { shutterstockAudioPlugin } from "./shutterstock.js";
import { wikimediaAudioPlugin } from "./wikimedia.js";

/**
 * All audio (BGM & SFX) search plugins.
 * To add a new audio source: create a file in `src/plugins/audio/` exporting
 * an `AudioPlugin` and append it to this list.
 */
export const AUDIO_PLUGINS: readonly AudioPlugin[] = [
  openverseAudioPlugin,
  coverrAudioPlugin,
  freesoundAudioPlugin,
  jamendoAudioPlugin,
  epidemicSoundAudioPlugin,
  shutterstockAudioPlugin,
  mixkitAudioPlugin,
  wikimediaAudioPlugin
];
