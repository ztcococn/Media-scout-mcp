/**
 * Cloudflare D1 persistence layer for provider keys, admin probe rate limits,
 * OAuth state, IP blacklists, and rate/brute-force counters.
 *
 * Includes short-TTL per-D1-instance in-memory caching for read-heavy config and
 * blacklist lookups, and avoids write-on-read cleanup to preserve D1 free-tier quotas.
 */
import type { ConfigurableKey, InternalConfigKey } from "./config.js";
import { isBooleanConfigKey, isConfigurableKey, isPersistedConfigKey } from "./config.js";

export interface ProbeThrottleResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

export interface BlacklistEntry {
  ip: string;
  reason: string;
  source: "manual" | "auto_bruteforce";
  expires_at: number;
  created_at: number;
}

const READ_CACHE_TTL_MS = 20_000;

interface ConfigCacheEntry {
  expiresAt: number;
  data: Record<string, string>;
}

interface BlacklistCacheEntry {
  expiresAt: number;
  entries: BlacklistEntry[];
}

const configCache = new WeakMap<D1Database, ConfigCacheEntry>();
const blacklistCache = new WeakMap<D1Database, BlacklistCacheEntry>();

function invalidateConfigCache(db: D1Database): void {
  configCache.delete(db);
}

function invalidateBlacklistCache(db: D1Database): void {
  blacklistCache.delete(db);
}

/** Load all persisted config entries from D1 (both configurable keys and internal keys). */
export async function loadConfigFromD1(db: D1Database): Promise<Record<string, string>> {
  const nowMs = Date.now();
  const cached = configCache.get(db);
  if (cached && cached.expiresAt > nowMs) {
    return { ...cached.data };
  }

  const result = await db
    .prepare("SELECT key, value FROM provider_config")
    .all<{ key: string; value: string }>();

  const out: Record<string, string> = {};
  for (const row of result.results) {
    if (typeof row.key === "string" && typeof row.value === "string" && isPersistedConfigKey(row.key)) {
      out[row.key] = row.value;
    }
  }

  configCache.set(db, { expiresAt: nowMs + READ_CACHE_TTL_MS, data: out });
  return { ...out };
}

function upsertConfigStmt(db: D1Database, key: string, value: string): D1PreparedStatement {
  return db
    .prepare(
      "INSERT INTO provider_config (key, value, updated_at) VALUES (?1, ?2, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) " +
        "ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at"
    )
    .bind(key, value);
}

/**
 * Persist updated keys into D1 inside a batch.
 * Empty strings delete the stored key (except boolean flags which store "true"|"false").
 */
export async function saveConfigToD1(
  db: D1Database,
  updates: Partial<Record<ConfigurableKey, string>>
): Promise<void> {
  const statements: D1PreparedStatement[] = [];
  for (const [key, value] of Object.entries(updates)) {
    if (!isConfigurableKey(key) || value === undefined) {
      continue;
    }
    if (!isBooleanConfigKey(key) && value === "") {
      statements.push(db.prepare("DELETE FROM provider_config WHERE key = ?1").bind(key));
    } else {
      statements.push(upsertConfigStmt(db, key, value));
    }
  }

  if (statements.length > 0) {
    await db.batch(statements);
    invalidateConfigCache(db);
  }

  if ("oauth_client_id" in updates || "oauth_client_secret" in updates) {
    await db.batch([
      db.prepare("DELETE FROM oauth_tokens"),
      db.prepare("DELETE FROM oauth_codes")
    ]);
  }
}

/** Persist internal auth/session entries (admin_user, admin_pass_hash, app_secret_internal). */
export async function saveInternalConfigToD1(
  db: D1Database,
  updates: Partial<Record<InternalConfigKey, string>>
): Promise<void> {
  const statements: D1PreparedStatement[] = [];
  for (const [key, value] of Object.entries(updates)) {
    if (value === undefined) {
      continue;
    }
    if (value === "") {
      statements.push(db.prepare("DELETE FROM provider_config WHERE key = ?1").bind(key));
    } else {
      statements.push(upsertConfigStmt(db, key, value));
    }
  }
  if (statements.length > 0) {
    await db.batch(statements);
    invalidateConfigCache(db);
  }
}

