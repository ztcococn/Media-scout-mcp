/**
 * Constant-time token verification, PBKDF2 password hashing, and HMAC session cookies.
 */

import type { Settings } from "./config.js";
import { saveInternalConfigToD1 } from "./db.js";
import type { Env } from "./env.js";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const ADMIN_SESSION_COOKIE = "ms_admin_session";
export const ADMIN_SESSION_TTL_SEC = 86400;
const PBKDF2_ITERATIONS = 40_000;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> | undefined {
  if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) {
    return undefined;
  }
  const out = new Uint8Array(new ArrayBuffer(hex.length / 2));
  for (let i = 0; i < hex.length; i += 2) {
    out[i / 2] = Number.parseInt(hex.slice(i, i + 2), 16);
  }
  return out;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(input: string): Uint8Array<ArrayBuffer> | undefined {
  try {
    const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((input.length + 3) % 4);
    const binary = atob(padded);
    const out = new Uint8Array(new ArrayBuffer(binary.length));
    for (let i = 0; i < binary.length; i++) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return undefined;
  }
}

export function constantTimeEqual(a: string, b: string): boolean {
  const bytesA = encoder.encode(a);
  const bytesB = encoder.encode(b);
  const maxLen = Math.max(bytesA.length, bytesB.length);
  let diff = bytesA.length ^ bytesB.length;
  for (let i = 0; i < maxLen; i++) {
    const byteA = bytesA[i] ?? 0;
    const byteB = bytesB[i] ?? 0;
    diff |= byteA ^ byteB;
  }
  return diff === 0;
}

export function verifyBearerToken(authHeader: string | null, expectedToken: string): boolean {
  if (!expectedToken) {
    return true;
  }
  if (!authHeader) {
    return false;
  }
  return constantTimeEqual(authHeader, `Bearer ${expectedToken}`);
}

export function extractBearerToken(authHeader: string | null): string | undefined {
  if (!authHeader) {
    return undefined;
  }
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  return match?.[1]?.trim() || undefined;
}

export function getCookieValue(request: Request, name: string): string {
  const cookieHeader = request.headers.get("cookie") ?? "";
  for (const part of cookieHeader.split(";")) {
    const eqIdx = part.indexOf("=");
    if (eqIdx === -1) {
      continue;
    }
    const key = part.slice(0, eqIdx).trim();
    if (key === name) {
      return part.slice(eqIdx + 1).trim();
    }
  }
  return "";
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(input));
  return bytesToHex(new Uint8Array(digest));
}

export async function sha256Base64Url(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(input));
  return bytesToBase64Url(new Uint8Array(digest));
}

export function randomToken(byteLength = 24): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

