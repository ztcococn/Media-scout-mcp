/**
 * Standalone Node 24 HTTP server for Docker / local self-hosted deployment.
 * Reuses the exact Cloudflare Worker router (`handleWorkerFetch`), stores config
 * & OAuth state in SQLite via `SqliteD1Database`, and serves the built Pages UI.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import process from "node:process";
import { maybeRunScheduledAutoTest } from "../src/autotest.js";
import type { Env } from "../src/env.js";
import { handleWorkerFetch } from "../src/index.js";
import { SqliteD1Database } from "./sqlite_d1.js";

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon"
};

function buildEnvFromProcess(db: D1Database): Env {
  const e = process.env;
  return {
    DB: db,
    MCP_AUTH_TOKEN: e["MCP_AUTH_TOKEN"],
    ADMIN_USER: e["ADMIN_USER"],
    ADMIN_PASS: e["ADMIN_PASS"],
    APP_SECRET: e["APP_SECRET"],
    OAUTH_CLIENT_ID: e["OAUTH_CLIENT_ID"],
    OAUTH_CLIENT_SECRET: e["OAUTH_CLIENT_SECRET"],
    OAUTH_REDIRECT_ALLOWLIST: e["OAUTH_REDIRECT_ALLOWLIST"],
    PUBLIC_MCP_URL: e["PUBLIC_MCP_URL"],
    ADMIN_ORIGIN: e["ADMIN_ORIGIN"],
    PEXELS_API_KEY: e["PEXELS_API_KEY"],
    PIXABAY_API_KEY: e["PIXABAY_API_KEY"],
    UNSPLASH_ACCESS_KEY: e["UNSPLASH_ACCESS_KEY"],
    OPENVERSE_API_KEY: e["OPENVERSE_API_KEY"],
    COVERR_API_KEY: e["COVERR_API_KEY"],
    ENABLE_OPENVERSE: e["ENABLE_OPENVERSE"],
    ENABLE_WIKIMEDIA: e["ENABLE_WIKIMEDIA"],
    ENABLE_CN_SEARCH: e["ENABLE_CN_SEARCH"],
    ENABLE_MIXKIT: e["ENABLE_MIXKIT"],
    ENABLE_NASA: e["ENABLE_NASA"],
    ENABLE_ARCHIVE: e["ENABLE_ARCHIVE"],
    ENABLE_ICONIFY: e["ENABLE_ICONIFY"],
    ENABLE_CLEVELAND: e["ENABLE_CLEVELAND"],
    ENABLE_IMAGES_PEXELS: e["ENABLE_IMAGES_PEXELS"],
    ENABLE_IMAGES_PIXABAY: e["ENABLE_IMAGES_PIXABAY"],
    ENABLE_IMAGES_UNSPLASH: e["ENABLE_IMAGES_UNSPLASH"],
    ENABLE_IMAGES_OPENVERSE: e["ENABLE_IMAGES_OPENVERSE"],
    ENABLE_IMAGES_WIKIMEDIA: e["ENABLE_IMAGES_WIKIMEDIA"],
    ENABLE_IMAGES_CN_WEB: e["ENABLE_IMAGES_CN_WEB"],
    ENABLE_IMAGES_NASA: e["ENABLE_IMAGES_NASA"],
    ENABLE_IMAGES_ICONIFY: e["ENABLE_IMAGES_ICONIFY"],
    ENABLE_IMAGES_CLEVELAND: e["ENABLE_IMAGES_CLEVELAND"],
    ENABLE_VIDEOS_PEXELS: e["ENABLE_VIDEOS_PEXELS"],
    ENABLE_VIDEOS_PIXABAY: e["ENABLE_VIDEOS_PIXABAY"],
    ENABLE_VIDEOS_COVERR: e["ENABLE_VIDEOS_COVERR"],
    ENABLE_VIDEOS_WIKIMEDIA: e["ENABLE_VIDEOS_WIKIMEDIA"],
    ENABLE_VIDEOS_NASA: e["ENABLE_VIDEOS_NASA"],
    ENABLE_VIDEOS_ARCHIVE: e["ENABLE_VIDEOS_ARCHIVE"],
    ENABLE_VIDEOS_MIXKIT: e["ENABLE_VIDEOS_MIXKIT"],
    ENABLE_AUDIO_OPENVERSE: e["ENABLE_AUDIO_OPENVERSE"],
    ENABLE_AUDIO_COVERR: e["ENABLE_AUDIO_COVERR"],
    ENABLE_AUDIO_MIXKIT: e["ENABLE_AUDIO_MIXKIT"],
    ENABLE_AUDIO_WIKIMEDIA: e["ENABLE_AUDIO_WIKIMEDIA"],
    HTTP_TIMEOUT_MS: e["HTTP_TIMEOUT_MS"],
    USER_AGENT: e["USER_AGENT"],
    LOG_LEVEL: e["LOG_LEVEL"]
  };
}

function isWorkerApiPath(pathname: string): boolean {
  return (
    pathname === "/health" ||
    pathname === "/mcp" ||
    pathname.startsWith("/mcp/") ||
    pathname.startsWith("/admin/api/") ||
    pathname.startsWith("/oauth/") ||
    pathname.startsWith("/.well-known/")
  );
}

function normalizeRemoteIp(raw: string | undefined): string {
  if (!raw) {
    return "";
  }
  return raw.startsWith("::ffff:") ? raw.slice(7) : raw;
}

const textEncoder = new TextEncoder();

async function readIncomingBody(req: IncomingMessage): Promise<Uint8Array<ArrayBuffer> | undefined> {
  if (req.method === "GET" || req.method === "HEAD") {
    return undefined;
  }
  const chunks: Uint8Array[] = [];
  let total = 0;
  for await (const chunk of req) {
    const bytes =
      chunk instanceof Uint8Array ? chunk : textEncoder.encode(String(chunk));
    chunks.push(bytes);
    total += bytes.byteLength;
  }
  if (total === 0) {
    return undefined;
  }
  const merged = new Uint8Array(new ArrayBuffer(total));
  let offset = 0;
  for (const part of chunks) {
    merged.set(part, offset);
    offset += part.byteLength;
  }
  return merged;
}

function toWebRequest(req: IncomingMessage, body: Uint8Array<ArrayBuffer> | undefined): Request {
  const host = req.headers.host ?? "127.0.0.1:8000";
  const protoHeader = req.headers["x-forwarded-proto"];
  const proto = typeof protoHeader === "string" ? protoHeader.split(",")[0]?.trim() || "http" : "http";
  const url = `${proto}://${host}${req.url ?? "/"}`;

  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) {
      continue;
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        headers.append(key, item);
      }
    } else {
      headers.set(key, value);
    }
  }

  const trustProxy = (process.env["TRUST_PROXY"] ?? "").trim() === "1";
  const remoteIp = normalizeRemoteIp(req.socket.remoteAddress);
  if (!trustProxy) {
    headers.delete("x-forwarded-for");
    headers.delete("x-real-ip");
    if (remoteIp) {
      headers.set("cf-connecting-ip", remoteIp);
    } else {
      headers.delete("cf-connecting-ip");
    }
  } else if (!headers.has("cf-connecting-ip") && remoteIp) {
    headers.set("cf-connecting-ip", remoteIp);
  }

  const init: RequestInit = {
    method: req.method ?? "GET",
    headers
  };
  if (body) {
    init.body = new Blob([body]);
  }

  return new Request(url, init);
}

function serveStaticAsset(staticDir: string, pathname: string): Response | undefined {
  const root = resolve(staticDir);
  if (!existsSync(root)) {
    return undefined;
  }
  const relative = pathname === "/" || pathname === "/admin" ? "index.html" : pathname.replace(/^\/+/, "");
  const target = resolve(root, relative);
  if (target !== root && !target.startsWith(`${root}${sep}`)) {
    return new Response("Forbidden", { status: 403 });
  }
  if (!existsSync(target) || !statSync(target).isFile()) {
    return undefined;
  }
  const ext = extname(target).toLowerCase();
  const contentType = CONTENT_TYPES[ext] ?? "application/octet-stream";
  const rawBytes = readFileSync(target);
  const copy = new Uint8Array(new ArrayBuffer(rawBytes.byteLength));
  copy.set(rawBytes);
  return new Response(new Blob([copy]), {
    status: 200,
    headers: { "Content-Type": contentType }
  });
}

async function writeWebResponse(webRes: Response, nodeRes: ServerResponse): Promise<void> {
  nodeRes.statusCode = webRes.status;
  webRes.headers.forEach((value, key) => {
    if (key.toLowerCase() !== "set-cookie") {
      nodeRes.setHeader(key, value);
    }
  });
  const cookies = webRes.headers.getSetCookie();
  if (cookies.length > 0) {
    nodeRes.setHeader("set-cookie", cookies);
  }
  if (!webRes.body) {
    nodeRes.end();
    return;
  }
  const ab = await webRes.arrayBuffer();
  nodeRes.end(new Uint8Array(ab));
}

export interface DockerServerOptions {
  dbPath?: string | undefined;
  migrationsDir?: string | undefined;
  staticDir?: string | undefined;
}

export function createDockerApp(options: DockerServerOptions = {}): {
  server: Server;
  db: SqliteD1Database;
  env: Env;
} {
  const dbPath = options.dbPath ?? (process.env["DB_PATH"] || "/app/data/media-scout.sqlite");
  const migrationsDir = options.migrationsDir ?? resolve(process.cwd(), "migrations");
  const staticDir = options.staticDir ?? resolve(process.cwd(), "pages/dist");

  const db = new SqliteD1Database(dbPath);
  if (existsSync(migrationsDir)) {
    db.applyMigrations(migrationsDir);
  }
  const env = buildEnvFromProcess(db);

  const server = createServer((req, res) => {
    void (async () => {
      try {
        const body = await readIncomingBody(req);
        const webReq = toWebRequest(req, body);
        const pathname = new URL(webReq.url).pathname;

        if (!isWorkerApiPath(pathname) && (webReq.method === "GET" || webReq.method === "HEAD")) {
          const staticRes = serveStaticAsset(staticDir, pathname);
          if (staticRes) {
            await writeWebResponse(staticRes, res);
            return;
          }
        }

        const workerRes = await handleWorkerFetch(webReq, env);
        await writeWebResponse(workerRes, res);
      } catch (err: unknown) {
        console.error("Unhandled Docker server error:", err);
        res.statusCode = 500;
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.end(JSON.stringify({ error: "Internal server error" }));
      }
    })();
  });

  return { server, db, env };
}

function isMainModule(): boolean {
  const entry = process.argv[1] ?? "";
  return entry.endsWith("server.ts") || entry.endsWith("server.mjs") || entry.endsWith("server.js");
}

if (isMainModule()) {
  const host = (process.env["MCP_HOST"] ?? "0.0.0.0").trim() || "0.0.0.0";
  const rawPort = process.env["MCP_PORT"] ?? process.env["PORT"] ?? "8000";
  const port = Number.parseInt(rawPort, 10) || 8000;
  const { server, db, env } = createDockerApp();
  const autoTestTimer = setInterval(() => {
    void maybeRunScheduledAutoTest(env).catch((err: unknown) => {
      console.error("Docker scheduled auto-test failed:", err);
    });
  }, 10 * 60 * 1000);
  autoTestTimer.unref();

  server.listen(port, host, () => {
    console.info(`media-scout-mcp Docker server listening on http://${host}:${port}`);
    console.info(`  MCP endpoint : http://${host}:${port}/mcp`);
    console.info(`  Admin console: http://${host}:${port}/admin`);
  });

  const shutdown = (): void => {
    clearInterval(autoTestTimer);
    server.close(() => {
      db.close();
      process.exit(0);
    });
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}
