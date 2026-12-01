/**
 * Edge/Docker IP security guard:
 * - IP blacklist (exact IPv4/IPv6 + IPv4 CIDR)
 * - Known vulnerability-scanner / aggressive crawler detection
 * - Isolate-local in-memory sliding-window per-IP rate limiting (zero D1 writes on normal traffic)
 * - Automatic temporary IP ban on repeated auth failures (anti-bruteforce, persisted in D1)
 */
import type { Settings } from "./config.js";
import type { BlacklistEntry } from "./db.js";
import {
  clearIpCounter,
  incrementIpCounter,
  listActiveBlacklistEntries,
  upsertBlacklistEntry
} from "./db.js";
import type { Env } from "./env.js";

const SCANNER_UA_RE =
  /(sqlmap|nikto|nmap|masscan|zgrab|dirbuster|gobuster|wpscan|acunetix|nessus|nuclei|hydra|medusa|scrapy|havij|netsparker)/i;

const TRAP_PATHS = [
  "/.env",
  "/.git",
  "/.aws",
  "/wp-login.php",
  "/wp-admin",
  "/xmlrpc.php",
  "/phpmyadmin",
  "/actuator",
  "/vendor/phpunit"
] as const;

interface MemoryRateEntry {
  windowStart: number;
  count: number;
}

const MAX_RATE_BUCKETS = 2048;
const memoryRateMap = new Map<string, MemoryRateEntry>();

function incrementMemoryRateCounter(
  key: string,
  windowSec: number,
  nowSec: number
): MemoryRateEntry {
  if (memoryRateMap.size >= MAX_RATE_BUCKETS) {
    const cutoff = nowSec - windowSec;
    for (const [k, v] of memoryRateMap.entries()) {
      if (v.windowStart <= cutoff) {
        memoryRateMap.delete(k);
      }
    }
    if (memoryRateMap.size >= MAX_RATE_BUCKETS) {
      memoryRateMap.clear();
    }
  }

  const existing = memoryRateMap.get(key);
  if (!existing || existing.windowStart <= nowSec - windowSec) {
    const fresh: MemoryRateEntry = { windowStart: nowSec, count: 1 };
    memoryRateMap.set(key, fresh);
    return fresh;
  }
  existing.count += 1;
  return existing;
}

export function extractClientIp(request: Request): string {
  const cfIp = (request.headers.get("cf-connecting-ip") ?? "").trim();
  if (cfIp) {
    return normalizeIp(cfIp);
  }
  const forwarded = (request.headers.get("x-forwarded-for") ?? "").split(",")[0]?.trim() ?? "";
  if (forwarded) {
    return normalizeIp(forwarded);
  }
  const realIp = (request.headers.get("x-real-ip") ?? "").trim();
  if (realIp) {
    return normalizeIp(realIp);
  }
  const hostname = new URL(request.url).hostname;
  if (hostname === "127.0.0.1" || hostname === "localhost" || hostname === "::1") {
    return hostname === "localhost" ? "127.0.0.1" : hostname;
  }
  return "unknown";
}

function normalizeIp(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  return trimmed.startsWith("::ffff:") ? trimmed.slice(7) : trimmed;
}

function parseIpv4Int(ip: string): number | undefined {
  const parts = ip.split(".");
  if (parts.length !== 4) {
    return undefined;
  }
  let out = 0;
  for (const part of parts) {
    if (!/^\d+$/.test(part)) {
      return undefined;
    }
    const octet = Number.parseInt(part, 10);
    if (octet < 0 || octet > 255) {
      return undefined;
    }
    out = ((out << 8) | octet) >>> 0;
  }
  return out;
}

export function isValidBlacklistTarget(raw: string): string | undefined {
  const cleaned = normalizeIp(raw);
  if (!cleaned || cleaned.length > 64) {
    return undefined;
  }
  if (cleaned.includes("/")) {
    const [base, prefixRaw, extra] = cleaned.split("/");
    if (!base || !prefixRaw || extra !== undefined || !/^\d+$/.test(prefixRaw)) {
      return undefined;
    }
    const prefix = Number.parseInt(prefixRaw, 10);
    if (parseIpv4Int(base) !== undefined && prefix >= 0 && prefix <= 32) {
      return `${base}/${prefix}`;
    }
    return undefined;
  }
  if (parseIpv4Int(cleaned) !== undefined) {
    return cleaned;
  }
  if (cleaned.includes(":") && /^[0-9a-f:]+$/.test(cleaned)) {
    return cleaned;
  }
  return undefined;
}

