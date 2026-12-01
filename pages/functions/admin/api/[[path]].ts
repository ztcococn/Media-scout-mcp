/**
 * Cloudflare Pages Function: forwards /admin/api/* to the media-scout-mcp Worker
 * via Service Binding (API_WORKER) or fallback WORKER_URL.
 */

export interface PagesEnv {
  API_WORKER?: Fetcher | undefined;
  WORKER_URL?: string | undefined;
}

export async function forwardToWorker(request: Request, env: PagesEnv): Promise<Response> {
  if (env.API_WORKER) {
    return env.API_WORKER.fetch(request);
  }
  const baseUrl = (env.WORKER_URL ?? "").trim().replace(/\/+$/, "");
  if (!baseUrl) {
    return Response.json(
      {
        error:
          "Pages proxy is not configured: bind API_WORKER (Service Binding) or set WORKER_URL"
      },
      { status: 503 }
    );
  }

  const incomingUrl = new URL(request.url);
  const targetUrl = `${baseUrl}${incomingUrl.pathname}${incomingUrl.search}`;
  const proxied = new Request(targetUrl, request);
  return fetch(proxied);
}

export const onRequest: PagesFunction<PagesEnv> = async (context) => {
  return forwardToWorker(context.request, context.env);
};
