/**
 * Fetch-based HTTP client with AbortController timeout, concurrency limiting
 * (to stay within Cloudflare Workers' 6-concurrent-connection cap), and uniform error handling.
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

/** Lightweight async semaphore to bound concurrent outbound fetch calls. */
class ConcurrencySemaphore {
  private readonly max: number;
  private active = 0;
  private readonly queue: Array<() => void> = [];

  constructor(max: number) {
    this.max = Math.max(1, Math.floor(max));
  }

  async acquire(): Promise<void> {
    if (this.active < this.max) {
      this.active += 1;
      return;
    }
    await new Promise<void>((resolve) => {
      this.queue.push(resolve);
    });
    this.active += 1;
  }

  release(): void {
    this.active = Math.max(0, this.active - 1);
    const next = this.queue.shift();
    if (next) {
      next();
    }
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
  private readonly semaphore: ConcurrencySemaphore;

  constructor(options: {
    timeoutMs: number;
    userAgent: string;
    fetchImpl?: FetchLike | undefined;
    maxConcurrency?: number | undefined;
  }) {
    this.defaultTimeoutMs = options.timeoutMs;
    this.defaultHeaders = {
      "User-Agent": options.userAgent,
      "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8"
    };
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
    // Default to 5 to stay safely below Cloudflare Workers' 6-connection limit per request.
    this.semaphore = new ConcurrencySemaphore(options.maxConcurrency ?? 5);
  }

  async request(url: string, options: HttpRequestOptions = {}): Promise<Response> {
    const targetUrl = buildUrl(url, options.params);
    const timeoutMs = options.timeoutMs ?? this.defaultTimeoutMs;

    await this.semaphore.acquire();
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
      this.semaphore.release();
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
