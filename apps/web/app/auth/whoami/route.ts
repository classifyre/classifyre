import { NextResponse, type NextRequest } from "next/server";
import { ID_COOKIE, SESSION_COOKIE } from "@/lib/iam/session";
import { userScopeFromTokens } from "@/lib/iam/whoami";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Names the signed-in person for browser storage (`{ scope }`, null for a
 * visitor): the session cookies are HttpOnly, so the page cannot read them
 * itself. The access token comes first; the id token lives as long as the
 * sign-in and still answers while the access token is being renewed.
 */
export function GET(request: NextRequest) {
  const scope = userScopeFromTokens([
    request.cookies.get(SESSION_COOKIE)?.value,
    request.cookies.get(ID_COOKIE)?.value,
  ]);
  return NextResponse.json(
    { scope },
    { headers: { "Cache-Control": "no-store" } },
  );
}
