import { type NextRequest } from "next/server";
import {
  allowedIamPath,
  upstreamIamBaseUrl,
  upstreamIamUrl,
} from "@/lib/iam/proxy-target";
import {
  FLOW_COOKIE,
  ID_COOKIE,
  REFRESH_COOKIE,
  SESSION_COOKIE,
} from "@/lib/iam/session";

/**
 * Shared by the `/iam` exact route and the `/iam/[...path]` catch-all: the
 * optional catch-all does not match the bare prefix in this Next version, so
 * `/iam/` needs its own route or it falls through to Next's error page.
 */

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

const STRIPPED_RESPONSE_HEADERS = ["content-encoding", "content-length"];

/** Far above anything the sign-in pages or the console send. */
const MAX_BODY_BYTES = 5 * 1024 * 1024;
const IAM_UPSTREAM_TIMEOUT_MS = 30_000;

async function readBoundedIamBody(
  request: NextRequest,
): Promise<Uint8Array | "too_large"> {
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel().catch(() => undefined);
      return "too_large";
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

const APP_COOKIES = new Set([
  SESSION_COOKIE,
  REFRESH_COOKIE,
  ID_COOKIE,
  FLOW_COOKIE,
]);

/** The cookie header without Classifyre's own session cookies, or null when nothing is left. */
export function withoutAppCookies(cookie: string | null): string | null {
  if (!cookie) return null;
  const kept = cookie
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part && !APP_COOKIES.has(part.split("=")[0]!.trim()));
  return kept.length > 0 ? kept.join("; ") : null;
}

export async function forwardIamRequest(
  request: NextRequest,
  segments: string[],
): Promise<Response> {
  const base = upstreamIamBaseUrl();
  if (!base) {
    return Response.json(
      { error: "Bad Gateway", message: "Identity server is not configured." },
      { status: 502 },
    );
  }
  if (!allowedIamPath(segments)) {
    return new Response(null, { status: 404 });
  }
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY_BYTES) {
    return new Response(null, { status: 413 });
  }
  const headers = new Headers(request.headers);
  headers.delete("host");
  for (const header of HOP_BY_HOP_HEADERS) {
    headers.delete(header);
  }
  // Classifyre's own session stays here: the identity server has its own.
  const cookies = withoutAppCookies(request.headers.get("cookie"));
  if (cookies) headers.set("cookie", cookies);
  else headers.delete("cookie");
  // Only the address the nearest proxy saw; earlier entries are whatever the
  // client claimed, and the identity server logs and rate-limits by it.
  const forwardedFor = request.headers
    .get("x-forwarded-for")
    ?.split(",")
    .pop()
    ?.trim();
  if (forwardedFor) headers.set("x-forwarded-for", forwardedFor);
  else headers.delete("x-forwarded-for");
  headers.set("x-forwarded-host", request.headers.get("host") ?? "");
  headers.set("x-forwarded-proto", request.nextUrl.protocol.replace(":", ""));
  // Keycloak builds redirects and the discovery document from the incoming
  // request; without the prefix it would answer with in-cluster URLs.
  // Not with a dynamic hostname (dev, `iam.dynamicHostname`, which the chart
  // also signals to this app as IAM_ISSUER_ANY_HOST): the identity server then
  // adds the prefix to its own relative path, doubling it.
  if (process.env.IAM_ISSUER_ANY_HOST === "true") {
    headers.delete("x-forwarded-prefix");
  } else {
    headers.set("x-forwarded-prefix", "/iam");
  }

  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  let body: BodyInit | undefined;
  if (hasBody) {
    const bounded = await readBoundedIamBody(request);
    if (bounded === "too_large") {
      return new Response(null, { status: 413 });
    }
    body = bounded as BodyInit;
  }

  // Keycloak's endpoints are slash-sensitive: a slashless `/console` makes
  // it issue an add-a-slash redirect built from the forwarded prefix, which
  // doubles it. Pass the path through untouched instead of normalizing it.
  const hadTrailingSlash = request.nextUrl.pathname.endsWith("/");
  const targetUrl = upstreamIamUrl(
    base,
    segments,
    request.nextUrl.searchParams,
    hadTrailingSlash,
  );

  const send = (url: URL) =>
    fetch(url, {
      method: request.method,
      headers,
      body,
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.any([
        request.signal,
        AbortSignal.timeout(IAM_UPSTREAM_TIMEOUT_MS),
      ]),
    });

  let upstream: Response;
  try {
    upstream = await send(targetUrl);
    // The app's site-wide trailing-slash redirect (next.config.mjs) also
    // reaches `/iam`, so a slashless Keycloak endpoint (the consoles'
    // translations, parts of the admin API) arrives here with a slash and
    // 404s. Ask once more the way the browser first did. Safe for writes
    // too: a 404 means no endpoint matched, so nothing ran.
    if (upstream.status === 404 && hadTrailingSlash && segments.length > 0) {
      await upstream.body?.cancel().catch(() => undefined);
      upstream = await send(
        upstreamIamUrl(base, segments, request.nextUrl.searchParams, false),
      );
    }
  } catch {
    return Response.json(
      {
        error: "Bad Gateway",
        message: "The identity server is temporarily unreachable.",
      },
      { status: 502 },
    );
  }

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
}
