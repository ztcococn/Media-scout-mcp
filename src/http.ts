/**
 * Fetch-based HTTP client with AbortController timeout and uniform error handling.
 */

export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export interface HttpRequestOptions {
  params?: Record<string, string | number | boolean | readonly string[] | undefined> | undefined;
  headers?: Record<string, string> | undefined;
  timeoutMs?: number | undefined;
}

export class HttpError extends Error {
  readonly status: number;
  readonly body: string;

  constructor(message: string, status = 0, body = "") {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.body = body;
  }
}

/** Build URL with query parameters (supports repeated keys for array values). */
export function buildUrl(
  baseUrl: string,
  params?: Record<string, string | number | boolean | readonly string[] | undefined>
): string {
  if (!params) {
    return baseUrl;
  }
  const url = new URL(baseUrl);
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) {
      continue;
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        if (typeof item === "string") {
          url.searchParams.append(key, item);
        }
      }
    } else {
      url.searchParams.set(key, String(value));
    }
  }
  return url.toString();
}

export class HttpClient {
  private readonly defaultTimeoutMs: number;
  private readonly defaultHeaders: Record<string, string>;
  private readonly fetchImpl: FetchLike;

  constructor(options: {
    timeoutMs: number;
    userAgent: string;
    fetchImpl?: FetchLike | undefined;
  }) {
    this.defaultTimeoutMs = options.timeoutMs;
    this.defaultHeaders = {
      "User-Agent": options.userAgent,
      "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8"
    };
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
  }

  async request(url: string, options: HttpRequestOptions = {}): Promise<Response> {
    const targetUrl = buildUrl(url, options.params);
    const timeoutMs = options.timeoutMs ?? this.defaultTimeoutMs;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, timeoutMs);

    try {
      const headers = new Headers(this.defaultHeaders);
      if (options.headers) {
        for (const [k, v] of Object.entries(options.headers)) {
          headers.set(k, v);
        }
      }
      const resp = await this.fetchImpl(targetUrl, {
        method: "GET",
        headers,
        redirect: "follow",
        signal: controller.signal
      });
      return resp;
    } catch (err: unknown) {
      if (err instanceof Error && err.name === "AbortError") {
        throw new HttpError(`request timed out after ${timeoutMs}ms`, 408);
      }
      throw err instanceof Error ? err : new Error(String(err));
    } finally {
      clearTimeout(timer);
    }
  }

  async getText(url: string, options: HttpRequestOptions = {}): Promise<string> {
    const resp = await this.request(url, options);
    const text = await resp.text();
    if (!resp.ok) {
      throw new HttpError(`HTTP ${resp.status} — ${text.slice(0, 180).replace(/\n/g, " ")}`, resp.status, text);
    }
    return text;
  }

  async getJson(url: string, options: HttpRequestOptions = {}): Promise<unknown> {
    const resp = await this.request(url, options);
    const text = await resp.text();
    if (!resp.ok) {
      throw new HttpError(`HTTP ${resp.status} — ${text.slice(0, 180).replace(/\n/g, " ")}`, resp.status, text);
    }
    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new HttpError("invalid JSON response", resp.status, text.slice(0, 180));
    }
  }
}
