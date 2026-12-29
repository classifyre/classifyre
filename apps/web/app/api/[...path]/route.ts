import { type NextRequest } from "next/server";
import { apiBaseUrls } from "@/lib/api-upstream";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{
    path?: string[];
  }>;
};

const HOP_BY_HOP_HEADERS = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);

/**
 * Headers a browser must never be able to set on the upstream API.
 */
const STRIPPED_REQUEST_HEADERS = ["x-classifyre-internal-key"];
const STRIPPED_RESPONSE_HEADERS = ["content-encoding", "content-length"];
const UPSTREAM_TIMEOUT_MS = 120_000;

function createTargetUrl(
  baseUrl: string,
  request: NextRequest,
  path: string[],
) {
  const suffix = process.env.SHOWCASE_MODE === "1" ? "/" : "";
  const targetUrl = new URL(`${baseUrl}/${path.join("/")}${suffix}`);
  request.nextUrl.searchParams.forEach((value, key) => {
    targetUrl.searchParams.append(key, value);
  });
  return targetUrl;
}

async function proxy(request: NextRequest, context: RouteContext) {
  const { path = [] } = await context.params;
  const headers = new Headers(request.headers);
  headers.delete("host");
  for (const header of HOP_BY_HOP_HEADERS) {
    headers.delete(header);
  }
  for (const header of STRIPPED_REQUEST_HEADERS) {
    headers.delete(header);
  }
  headers.set("x-forwarded-host", request.headers.get("host") ?? "");
  headers.set("x-forwarded-proto", request.nextUrl.protocol.replace(":", ""));

  const candidates = apiBaseUrls();
  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  // Stream request body directly when there is a single upstream candidate (all
  // production/Docker deployments) so uploads never buffer in Node.js heap.
  const canStream = hasBody && candidates.length === 1 && request.body !== null;
  const bufferedBody =
    hasBody && !canStream ? await request.arrayBuffer() : undefined;

  const signal = AbortSignal.any([
    request.signal,
    AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  ]);

  for (const baseUrl of candidates) {
    const targetUrl = createTargetUrl(baseUrl, request, path);

    try {
      const upstreamInit: RequestInit & { duplex?: "half" } = {
        method: request.method,
        headers,
        body: canStream ? request.body : bufferedBody,
        ...(canStream ? { duplex: "half" as const } : {}),
        cache: "no-store",
        redirect: "manual",
        signal,
      };
      const upstream = await fetch(targetUrl, upstreamInit);
      const responseHeaders = new Headers(upstream.headers);
      for (const header of HOP_BY_HOP_HEADERS) {
        responseHeaders.delete(header);
      }
      for (const header of STRIPPED_RESPONSE_HEADERS) {
        responseHeaders.delete(header);
      }

      return new Response(upstream.body, {
        status: upstream.status,
        statusText: upstream.statusText,
        headers: responseHeaders,
      });
    } catch {
      if (canStream || request.signal.aborted) break;
    }
  }

  return Response.json(
    {
      error: "Bad Gateway",
      message: "The API service is temporarily unreachable.",
    },
    { status: 502 },
  );
}

export function GET(request: NextRequest, context: RouteContext) {
  return proxy(request, context);
}

export function POST(request: NextRequest, context: RouteContext) {
  return proxy(request, context);
}

export function PUT(request: NextRequest, context: RouteContext) {
  return proxy(request, context);
}

export function PATCH(request: NextRequest, context: RouteContext) {
  return proxy(request, context);
}

export function DELETE(request: NextRequest, context: RouteContext) {
  return proxy(request, context);
}

export function OPTIONS(request: NextRequest, context: RouteContext) {
  return proxy(request, context);
}

export function HEAD(request: NextRequest, context: RouteContext) {
  return proxy(request, context);
}