export interface OAuthCodeRecord {
  code: string;
  client_id: string;
  redirect_uri: string;
  code_challenge: string;
  code_challenge_method: string;
  scope: string;
  expires_at: number;
}

export interface OAuthTokenRecord {
  token_hash: string;
  token_type: "access" | "refresh";
  client_id: string;
  scope: string;
  expires_at: number;
  created_at: number;
}

export async function storeOAuthCode(db: D1Database, record: OAuthCodeRecord): Promise<void> {
  const nowSec = Math.floor(Date.now() / 1000);
  await db.batch([
    db.prepare("DELETE FROM oauth_codes WHERE expires_at < ?1").bind(nowSec),
    db
      .prepare(
        "INSERT INTO oauth_codes (code, client_id, redirect_uri, code_challenge, code_challenge_method, scope, expires_at) " +
          "VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)"
      )
      .bind(
        record.code,
        record.client_id,
        record.redirect_uri,
        record.code_challenge,
        record.code_challenge_method,
        record.scope,
        record.expires_at
      )
  ]);
}

export async function consumeOAuthCode(
  db: D1Database,
  code: string
): Promise<OAuthCodeRecord | null> {
  const row = await db
    .prepare(
      "SELECT code, client_id, redirect_uri, code_challenge, code_challenge_method, scope, expires_at " +
        "FROM oauth_codes WHERE code = ?1"
    )
    .bind(code)
    .first<OAuthCodeRecord>();

  if (!row) {
    return null;
  }

  await db.prepare("DELETE FROM oauth_codes WHERE code = ?1").bind(code).run();
  return row;
}

export async function storeOAuthToken(db: D1Database, record: OAuthTokenRecord): Promise<void> {
  const nowSec = Math.floor(Date.now() / 1000);
  await db.batch([
    db.prepare("DELETE FROM oauth_tokens WHERE expires_at < ?1").bind(nowSec),
    db
      .prepare(
        "INSERT INTO oauth_tokens (token_hash, token_type, client_id, scope, expires_at, created_at) " +
          "VALUES (?1, ?2, ?3, ?4, ?5, ?6) " +
          "ON CONFLICT(token_hash) DO UPDATE SET expires_at = excluded.expires_at, scope = excluded.scope"
      )
      .bind(
        record.token_hash,
        record.token_type,
        record.client_id,
        record.scope,
        record.expires_at,
        record.created_at
      )
  ]);
}

export async function findOAuthToken(
  db: D1Database,
  tokenHash: string,
  expectedType?: "access" | "refresh"
): Promise<OAuthTokenRecord | null> {
  const sql = expectedType
    ? "SELECT token_hash, token_type, client_id, scope, expires_at, created_at FROM oauth_tokens WHERE token_hash = ?1 AND token_type = ?2"
    : "SELECT token_hash, token_type, client_id, scope, expires_at, created_at FROM oauth_tokens WHERE token_hash = ?1";
  const stmt = expectedType ? db.prepare(sql).bind(tokenHash, expectedType) : db.prepare(sql).bind(tokenHash);
  return stmt.first<OAuthTokenRecord>();
}

export async function deleteOAuthToken(db: D1Database, tokenHash: string): Promise<void> {
  await db.prepare("DELETE FROM oauth_tokens WHERE token_hash = ?1").bind(tokenHash).run();
}

/**
 * Atomically claim a per-source probe cooldown slot in D1 using a conditional UPSERT.
 * Works across concurrent Worker isolates without race conditions.
 */
export async function claimProbeThrottle(
  db: D1Database,
  source: string,
  cooldownSeconds = 30,
  nowMs = Date.now()
): Promise<ProbeThrottleResult> {
  const nowSec = Math.floor(nowMs / 1000);
  const cutoff = nowSec - cooldownSeconds;

  const updateRes = await db
    .prepare(
      "INSERT INTO admin_probe_throttle (source, last_probed_at) VALUES (?1, ?2) " +
        "ON CONFLICT(source) DO UPDATE SET last_probed_at = excluded.last_probed_at " +
        "WHERE admin_probe_throttle.last_probed_at <= ?3"
    )
    .bind(source, nowSec, cutoff)
    .run();

  if ((updateRes.meta.changes ?? 0) > 0) {
    return { allowed: true, retryAfterSeconds: 0 };
  }

  const row = await db
    .prepare("SELECT last_probed_at FROM admin_probe_throttle WHERE source = ?1")
    .bind(source)
    .first<{ last_probed_at: number }>();

  const lastProbed = row?.last_probed_at ?? nowSec;
  const retryAfter = Math.max(1, cooldownSeconds - (nowSec - lastProbed));
  return { allowed: false, retryAfterSeconds: retryAfter };
}

