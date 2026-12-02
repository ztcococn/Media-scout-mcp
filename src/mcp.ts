/**
 * Stateless MCP Streamable HTTP server for Cloudflare Workers.
 * Exposes exactly 3 search tools: search_images, search_videos, search_audio.
 * Uses Cloudflare Cache API (caches.default) when available for 10-minute edge result caching.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { CfWorkerJsonSchemaValidator } from "@modelcontextprotocol/sdk/validation/cfworker";
import { z } from "zod";
import type { SearchEnvelope } from "./aggregator.js";
import { aggregateAudio, aggregateImages, aggregateVideos, emptyEnvelope } from "./aggregator.js";
import type { Settings } from "./config.js";
import type { FetchLike } from "./http.js";
import { HttpClient } from "./http.js";
import { PluginRegistry } from "./plugins/index.js";
import { SERVICE_NAME, SERVICE_VERSION } from "./version.js";

const EDGE_CACHE_TTL_SEC = 600;

interface EdgeCacheLike {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
}

function getEdgeCache(): EdgeCacheLike | undefined {
  const g = globalThis as unknown as { caches?: { default?: EdgeCacheLike } };
  return g.caches?.default;
}

async function withEdgeCache(
  cacheKeyParts: Record<string, string | number | undefined>,
  compute: () => Promise<SearchEnvelope>
): Promise<SearchEnvelope> {
  const cache = getEdgeCache();
  if (!cache) {
    return compute();
  }

  const url = new URL("https://media-scout-cache.internal/search");
  for (const key of Object.keys(cacheKeyParts).sort()) {
    const val = cacheKeyParts[key];
    if (val !== undefined && val !== "") {
      url.searchParams.set(key, String(val));
    }
  }
  const cacheReq = new Request(url.toString(), { method: "GET" });

  try {
    const hit = await cache.match(cacheReq);
    if (hit) {
      return await hit.json<SearchEnvelope>();
    }
  } catch {
    // Cache read error — fall through to live search
  }

  const result = await compute();
  if (result.returned > 0) {
    try {
      const resp = new Response(JSON.stringify(result), {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": `public, max-age=${EDGE_CACHE_TTL_SEC}`
        }
      });
      await cache.put(cacheReq, resp);
    } catch {
      // Cache write error — non-fatal
    }
  }
  return result;
}

const INSTRUCTIONS =
  "media-scout-mcp: aggregated image / video B-roll / music & sfx search " +
  "for AI video editing agents. search_images, search_videos and search_audio " +
  "fan out to every enabled plugin concurrently and return one normalized " +
  "JSON schema each. Sources: images (pexels, pixabay, unsplash, openverse, klipy, freepik, shutterstock, " +
  "wikimedia, nasa, cleveland, met, artic, vam, inaturalist, iconify, cn_web), videos (pexels, pixabay, coverr, shutterstock, " +
  "wikimedia, nasa, archive, mixkit), audio (openverse, coverr, freesound, jamendo, epidemicsound, shutterstock, mixkit, wikimedia). " +
  "Use English keywords for overseas sources (e.g. pexels/pixabay/unsplash/klipy/freesound/jamendo/epidemicsound/freepik/shutterstock/nasa/met/artic/vam/inaturalist/mixkit/iconify/cleveland) " +
  "and Chinese keywords mainly with cn_web. Preview via thumbnail_url / preview_images first, " +
  "then fetch the direct asset URL from your client/editing environment. cn_web results carry " +
  "license=web_search_non_commercial — verify copyright before publishing.";

function textResult(payload: unknown): { content: Array<{ type: "text"; text: string }> } {
  return {
    content: [{ type: "text", text: JSON.stringify(payload) }]
  };
}

export function createMcpServer(
  settings: Settings,
  options: { fetchImpl?: FetchLike | undefined } = {}
): McpServer {
  const http = new HttpClient({
    timeoutMs: settings.httpTimeoutMs,
    userAgent: settings.userAgent,
    fetchImpl: options.fetchImpl
  });
  const registry = new PluginRegistry(settings, http);

  const server = new McpServer(
    { name: SERVICE_NAME, version: SERVICE_VERSION },
    {
      instructions: INSTRUCTIONS,
      jsonSchemaValidator: new CfWorkerJsonSchemaValidator()
    }
  );

  server.registerTool(
    "search_images",
    {
      title: "Search Images",
      description:
        "Search free images across ALL enabled sources in one call (concurrent, merged & deduplicated). " +
        "Categories via image_type: photo, illustration, icon (Iconify SVG URLs with native recolor/resize params), any (photos+illustrations, icons excluded). " +
        "Sources: pexels, pixabay, unsplash (free API keys), openverse (free key recommended), klipy (free API key, GIFs), freepik, shutterstock (paid API keys), wikimedia, nasa, cleveland, met, artic, vam, inaturalist, iconify, cn_web (keyless).",
      inputSchema: {
        query: z.string().describe("Search keywords, Chinese or English."),
        orientation: z
          .enum(["landscape", "portrait", "square", "any"])
          .default("any")
          .describe("Target aspect orientation; iconify icons are always square."),
        image_type: z
          .enum(["photo", "illustration", "icon", "any"])
          .default("any")
          .describe("photo | illustration | icon | any."),
        sources: z
          .string()
          .default("auto")
          .describe('"auto" = every enabled source, or comma-separated e.g. "pexels,pixabay", "cn_search", "wikimedia", "iconify".'),
        limit: z
          .number()
          .default(10)
          .describe("Total results to return (1-30), spread evenly across active sources.")
      }
    },
    async (args) => {
      const query = args.query.trim();
      if (!query) {
        return textResult(emptyEnvelope(query, "query must not be empty"));
      }
      const limit = Math.max(1, Math.min(Math.trunc(args.limit || 10), 30));
      const payload = await withEdgeCache(
        {
          tool: "images",
          v: SERVICE_VERSION,
          enabled: registry.enabledNames("images").join(","),
          q: query.toLowerCase(),
          orientation: args.orientation,
          image_type: args.image_type,
          sources: args.sources.trim().toLowerCase(),
          limit
        },
        () =>
          aggregateImages(registry, {
            query,
            orientation: args.orientation,
            imageType: args.image_type,
            sources: args.sources,
            limit
          })
      );
      return textResult(payload);
    }
  );

  server.registerTool(
    "search_videos",
    {
      title: "Search Videos",
      description:
        "Search free stock video B-roll across ALL enabled sources in one call (concurrent, merged & deduplicated). " +
        "Sources: pexels, pixabay, coverr (free API keys), shutterstock (paid API token), wikimedia, nasa, archive, mixkit (keyless). " +
        "ALWAYS inspect preview_images (keyframe stills) to judge content before downloading video_url.",
      inputSchema: {
        query: z.string().describe("B-roll subject keywords, Chinese or English."),
        orientation: z
          .enum(["landscape", "portrait", "square", "any"])
          .default("any")
          .describe("landscape | portrait | square | any. Note: mixkit/nasa carry no dimensions and are skipped when specific orientation is requested."),
        min_duration: z.number().optional().describe("Shortest clip length in seconds."),
        max_duration: z.number().optional().describe("Longest clip length in seconds."),
        quality: z
          .enum(["hd", "fhd", "4k"])
          .default("fhd")
          .describe("Preferred tier — hd (720p) | fhd (1080p) | 4k."),
        limit: z.number().default(8).describe("Total clips to return (1-20)."),
        sources: z
          .string()
          .default("auto")
          .describe('"auto" = every enabled video source, or comma-separated e.g. "nasa,archive", "mixkit", "pexels,pixabay".')
      }
    },
    async (args) => {
      const query = args.query.trim();
      if (!query) {
        return textResult(emptyEnvelope(query, "query must not be empty"));
      }
      const limit = Math.max(1, Math.min(Math.trunc(args.limit || 8), 20));
      const payload = await withEdgeCache(
        {
          tool: "videos",
          v: SERVICE_VERSION,
          enabled: registry.enabledNames("videos").join(","),
          q: query.toLowerCase(),
          orientation: args.orientation,
          min_duration: args.min_duration,
          max_duration: args.max_duration,
          quality: args.quality,
          sources: args.sources.trim().toLowerCase(),
          limit
        },
        () =>
          aggregateVideos(registry, {
            query,
            orientation: args.orientation,
            minDuration: args.min_duration,
            maxDuration: args.max_duration,
            quality: args.quality,
            limit,
            sources: args.sources
          })
      );
      return textResult(payload);
    }
  );

  server.registerTool(
    "search_audio",
    {
      title: "Search Audio",
      description:
        "Search free background music (BGM) and sound effects (SFX) across ALL enabled audio sources — concurrent & merged. " +
        "Sources: openverse, mixkit, wikimedia (keyless), freesound (free API key, SFX), jamendo (free Client ID, music), coverr (API key, music), epidemicsound, shutterstock (paid API keys).",
      inputSchema: {
        query: z.string().describe('Keywords, e.g. "upbeat corporate", "rain ambience", "whoosh transition".'),
        audio_type: z
          .enum(["music", "sfx", "any"])
          .default("any")
          .describe("music (BGM) | sfx (transitions/ambience) | any."),
        min_duration: z.number().optional().describe("Shortest track length in seconds."),
        max_duration: z.number().optional().describe("Longest track length in seconds."),
        limit: z.number().default(10).describe("Total tracks to return (1-30)."),
        sources: z
          .string()
          .default("auto")
          .describe('"auto" = every enabled audio source, or comma-separated e.g. "openverse,mixkit", "wikimedia", "coverr".')
      }
    },
    async (args) => {
      const query = args.query.trim();
      if (!query) {
        return textResult(emptyEnvelope(query, "query must not be empty"));
      }
      const limit = Math.max(1, Math.min(Math.trunc(args.limit || 10), 30));
      const payload = await withEdgeCache(
        {
          tool: "audio",
          v: SERVICE_VERSION,
          enabled: registry.enabledNames("audio").join(","),
          q: query.toLowerCase(),
          audio_type: args.audio_type,
          min_duration: args.min_duration,
          max_duration: args.max_duration,
          sources: args.sources.trim().toLowerCase(),
          limit
        },
        () =>
          aggregateAudio(registry, {
            query,
            audioType: args.audio_type,
            minDuration: args.min_duration,
            maxDuration: args.max_duration,
            limit,
            sources: args.sources
          })
      );
      return textResult(payload);
    }
  );

  return server;
}

export async function handleMcpRequest(
  request: Request,
  settings: Settings,
  options: { fetchImpl?: FetchLike | undefined } = {}
): Promise<Response> {
  const server = createMcpServer(settings, options);
  const transport = new WebStandardStreamableHTTPServerTransport({
    enableJsonResponse: true
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(request);
  } finally {
    await server.close();
  }
}
