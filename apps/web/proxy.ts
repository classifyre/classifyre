import { NextResponse, type NextRequest } from "next/server";
import { checkDeploymentReadiness } from "@/lib/iam/readiness";
import { REFRESH_COOKIE, SESSION_COOKIE } from "@/lib/iam/session";

const MCP_PATH_RE = /^\/(?:mcp(?:\/|$)|[^/]+\/mcp(?:\/|$))/;

function isPageNavigation(request: NextRequest): boolean {
  const pathname = request.nextUrl.pathname;
  return (
    (request.method === "GET" || request.method === "HEAD") &&
    !pathname.startsWith("/api/") &&
    !MCP_PATH_RE.test(pathname)
  );
}

function rewriteToStarting(request: NextRequest): NextResponse {
  const url = request.nextUrl.clone();
  const returnTo = `${request.nextUrl.pathname}${request.nextUrl.search}`;
  const params = new URLSearchParams({ returnTo });
  url.pathname = "/auth/starting/";
  url.search = `?${params.toString()}`;
  return NextResponse.rewrite(url);
}

/**
 * Startup readiness gate for unauthenticated page navigations.
 *
 * Token renewal happens strictly through `POST /auth/refresh/` (coordinated
 * across browser tabs via Web Locks) rather than here, so refresh token
 * rotation (`revokeRefreshToken=true`, `refreshTokenMaxReuse=0`) never races
 * between concurrent navigations and API calls across multiple web replicas.
 */
export async function proxy(request: NextRequest) {
  if (
    request.cookies.get(SESSION_COOKIE)?.value ||
    request.cookies.get(REFRESH_COOKIE)?.value
  ) {
    return NextResponse.next();
  }

  if (isPageNavigation(request)) {
    const readiness = await checkDeploymentReadiness();
    if (!readiness.ready) return rewriteToStarting(request);
  }

  return NextResponse.next();
}

export const config = {
  // Everything but API routes, sign-in routes, the identity server proxy,
  // Socket.IO, Next's assets, the bundled documentation site, plain files
  // (icons, manifest, robots.txt), and router prefetches.
  matcher: [
    {
      source:
        "/((?!api/|auth/|iam/|mcp/|socket\\.io/|_next/|docs/|[^/]+/mcp(?:/|$)|.*\\.[a-zA-Z0-9]+$).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
