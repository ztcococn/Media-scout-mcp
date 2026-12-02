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
  "media-scout-mcp: concurrent multi-source media search (images, icons, GIFs, video B-roll, BGM & SFX) " +
  "for AI video editing, design, and content creation agents. " +
  "Query rules: (1) Translate non-English queries into concise English keywords for search_videos, search_audio, " +
  "and image_type='icon'; use Chinese keywords only when searching Chinese/local entities via search_images. " +
  "(2) Inspect thumbnail_url / preview_images and check commercial_ok & attribution_required before downloading or publishing. " +
  "(3) If a strict filter (e.g. orientation='portrait' or multi-word query) returns 0 results, retry with broader keywords or orientation='any'.";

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
  const activeImages = registry.enabledNames("images");
  const activeVideos = registry.enabledNames("videos");
  const activeAudio = registry.enabledNames("audio");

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
        "Concurrently search images, SVG icons (image_type='icon'), and GIFs (image_type='gif') across enabled sources. " +
        `Active sources: ${activeImages.join(", ") || "none"}.`,
      inputSchema: {
        query: z
          .string()
          .describe("Search keywords. Use concise English for stock/icons/GIFs; Chinese is supported for local/Chinese entities."),
        orientation: z
          .enum(["landscape", "portrait", "square", "any"])
          .default("any")
          .describe("Target aspect ratio (icons are always square)."),
        image_type: z
          .enum(["photo", "illustration", "icon", "gif", "any"])
          .default("any")
          .describe("photo | illustration | icon | gif | any."),
        sources: z
          .string()
          .default("auto")
          .describe(`"auto" = all active sources (${activeImages.join(", ") || "none"}), or comma-separated IDs.`),
        limit: z
          .number()
          .default(10)
          .describe("Total results to return (1-30), interleaved across active sources.")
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
        "Concurrently search stock video B-roll across enabled sources. Inspect preview_images before downloading video_url. " +
        `Active sources: ${activeVideos.join(", ") || "none"}.`,
      inputSchema: {
        query: z
          .string()
          .describe("Concise English B-roll keywords (translate non-English requests into English first)."),
        orientation: z
          .enum(["landscape", "portrait", "square", "any"])
          .default("any")
          .describe("landscape | portrait | square | any. Retry with 'any' if strict orientation returns 0 results."),
        min_duration: z.number().optional().describe("Shortest clip length in seconds."),
        max_duration: z.number().optional().describe("Longest clip length in seconds."),
        quality: z
          .enum(["hd", "fhd", "4k"])
          .default("fhd")
          .describe("Preferred tier: hd (720p) | fhd (1080p) | 4k."),
        limit: z.number().default(8).describe("Total clips to return (1-20)."),
        sources: z
          .string()
          .default("auto")
          .describe(`"auto" = all active sources (${activeVideos.join(", ") || "none"}), or comma-separated IDs.`)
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
        "Concurrently search background music (BGM) and sound effects (SFX) across enabled audio sources. " +
        `Active sources: ${activeAudio.join(", ") || "none"}.`,
      inputSchema: {
        query: z
          .string()
          .describe('Concise English keywords (translate non-English requests first), e.g. "electronic", "rain ambience", "whoosh".'),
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
          .describe(`"auto" = all active sources (${activeAudio.join(", ") || "none"}), or comma-separated IDs.`)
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
