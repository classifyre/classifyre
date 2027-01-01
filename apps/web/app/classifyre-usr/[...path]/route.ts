import { type NextRequest } from "next/server";
import { derivePostHogAssetsHost } from "@workspace/ui/lib/analytics-events";
import { readBoundedBody } from "@/lib/http/bounded-body";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{
    path?: string[];
  }>;
};

const UPSTREAM_HOST = (
  process.env.POSTHOG_INGEST_HOST ?? "https://us.i.posthog.com"
).replace(/\/+$/, "");
const ASSETS_UPSTREAM_HOST = derivePostHogAssetsHost(UPSTREAM_HOST);

const upstreamHostname = new URL(UPSTREAM_HOST).hostname;
const assetsHostname = new URL(ASSETS_UPSTREAM_HOST).hostname;

const ASSETS_TOP_SEGMENTS = new Set(["static", "array"]);

const MAX_ANALYTICS_BODY_BYTES = 1024 * 1024; // 1 MiB
const UPSTREAM_TIMEOUT_MS = 10_000;

const ALLOWED_TOP_SEGMENTS = new Set([
  "e",
  "batch",
  "capture",
  "decide",
  "flags",
  "s",
  "i",
  "static",
  "array",
  "engage",
]);

const STRIPPED_REQUEST_HEADERS = new Set([
  "host",
  "cookie",
  "authorization",
  "proxy-authorization",
  "x-classifyre-internal-key",
  "connection",
  "keep-alive",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);

const STRIPPED_RESPONSE_HEADERS = new Set([
  "content-encoding",
  "content-length",
  "transfer-encoding",
  "connection",
  "keep-alive",
  "set-cookie",
]);

function sameOriginCorsHeaders(request: NextRequest): Record<string, string> {
  const origin = request.headers.get("origin");
  const requestOrigin = request.nextUrl.origin;
  const headers: Record<string, string> = {
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "Content-Type",
    "access-control-max-age": "86400",
    vary: "Origin",
  };
  if (origin && origin === requestOrigin) {
    headers["access-control-allow-origin"] = origin;
  }
  return headers;
}

export async function OPTIONS(request: NextRequest) {
  return new Response(null, {
    status: 204,
    headers: sameOriginCorsHeaders(request),
  });
}

async function proxyToPostHog(
  request: NextRequest,
  context: RouteContext,
): Promise<Response> {
  const { path = [] } = await context.params;
  if (
    path.length === 0 ||
    !ALLOWED_TOP_SEGMENTS.has(path[0]!) ||
    path.some((seg) => !seg || seg === "." || seg === ".." || seg.includes("\\"))
  ) {
    return new Response(null, { status: 404 });
  }

  const isAssetPath = ASSETS_TOP_SEGMENTS.has(path[0]!);
  const targetOrigin = isAssetPath ? ASSETS_UPSTREAM_HOST : UPSTREAM_HOST;
  const targetHost = isAssetPath ? assetsHostname : upstreamHostname;

  const searchParams = request.nextUrl.searchParams.toString();
  const targetUrl = `${targetOrigin}/${path.join("/")}${searchParams ? `?${searchParams}` : ""}`;

  const headers = new Headers();
  request.headers.forEach((value, key) => {
    if (!STRIPPED_REQUEST_HEADERS.has(key.toLowerCase())) {
      headers.set(key, value);
    }
  });
  headers.set("host", targetHost);

  let body: BodyInit | undefined;
  if (request.method !== "GET" && request.method !== "HEAD") {
    const bounded = await readBoundedBody(request, MAX_ANALYTICS_BODY_BYTES);
    if (bounded === "too_large") {
      return new Response(null, { status: 413 });
    }
    body = bounded as BodyInit;
  }

  let response: Response;
  try {
    response = await fetch(targetUrl, {
      method: request.method,
      headers,
      body,
      redirect: "error",
      signal: AbortSignal.any([
        request.signal,
        AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      ]),
    });
  } catch {
    return new Response(null, { status: 502 });
  }

  const cors = sameOriginCorsHeaders(request);
  const responseHeaders = new Headers(cors);
  response.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (!cors[lower] && !STRIPPED_RESPONSE_HEADERS.has(lower)) {
      responseHeaders.set(key, value);
    }
  });

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: responseHeaders,
  });
}

export function GET(request: NextRequest, context: RouteContext) {
  return proxyToPostHog(request, context);
}

export function POST(request: NextRequest, context: RouteContext) {
  return proxyToPostHog(request, context);
}
