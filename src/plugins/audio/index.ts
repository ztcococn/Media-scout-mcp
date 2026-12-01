import type { AudioPlugin } from "../types.js";
import { coverrAudioPlugin } from "./coverr.js";
import { mixkitAudioPlugin } from "./mixkit.js";
import { openverseAudioPlugin } from "./openverse.js";
import { wikimediaAudioPlugin } from "./wikimedia.js";

/**
 * All audio (BGM & SFX) search plugins.
 * To add a new audio source: create a file in `src/plugins/audio/` exporting
 * an `AudioPlugin` and append it to this list.
 */
export const AUDIO_PLUGINS: readonly AudioPlugin[] = [
  openverseAudioPlugin,
  coverrAudioPlugin,
  mixkitAudioPlugin,
  wikimediaAudioPlugin
];
