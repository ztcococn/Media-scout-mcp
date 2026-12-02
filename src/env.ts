/**
 * Cloudflare Worker environment bindings and secrets.
 */
export interface Env {
  DB: D1Database;
  ASSETS?: Fetcher | undefined;
  MCP_AUTH_TOKEN?: string | undefined;
  ADMIN_USER?: string | undefined;
  ADMIN_PASS?: string | undefined;
  APP_SECRET?: string | undefined;
  OAUTH_CLIENT_ID?: string | undefined;
  OAUTH_CLIENT_SECRET?: string | undefined;
  OAUTH_REDIRECT_ALLOWLIST?: string | undefined;
  PUBLIC_MCP_URL?: string | undefined;
  ADMIN_ORIGIN?: string | undefined;

  PEXELS_API_KEY?: string | undefined;
  PIXABAY_API_KEY?: string | undefined;
  UNSPLASH_ACCESS_KEY?: string | undefined;
  OPENVERSE_API_KEY?: string | undefined;
  COVERR_API_KEY?: string | undefined;
  FREESOUND_API_KEY?: string | undefined;
  JAMENDO_CLIENT_ID?: string | undefined;
  FREEPIK_API_KEY?: string | undefined;
  SHUTTERSTOCK_API_TOKEN?: string | undefined;
  KLIPY_API_KEY?: string | undefined;
  EPIDEMIC_SOUND_API_KEY?: string | undefined;

  ENABLE_OPENVERSE?: string | undefined;
  ENABLE_WIKIMEDIA?: string | undefined;
  ENABLE_CN_SEARCH?: string | undefined;
  ENABLE_MIXKIT?: string | undefined;
  ENABLE_NASA?: string | undefined;
  ENABLE_ARCHIVE?: string | undefined;
  ENABLE_ICONIFY?: string | undefined;
  ENABLE_CLEVELAND?: string | undefined;
  ENABLE_MET?: string | undefined;
  ENABLE_ARTIC?: string | undefined;
  ENABLE_VAM?: string | undefined;
  ENABLE_INATURALIST?: string | undefined;

  ENABLE_IMAGES_PEXELS?: string | undefined;
  ENABLE_IMAGES_PIXABAY?: string | undefined;
  ENABLE_IMAGES_UNSPLASH?: string | undefined;
  ENABLE_IMAGES_OPENVERSE?: string | undefined;
  ENABLE_IMAGES_WIKIMEDIA?: string | undefined;
  ENABLE_IMAGES_CN_WEB?: string | undefined;
  ENABLE_IMAGES_NASA?: string | undefined;
  ENABLE_IMAGES_ICONIFY?: string | undefined;
  ENABLE_IMAGES_CLEVELAND?: string | undefined;
  ENABLE_IMAGES_FREEPIK?: string | undefined;
  ENABLE_IMAGES_SHUTTERSTOCK?: string | undefined;
  ENABLE_IMAGES_KLIPY?: string | undefined;
  ENABLE_IMAGES_MET?: string | undefined;
  ENABLE_IMAGES_ARTIC?: string | undefined;
  ENABLE_IMAGES_VAM?: string | undefined;
  ENABLE_IMAGES_INATURALIST?: string | undefined;

  ENABLE_VIDEOS_PEXELS?: string | undefined;
  ENABLE_VIDEOS_PIXABAY?: string | undefined;
  ENABLE_VIDEOS_COVERR?: string | undefined;
  ENABLE_VIDEOS_WIKIMEDIA?: string | undefined;
  ENABLE_VIDEOS_NASA?: string | undefined;
  ENABLE_VIDEOS_ARCHIVE?: string | undefined;
  ENABLE_VIDEOS_MIXKIT?: string | undefined;
  ENABLE_VIDEOS_SHUTTERSTOCK?: string | undefined;

  ENABLE_AUDIO_OPENVERSE?: string | undefined;
  ENABLE_AUDIO_COVERR?: string | undefined;
  ENABLE_AUDIO_MIXKIT?: string | undefined;
  ENABLE_AUDIO_WIKIMEDIA?: string | undefined;
  ENABLE_AUDIO_FREESOUND?: string | undefined;
  ENABLE_AUDIO_JAMENDO?: string | undefined;
  ENABLE_AUDIO_SHUTTERSTOCK?: string | undefined;
  ENABLE_AUDIO_EPIDEMICSOUND?: string | undefined;

  HTTP_TIMEOUT_MS?: string | undefined;
  USER_AGENT?: string | undefined;
  LOG_LEVEL?: string | undefined;
}