/** Hash an admin password with PBKDF2-SHA256 and a random 16-byte salt. */
export async function hashAdminPassword(password: string): Promise<string> {
  const salt = new Uint8Array(new ArrayBuffer(16));
  crypto.getRandomValues(salt);
  const keyMaterial = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, [
    "deriveBits"
  ]);
  const derived = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: PBKDF2_ITERATIONS },
    keyMaterial,
    256
  );
  return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(new Uint8Array(derived))}`;
}

/** Verify a candidate password against a stored PBKDF2-SHA256 hash. */
export async function verifyAdminPasswordHash(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2_sha256") {
    return false;
  }
  const iterations = Number.parseInt(parts[1] ?? "", 10);
  const salt = hexToBytes(parts[2] ?? "");
  const expectedHex = parts[3] ?? "";
  if (!Number.isFinite(iterations) || iterations < 1000 || iterations > 1_000_000 || !salt || !expectedHex) {
    return false;
  }
  const keyMaterial = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, [
    "deriveBits"
  ]);
  const derived = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    keyMaterial,
    256
  );
  return constantTimeEqual(bytesToHex(new Uint8Array(derived)), expectedHex.toLowerCase());
}

async function hmacSignBase64Url(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(data));
  return bytesToBase64Url(new Uint8Array(sig));
}

interface AdminSessionPayload {
  sub: string;
  ver: string;
  iat: number;
  exp: number;
}

export async function createAdminSessionCookie(params: {
  username: string;
  credentialVersion: string;
  secret: string;
  isHttps: boolean;
  ttlSec?: number | undefined;
}): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  const ttlSec = params.ttlSec ?? ADMIN_SESSION_TTL_SEC;
  const payload: AdminSessionPayload = {
    sub: params.username,
    ver: params.credentialVersion,
    iat: nowSec,
    exp: nowSec + ttlSec
  };
  const encodedPayload = bytesToBase64Url(encoder.encode(JSON.stringify(payload)));
  const signature = await hmacSignBase64Url(params.secret, encodedPayload);
  const token = `${encodedPayload}.${signature}`;

  const attrs = [
    `${ADMIN_SESSION_COOKIE}=${token}`,
    "HttpOnly",
    "SameSite=Lax",
    "Path=/",
    `Max-Age=${ttlSec}`
  ];
  if (params.isHttps) {
    attrs.push("Secure");
  }
  return attrs.join("; ");
}

export function clearAdminSessionCookie(isHttps: boolean): string {
  const attrs = [
    `${ADMIN_SESSION_COOKIE}=`,
    "HttpOnly",
    "SameSite=Lax",
    "Path=/",
    "Max-Age=0"
  ];
  if (isHttps) {
    attrs.push("Secure");
  }
  return attrs.join("; ");
}

export async function verifyAdminSessionCookie(params: {
  request: Request;
  expectedUser: string;
  credentialVersion: string;
  secret: string;
}): Promise<string | undefined> {
  if (!params.secret || !params.expectedUser) {
    return undefined;
  }
  const token = getCookieValue(params.request, ADMIN_SESSION_COOKIE);
  if (!token) {
    return undefined;
  }
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) {
    return undefined;
  }
  const encodedPayload = token.slice(0, dotIdx);
  const signature = token.slice(dotIdx + 1);
  if (!signature) {
    return undefined;
  }
  const expectedSig = await hmacSignBase64Url(params.secret, encodedPayload);
  if (!constantTimeEqual(signature, expectedSig)) {
    return undefined;
  }

  const rawBytes = base64UrlToBytes(encodedPayload);
  if (!rawBytes) {
    return undefined;
  }
  try {
    const parsed = JSON.parse(decoder.decode(rawBytes)) as Partial<AdminSessionPayload>;
    const nowSec = Math.floor(Date.now() / 1000);
    if (
      typeof parsed.sub !== "string" ||
      typeof parsed.ver !== "string" ||
      typeof parsed.exp !== "number" ||
      parsed.exp < nowSec
    ) {
      return undefined;
    }
    if (
      !constantTimeEqual(parsed.sub, params.expectedUser) ||
      !constantTimeEqual(parsed.ver, params.credentialVersion)
    ) {
      return undefined;
    }
    return parsed.sub;
  } catch {
    return undefined;
  }
}

export function hasPasswordAccount(settings: Settings): boolean {
  return Boolean(settings.adminUser && (settings.adminPassEnv || settings.adminPassHash));
}

export async function credentialVersionOf(settings: Settings): Promise<string> {
  const raw = `${settings.adminUser}:${settings.adminFromEnv ? settings.adminPassEnv : settings.adminPassHash}`;
  const full = await sha256Hex(raw);
  return full.slice(0, 16);
}

export async function ensureAppSecret(env: Env, settings: Settings): Promise<string> {
  if (settings.appSecret) {
    return settings.appSecret;
  }
  const generated = randomToken(32);
  await saveInternalConfigToD1(env.DB, { app_secret_internal: generated });
  return generated;
}

export async function verifyAdminCredentials(
  settings: Settings,
  username: string,
  password: string
): Promise<boolean> {
  if (!hasPasswordAccount(settings)) {
    return false;
  }
  const userOk = Boolean(username && constantTimeEqual(username, settings.adminUser));
  if (!userOk || !password) {
    return false;
  }
  if (settings.adminFromEnv) {
    return constantTimeEqual(password, settings.adminPassEnv);
  }
  if (settings.adminPassHash) {
    return verifyAdminPasswordHash(password, settings.adminPassHash);
  }
  return false;
}

export async function verifyAdminAccess(
  request: Request,
  settings: Settings
): Promise<
  | { authorized: true; username: string }
  | { authorized: false; reason: "needs_setup" | "unauthenticated" }
> {
  const passwordEnabled = hasPasswordAccount(settings);
  if (!passwordEnabled) {
    return { authorized: false, reason: "needs_setup" };
  }

  if (settings.appSecret) {
    const version = await credentialVersionOf(settings);
    const sessionUser = await verifyAdminSessionCookie({
      request,
      expectedUser: settings.adminUser,
      credentialVersion: version,
      secret: settings.appSecret
    });
    if (sessionUser) {
      return { authorized: true, username: sessionUser };
    }
  }

  return { authorized: false, reason: "unauthenticated" };
}
