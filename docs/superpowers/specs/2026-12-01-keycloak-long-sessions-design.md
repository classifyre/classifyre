# Long, Secure Keycloak Sessions (Remember Me + Refresh Token Rotation)

**Date:** 2026-12-01  
**Status:** Draft — awaiting approval

## Intent & Why

Users are currently signed out after 30 minutes of inactivity (or 10 hours max) because Classifyre's realm setup script leaves Keycloak's default SSO session timeouts untouched and leaves **Remember Me** and **Refresh Token Rotation** off.

We want interactive browser users to stay signed in for weeks (across laptop sleep, browser restarts, and idle periods) while keeping stolen-credential exposure to minutes — using **standard Keycloak features** so it works out of the box and can be adjusted either via **Helm values** or directly in the **Keycloak Admin UI**.

## Goals, Non-Goals, Anti-Goals

**Goals**
- Enable Keycloak **Remember Me** with long persistent sessions (14 days idle, 49 days / 7 weeks max) alongside short normal logins (30 min idle, 10 h max) and 5-minute access tokens.
- Pre-tick the **Remember me** checkbox by default on the login page without forking Keycloak FreeMarker templates.
- Enable strict **Refresh Token Rotation** (`revokeRefreshToken=true`, `refreshTokenMaxReuse=0`) without false-positive logouts across multiple tabs or multiple stateless `apps/web` replicas.
- Prevent hidden/background tabs from silently refreshing tokens and defeating the idle timeout.
- Work out of the box in Helm, Skaffold dev, and all-in-one Docker, while honoring changes made either in Helm values or directly in the Keycloak Admin UI.
- Verify the full flow live on the local Skaffold dev stack.

**Non-Goals**
- Offline tokens (explicitly avoided for browser logins because they survive logout and ignore idle/max timeouts).
- MFA / WebAuthn enforcement and step-up authentication (`max_age` / ACR) — deferred to a separate pass.
- DPoP / public-SPA token storage — unnecessary because `apps/web` is already a confidential-client BFF with `HttpOnly; SameSite=Lax` cookies on the same origin (`/iam`).

**Anti-Goals**
- Custom Keycloak claims/mappers or hardcoded timeout thresholds in `apps/web` that break when an operator changes timeouts in the Keycloak Admin UI.
- Forking Keycloak `.ftl` login templates that drift on Keycloak upgrades.
- Background timers that refresh tokens while nobody is looking at the tab.

## Constraints

- `apps/web` runs **2 stateless replicas** by default (`frontend.replicaCount: 2`) with no shared Redis/database session store.
- Keycloak runs with `organizationsEnabled=true` (identity-first login: username screen first, then password/IdP).
- `iam.directorySignInMaxAgeHours` (default 30 days) remains an independent ceiling for users linked to an external corporate directory; local accounts are governed solely by Keycloak SSO timeouts.
- Helm chart snapshots (`helm/snapshots/default.yaml`) and Docker all-in-one (`docker/rootfs/opt/classifyre/iam-setup.sh` + `install-iam-theme.sh`) must stay in sync with the chart.

## Approaches Considered

1. **Strict rotation (`refreshTokenMaxReuse=0`) with single-writer browser refresh (Picked)**
   - Remove proactive `renew()` calls from `apps/web/proxy.ts` (no Server Component reads `cf_session`) so `POST /auth/refresh/` is the single refresh writer.
   - Coordinate browser tabs with the Web Locks API (`navigator.locks`) + a short shared timestamp marker in `localStorage` (never a token), plus in-process single-flight deduplication in `apps/web/lib/iam/session.ts`.
   - *Trade-off:* One transparent `401 → /auth/refresh/ → retry` round-trip when reloading after sleep; guarantees strict `maxReuse=0` even across multiple stateless web replicas.
2. **Keep `proxy.ts` page-navigation refresh + `refreshTokenMaxReuse=1`**
   - Exclude `/api/*` from `proxy.ts`, keep `renew()` for HTML navigations, and set `refreshTokenMaxReuse=1` to absorb cross-pod Tab A reload + Tab B `/auth/refresh/` races.
   - *Trade-off:* Avoids one 401 round-trip on reload after sleep, at the cost of loosening rotation from `0` to `1` reuse.

**Why Approach 1:** Classifyre fetches workspace data client-side, so strict `refreshTokenMaxReuse=0` works cleanly across multiple stateless replicas without adding shared server state.

## Design

