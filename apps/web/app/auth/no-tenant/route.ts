import { NextResponse, type NextRequest } from "next/server";
import type en from "@/i18n/en.json";
import { TRANSLATIONS } from "@/i18n/server";
import { escapeHtml } from "@/lib/iam/html";
import { isRefusedReason, type RefusedReason } from "@/lib/iam/refused-reasons";
import { localeFromAcceptLanguage } from "@/lib/locale-detection";
import { ID_COOKIE } from "@/lib/iam/session";

/**
 * Shown to someone who signed in but belongs to no tenant (API code
 * NO_TENANT), to several (CHOOSE_TENANT), or to one that is suspended,
 * deleted or whose organization was replaced (TENANT_*), or who last signed
 * in through their company directory too long ago
 * (DIRECTORY_SIGN_IN_REQUIRED). Texts in i18n
 * (`noTenantPage`). Renewing their session changes
 * nothing, so instead of an error the page says what is wrong and who can fix
 * it. A plain page outside the app: the app itself would only meet the same
 * 401 again.
 */
const REASONS = {
  CHOOSE_TENANT: ["severalTitle", "several", "severalFix"],
  TENANT_SUSPENDED: ["suspendedTitle", "suspended", "suspendedFix"],
  TENANT_DELETED: ["deletedTitle", "deleted", "deletedFix"],
  TENANT_REPLACED: ["replacedTitle", "replaced", "replacedFix"],
  DIRECTORY_SIGN_IN_REQUIRED: ["directoryTitle", "directory", "directoryFix"],
  NO_TENANT: ["title", "noTenant", "noTenantFix"],
} as const satisfies Record<RefusedReason, readonly (keyof typeof en.noTenantPage)[]>;

export function GET(request: NextRequest) {
  const lang = localeFromAcceptLanguage(request.headers.get("accept-language"));
  const t = TRANSLATIONS[lang].noTenantPage;
  const reason = request.nextUrl.searchParams.get("reason");
  const keys = isRefusedReason(reason) ? REASONS[reason] : REASONS.NO_TENANT;
  const [title = "", text = "", fix = ""] = keys.map((key) => t[key]);
  // Only a new session counts as a new sign-in, and "try again" would go on
  // with the old one.
  const newSession = reason === "DIRECTORY_SIGN_IN_REQUIRED";
  const who = signedInName(request.cookies.get(ID_COOKIE)?.value);

  const html = `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} · Classifyre</title>
<style>
  :root { color-scheme: light dark; --bg: #f6f5f2; --fg: #1a1a1a; --muted: #5f5f5f; --line: #d8d6d0; --button: #1a1a1a; --button-fg: #fff; }
  @media (prefers-color-scheme: dark) { :root { --bg: #161616; --fg: #eeeeec; --muted: #a3a3a0; --line: #333; --button: #eeeeec; --button-fg: #161616; } }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: var(--bg); color: var(--fg); font: 15px/1.55 system-ui, sans-serif; }
  main { max-width: 32rem; margin: 1rem; padding: 2rem; border: 2px solid var(--line); border-radius: 6px; }
  h1 { margin: 0 0 1rem; font-size: 1.35rem; }
  p { margin: 0 0 .9rem; }
  .muted { color: var(--muted); font-size: .9rem; }
  .actions { display: flex; gap: .75rem; margin-top: 1.5rem; flex-wrap: wrap; }
  a, button { padding: .5rem 1rem; border: 2px solid var(--button); border-radius: 4px; color: var(--fg); background: none; font: inherit; text-decoration: none; cursor: pointer; }
  form { margin: 0; }
  .primary { background: var(--button); color: var(--button-fg); }
</style>
</head>
<body>
<main>
  <h1>${escapeHtml(title)}</h1>
  <p>${escapeHtml(text)}</p>
  <p>${escapeHtml(fix)}</p>
  ${who ? `<p class="muted">${escapeHtml(t.signedInAs)} ${escapeHtml(who)}</p>` : ""}
  <div class="actions">
    ${newSession ? "" : `<a class="primary" href="/auth/login/?returnTo=%2F">${escapeHtml(t.retry)}</a>`}
    <form method="post" action="/auth/logout/"><button type="submit"${newSession ? ' class="primary"' : ""}>${escapeHtml(t.signOut)}</button></form>
  </div>
</main>
</body>
</html>`;
  return new NextResponse(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

/** Display only: the ID token's name, read without verifying (it came from our own cookie). */
function signedInName(idToken: string | undefined): string | null {
  if (!idToken) return null;
  try {
    const claims = JSON.parse(
      Buffer.from(idToken.split(".")[1] ?? "", "base64url").toString("utf8"),
    ) as { email?: string; preferred_username?: string; name?: string };
    return claims.email ?? claims.preferred_username ?? claims.name ?? null;
  } catch {
    return null;
  }
}