/**
 * Read active IP blacklist entries without mutating D1 on every request.
 * Expired entries are filtered in SQL/memory and pruned lazily during writes.
 */
export async function listActiveBlacklistEntries(
  db: D1Database,
  nowSec = Math.floor(Date.now() / 1000)
): Promise<BlacklistEntry[]> {
  const nowMs = Date.now();
  const cached = blacklistCache.get(db);
  if (cached && cached.expiresAt > nowMs) {
    return cached.entries.filter((e) => e.expires_at === 0 || e.expires_at > nowSec);
  }

  const res = await db
    .prepare(
      "SELECT ip, reason, source, expires_at, created_at FROM ip_blacklist " +
        "WHERE expires_at = 0 OR expires_at > ?1 ORDER BY created_at DESC"
    )
    .bind(nowSec)
    .all<BlacklistEntry>();

  blacklistCache.set(db, { expiresAt: nowMs + READ_CACHE_TTL_MS, entries: res.results });
  return [...res.results];
}

export async function upsertBlacklistEntry(db: D1Database, entry: BlacklistEntry): Promise<void> {
  const nowSec = Math.floor(Date.now() / 1000);
  await db.batch([
    db.prepare("DELETE FROM ip_blacklist WHERE expires_at > 0 AND expires_at <= ?1").bind(nowSec),
    db
      .prepare(
        "INSERT INTO ip_blacklist (ip, reason, source, expires_at, created_at) VALUES (?1, ?2, ?3, ?4, ?5) " +
          "ON CONFLICT(ip) DO UPDATE SET reason = excluded.reason, source = excluded.source, expires_at = excluded.expires_at, created_at = excluded.created_at"
      )
      .bind(entry.ip, entry.reason, entry.source, entry.expires_at, entry.created_at)
  ]);
  invalidateBlacklistCache(db);
}

export async function deleteBlacklistEntry(db: D1Database, ip: string): Promise<void> {
  await db.batch([
    db.prepare("DELETE FROM ip_blacklist WHERE ip = ?1").bind(ip),
    db.prepare("DELETE FROM ip_rate_counters WHERE ip = ?1 AND bucket = 'auth_fail'").bind(ip)
  ]);
  invalidateBlacklistCache(db);
}

/**
 * Increment a sliding-window IP counter in a single D1 round-trip using SQLite RETURNING.
 */
export async function incrementIpCounter(
  db: D1Database,
  ip: string,
  bucket: string,
  windowSec: number,
  nowSec = Math.floor(Date.now() / 1000)
): Promise<{ count: number; windowStart: number }> {
  const cutoff = nowSec - windowSec;
  const row = await db
    .prepare(
      "INSERT INTO ip_rate_counters (ip, bucket, window_start, count) VALUES (?1, ?2, ?3, 1) " +
        "ON CONFLICT(ip, bucket) DO UPDATE SET " +
        "count = CASE WHEN ip_rate_counters.window_start <= ?4 THEN 1 ELSE ip_rate_counters.count + 1 END, " +
        "window_start = CASE WHEN ip_rate_counters.window_start <= ?4 THEN ?3 ELSE ip_rate_counters.window_start END " +
        "RETURNING count, window_start"
    )
    .bind(ip, bucket, nowSec, cutoff)
    .first<{ count: number; window_start: number }>();

  return {
    count: row?.count ?? 1,
    windowStart: row?.window_start ?? nowSec
  };
}

export async function clearIpCounter(db: D1Database, ip: string, bucket: string): Promise<void> {
  await db.prepare("DELETE FROM ip_rate_counters WHERE ip = ?1 AND bucket = ?2").bind(ip, bucket).run();
}