export function ipMatchesRule(clientIp: string, rule: string): boolean {
  const ip = normalizeIp(clientIp);
  const target = normalizeIp(rule);
  if (!ip || !target) {
    return false;
  }
  if (ip === target) {
    return true;
  }
  if (target.includes("/")) {
    const [base, prefixRaw] = target.split("/");
    const ipInt = parseIpv4Int(ip);
    const baseInt = base ? parseIpv4Int(base) : undefined;
    const prefix = prefixRaw ? Number.parseInt(prefixRaw, 10) : -1;
    if (ipInt === undefined || baseInt === undefined || prefix < 0 || prefix > 32) {
      return false;
    }
    if (prefix === 0) {
      return true;
    }
    const mask = (0xffffffff << (32 - prefix)) >>> 0;
    return (ipInt & mask) === (baseInt & mask);
  }
  return false;
}

export function isTrapPath(pathname: string): boolean {
  const lower = pathname.toLowerCase();
  return TRAP_PATHS.some((prefix) => lower === prefix || lower.startsWith(`${prefix}/`));
}

export function detectMaliciousCrawler(request: Request, pathname: string): string | undefined {
  if (isTrapPath(pathname)) {
    return `blocked scanner trap path (${pathname})`;
  }
  const ua = request.headers.get("user-agent") ?? "";
  if (ua && SCANNER_UA_RE.test(ua)) {
    return "blocked known scanner/crawler User-Agent";
  }
  return undefined;
}

export type SecurityCheckResult =
  | { allowed: true; clientIp: string }
  | { allowed: false; clientIp: string; response: Response };

export async function enforceIpSecurity(params: {
  request: Request;
  env: Env;
  settings: Settings;
  rateBucket: "admin" | "mcp" | "oauth" | "auth";
  rateMultiplier?: number | undefined;
}): Promise<SecurityCheckResult> {
  const { request, env, settings, rateBucket } = params;
  const clientIp = extractClientIp(request);
  const pathname = new URL(request.url).pathname;
  const nowSec = Math.floor(Date.now() / 1000);

  const blacklist = await listActiveBlacklistEntries(env.DB, nowSec);
  const matched = blacklist.find((entry) => ipMatchesRule(clientIp, entry.ip));
  if (matched) {
    const headers: Record<string, string> = { "Content-Type": "application/json; charset=utf-8" };
    if (matched.expires_at > 0) {
      headers["Retry-After"] = String(Math.max(1, matched.expires_at - nowSec));
    }
    return {
      allowed: false,
      clientIp,
      response: new Response(
        JSON.stringify({
          error: "access denied: IP is blacklisted",
          reason: matched.reason || matched.source,
          expires_at: matched.expires_at
        }),
        { status: 403, headers }
      )
    };
  }

  if (settings.security.blockCrawlers) {
    const crawlerReason = detectMaliciousCrawler(request, pathname);
    if (crawlerReason) {
      if (settings.security.bruteforceEnabled && clientIp !== "unknown" && isTrapPath(pathname)) {
        await recordAuthFailure(env, settings, clientIp, crawlerReason);
      }
      return {
        allowed: false,
        clientIp,
        response: Response.json({ error: crawlerReason }, { status: 403 })
      };
    }
  }

  if (settings.security.rateLimitEnabled && clientIp !== "unknown") {
    const limit = Math.max(
      1,
      Math.round(settings.security.rateLimitRpm * (params.rateMultiplier ?? 1))
    );
    const counter = incrementMemoryRateCounter(`${clientIp}:${rateBucket}`, 60, nowSec);
    if (counter.count > limit) {
      const retryAfter = Math.max(1, 60 - (nowSec - counter.windowStart));
      return {
        allowed: false,
        clientIp,
        response: new Response(
          JSON.stringify({
            error: `rate limit exceeded (${counter.count}/${limit} req/min for ${rateBucket})`
          }),
          {
            status: 429,
            headers: {
              "Content-Type": "application/json; charset=utf-8",
              "Retry-After": String(retryAfter)
            }
          }
        )
      };
    }
  }

  return { allowed: true, clientIp };
}

export async function recordAuthFailure(
  env: Env,
  settings: Settings,
  clientIp: string,
  reason = "auto: repeated authentication failures"
): Promise<boolean> {
  if (!settings.security.bruteforceEnabled || !clientIp || clientIp === "unknown") {
    return false;
  }
  const nowSec = Math.floor(Date.now() / 1000);
  const counter = await incrementIpCounter(env.DB, clientIp, "auth_fail", 600, nowSec);
  if (counter.count >= settings.security.bruteforceMaxFailures) {
    const entry: BlacklistEntry = {
      ip: clientIp,
      reason,
      source: "auto_bruteforce",
      expires_at: nowSec + settings.security.bruteforceBanSeconds,
      created_at: nowSec
    };
    await upsertBlacklistEntry(env.DB, entry);
    await clearIpCounter(env.DB, clientIp, "auth_fail");
    return true;
  }
  return false;
}

export async function clearAuthFailures(env: Env, clientIp: string): Promise<void> {
  if (!clientIp || clientIp === "unknown") {
    return;
  }
  await clearIpCounter(env.DB, clientIp, "auth_fail");
}