### 1. Standard Keycloak Realm Settings (Helm + Docker + Keycloak UI)
Add `iam.session` to `helm/classifyre/values.yaml` (and matching env vars to `helm/classifyre/templates/iam-setup-job.yaml`, `helm/classifyre/files/iam/setup-realm.sh`, and `docker/rootfs/opt/classifyre/iam-setup.sh`):

| Helm value | Default | Keycloak realm field |
|---|---|---|
| `iam.session.managed` | `true` | Controls whether `setup-realm.sh` pushes session fields on upgrade |
| `iam.session.rememberMe` | `true` | `rememberMe` |
| `iam.session.ssoSessionIdleSeconds` | `1800` (30 min) | `ssoSessionIdleTimeout` |
| `iam.session.ssoSessionMaxSeconds` | `36000` (10 h) | `ssoSessionMaxLifespan` |
| `iam.session.ssoSessionIdleRememberMeSeconds` | `1209600` (14 d) | `ssoSessionIdleTimeoutRememberMe` |
| `iam.session.ssoSessionMaxRememberMeSeconds` | `4233600` (49 d) | `ssoSessionMaxLifespanRememberMe` |
| `iam.session.revokeRefreshToken` | `true` | `revokeRefreshToken` |
| `iam.session.refreshTokenMaxReuse` | `0` | `refreshTokenMaxReuse` |

- `validate-values.yaml` validates positive integer bounds and that idle ≤ max for both normal and Remember Me sessions.
- **Keycloak Admin UI compatibility:** `apps/web` derives cookie lifetimes purely from Keycloak's OIDC `refresh_expires_in` response, so any change made in Keycloak Admin UI takes effect immediately with zero web config changes. Operators who want to manage these fields exclusively in Keycloak Admin UI without Helm re-applying them on upgrade set `iam.session.managed: false` (`IAM_SESSION_MANAGED=false` in Docker).

### 2. Pre-ticked "Remember me" (Minimal Theme Script)
- Add `helm/classifyre/files/iam/theme/login/resources/js/remember-me.js` and reference it via `scripts=js/remember-me.js` in `helm/classifyre/files/iam/theme/login/theme.properties`.
- Extend the cache-busting regex in `helm/classifyre/templates/iam-theme-configmap.yaml` and `docker/rootfs/opt/classifyre/install-iam-theme.sh` to include `.js`.
- The script checks `#rememberMe` on initial load when present and when no error alert is displayed, while honoring an explicit uncheck in `sessionStorage` during that login attempt. If Remember Me is turned off in Keycloak Admin UI or `iam.theme: ""` is used, it cleanly degrades to a no-op / Keycloak default.

### 3. Single-Writer, Multi-Tab & Hidden-Tab Safe Refresh (`apps/web`)
- **`apps/web/proxy.ts`:** Stop calling `renew()`. Keep readiness checks for unauthenticated page navigations (only when neither `cf_session` nor `cf_refresh` is present). Exclude `api/` from the proxy matcher so local dev matches production ingress.
- **`apps/web/lib/iam/session.ts`:** Add in-process single-flight coalescing (plus a short 5s settled cache keyed by `sha256(refreshToken)`) around `renew()` as belt-and-suspenders for environments without `navigator.locks`. Keep `sessionCookies()` driven strictly by `tokens.refresh_expires_in`.
- **`apps/web/components/iam-session.tsx`:**
  - **Hidden tabs:** When `document.visibilityState === "hidden"`, do not call `POST /auth/refresh/` on 401; mark `refreshNeededOnVisible = true` and return `false`. On `visibilitychange` back to `"visible"`, if marked, trigger one coordinated refresh.
  - **Multi-tab lock:** Wrap `POST /auth/refresh/` in `navigator.locks.request("classifyre-iam-refresh", ...)` (with graceful fallback). Track `classifyre:iam:refreshedAt` (epoch ms only) in `localStorage`; if another tab refreshed while this tab waited (or within the last 3 seconds), skip calling `/auth/refresh/` and immediately retry the API call with the updated `HttpOnly` cookie.

## Left to Implementation / Verification

- Exact unit test structure for `session.ts`, `proxy.ts`, and `iam-session.tsx` (plus checking Socket.IO reconnect behavior after a refresh).
- Updating Helm snapshot (`helm/snapshots/default.yaml`), `helm/classifyre/README.md`, operator docs (`apps/docs/app/access/operations/page.mdx`), and `changelog.d/` release-notes fragment.
- Live Skaffold verification: realm settings, default-ticked Remember Me in browser, persistent cookie surviving browser restart, refresh rotation revoking replayed tokens, concurrent multi-tab 401 refresh, hidden-tab non-refresh, and Keycloak Admin UI override (`iam.session.managed=false`).
