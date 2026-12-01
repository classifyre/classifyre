# Long, Secure Keycloak Sessions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enable standard Keycloak Remember Me sessions (14d idle / 49d max, pre-ticked by default) and strict refresh token rotation (`revokeRefreshToken=true`, `refreshTokenMaxReuse=0`) with multi-tab and hidden-tab safety across Helm, Docker, and `apps/web`, verified live on Skaffold.

**Architecture:** Keycloak remains the sole authority for session lifetimes and rotation via standard realm fields (`iam.session.*` in Helm, matching env vars in Docker, with `iam.session.managed: false` to defer entirely to the Keycloak Admin UI). `apps/web` uses `POST /auth/refresh/` as the single refresh writer (removing proactive refresh from `proxy.ts`), serializes refreshes across browser tabs with the Web Locks API + a `localStorage` timestamp, suppresses refreshes in hidden tabs until `visibilitychange`, and derives cookie `maxAge` strictly from Keycloak's OIDC `refresh_expires_in`.

**Tech Stack:** Keycloak 26.8.1 (`kcadm.sh`), Helm, Bash, Next.js 16 (`apps/web`), TypeScript, Jest, Playwright/curl on Skaffold k3d.

**Spec:** [docs/superpowers/specs/2026-12-01-keycloak-long-sessions-design.md](file:///Users/andre/development/classifyre/docs/superpowers/specs/2026-12-01-keycloak-long-sessions-design.md)

## Global Constraints

- Standard Keycloak realm properties only — no custom OIDC claims/mappers, no offline tokens, no hardcoded timeout thresholds in `apps/web`.
- Zero Keycloak `.ftl` template forks — pre-ticking Remember Me uses only a progressive-enhancement script in the existing `classifyre` login theme.
- `apps/web` runs 2 stateless replicas by default (`frontend.replicaCount: 2`) with no Redis/DB session store.
- `iam.directorySignInMaxAgeHours` (default 30 days) stays untouched as an independent ceiling for external directory users.
- Keep `helm/snapshots/default.yaml`, `helm/classifyre/README.md`, `apps/docs/src/_generated/helm-values.mdx`, and `docker/rootfs/opt/classifyre/` in sync with the Helm chart.
- User-facing changes require a validated fragment in `changelog.d/` (`bun run changelog:check`).

## Review Focus

- **User unchecks Remember Me then mistypes password:** `remember-me.js` must keep `#rememberMe` unchecked on validation-error re-renders and after explicit unchecking in that login attempt (tested in Task 2).
- **`localStorage` throws `SecurityError` in strict privacy mode:** `refresh-coordinator.ts` must degrade gracefully without breaking 401 refresh recovery (tested in Task 4).
- **Operator disables Remember Me or changes timeouts in Keycloak Admin UI:** `remember-me.js` is a no-op when `#rememberMe` is absent, `setup-realm.sh` skips session fields when `IAM_SESSION_MANAGED=false`, and `session.ts` honors any `refresh_expires_in` from Keycloak (tested in Tasks 1, 2, 3, and 5).
- **Slow in-flight API call returns 401 milliseconds after another tab finished refreshing:** The coordinator's recency window (`< 3_000 ms`) and server-side 5s single-flight cache prevent redundant rotations or false revocations (tested in Tasks 3 and 4).
- **Invalid Helm session values (`idle > max`, zero/negative timeouts, negative `refreshTokenMaxReuse`):** `validate-values.yaml` fails fast at `helm template` time rather than failing later inside the setup Job (tested in Task 1).

---

### Task 1: Standard Keycloak session settings in Helm, setup script, and Docker

**Files:**
- Modify: `helm/classifyre/values.yaml` (under `iam:`, after `directorySignInMaxAgeHours`)
- Modify: `helm/classifyre/templates/validate-values.yaml`
- Modify: `helm/classifyre/templates/iam-setup-job.yaml`
- Modify: `helm/classifyre/files/iam/setup-realm.sh`
- Modify: `docker/rootfs/opt/classifyre/iam-setup.sh`
- Modify: `scripts/helm-validate.sh`
- Regenerate: `helm/snapshots/default.yaml`, `helm/classifyre/README.md`, `apps/docs/src/_generated/helm-values.mdx`

**Interfaces:**
- Produces Helm values under `iam.session`:
  - `managed: true`
  - `rememberMe: true`
  - `ssoSessionIdleSeconds: 1800`
  - `ssoSessionMaxSeconds: 36000`
  - `ssoSessionIdleRememberMeSeconds: 1209600`
  - `ssoSessionMaxRememberMeSeconds: 4233600`
  - `revokeRefreshToken: true`
  - `refreshTokenMaxReuse: 0`
- Produces env vars consumed by `setup-realm.sh`:
  - `IAM_SESSION_MANAGED`, `IAM_REMEMBER_ME`, `IAM_SSO_SESSION_IDLE`, `IAM_SSO_SESSION_MAX`, `IAM_SSO_SESSION_IDLE_REMEMBER_ME`, `IAM_SSO_SESSION_MAX_REMEMBER_ME`, `IAM_REVOKE_REFRESH_TOKEN`, `IAM_REFRESH_TOKEN_MAX_REUSE`

- [ ] **Step 1: Add failing Helm validation assertions in `scripts/helm-validate.sh`**

Add checks asserting:
1. Default rendered chart passes `IAM_SESSION_MANAGED` (`"true"`), `IAM_REMEMBER_ME` (`"true"`), `IAM_SSO_SESSION_IDLE` (`"1800"`), `IAM_SSO_SESSION_MAX` (`"36000"`), `IAM_SSO_SESSION_IDLE_REMEMBER_ME` (`"1209600"`), `IAM_SSO_SESSION_MAX_REMEMBER_ME` (`"4233600"`), `IAM_REVOKE_REFRESH_TOKEN` (`"true"`), and `IAM_REFRESH_TOKEN_MAX_REUSE` (`"0"`).
2. `helm template` fails when `iam.session.ssoSessionIdleSeconds=40000` (> `ssoSessionMaxSeconds=36000`), when `iam.session.ssoSessionIdleRememberMeSeconds=5000000` (> `ssoSessionMaxRememberMeSeconds=4233600`), or when `iam.session.refreshTokenMaxReuse=-1`.
3. `helm template` succeeds when `iam.session.managed=false` and renders `IAM_SESSION_MANAGED` as `"false"`.

- [ ] **Step 2: Run `scripts/helm-validate.sh` to verify the new checks fail**

Run: `bash scripts/helm-validate.sh`
Expected: FAIL on the new `IAM_SESSION_*` assertions.

- [ ] **Step 3: Add `iam.session` values, validation, Job env vars, and `setup-realm.sh` + Docker wiring**

1. In `helm/classifyre/values.yaml` under `iam:`, add `session` with `helm-docs` (`# -- ...`) comments and the exact defaults above.
2. In `helm/classifyre/templates/validate-values.yaml`, when `.Values.iam.session.managed` is true:
   - Validate `ssoSessionIdleSeconds`, `ssoSessionMaxSeconds`, `ssoSessionIdleRememberMeSeconds`, `ssoSessionMaxRememberMeSeconds` are positive integers (`^[1-9][0-9]*$`).
   - Validate `ssoSessionIdleSeconds <= ssoSessionMaxSeconds` and `ssoSessionIdleRememberMeSeconds <= ssoSessionMaxRememberMeSeconds`.
   - Validate `refreshTokenMaxReuse` is a non-negative integer (`^(0|[1-9][0-9]*)$`).
3. In `helm/classifyre/templates/iam-setup-job.yaml`, pass all 8 `IAM_*` env vars quoted from `.Values.iam.session.*`.
4. In `helm/classifyre/files/iam/setup-realm.sh`, right after updating the realm's base settings, add a conditional block:
   ```bash
   if [ "${IAM_SESSION_MANAGED:-true}" = "true" ]; then
     "$KC" update "realms/$R" \
       -s "rememberMe=${IAM_REMEMBER_ME:-true}" \
       -s "ssoSessionIdleTimeout=${IAM_SSO_SESSION_IDLE:-1800}" \
       -s "ssoSessionMaxLifespan=${IAM_SSO_SESSION_MAX:-36000}" \
       -s "ssoSessionIdleTimeoutRememberMe=${IAM_SSO_SESSION_IDLE_REMEMBER_ME:-1209600}" \
       -s "ssoSessionMaxLifespanRememberMe=${IAM_SSO_SESSION_MAX_REMEMBER_ME:-4233600}" \
       -s "revokeRefreshToken=${IAM_REVOKE_REFRESH_TOKEN:-true}" \
       -s "refreshTokenMaxReuse=${IAM_REFRESH_TOKEN_MAX_REUSE:-0}"
   fi
   ```
5. In `docker/rootfs/opt/classifyre/iam-setup.sh`, pass the same 8 env vars with `${VAR:-<default>}` so Docker all-in-one matches Helm out of the box and supports overriding any of them.

- [ ] **Step 4: Regenerate Helm snapshot and Helm docs, then run lint + validate + snapshot check**

Run:
```bash
bash scripts/helm-lint.sh
bash scripts/helm-validate.sh
bash scripts/helm-snapshot.sh
bash scripts/helm-snapshot.sh --check
```
And regenerate Helm value docs (`bash scripts/helm-docs.sh` and `bun run docs:generate` if available; verify `git diff` on `helm/classifyre/README.md` and `apps/docs/src/_generated/helm-values.mdx`).
Expected: All pass cleanly.

- [ ] **Step 5: Commit Task 1**

```bash
git add helm/classifyre/values.yaml helm/classifyre/templates/validate-values.yaml helm/classifyre/templates/iam-setup-job.yaml helm/classifyre/files/iam/setup-realm.sh docker/rootfs/opt/classifyre/iam-setup.sh scripts/helm-validate.sh helm/snapshots/default.yaml helm/classifyre/README.md apps/docs/src/_generated/helm-values.mdx
git commit -m "feat(iam): configure Keycloak Remember Me and refresh token rotation"
```

---

### Task 2: Pre-ticked "Remember me" in the Classifyre Keycloak login theme

**Files:**
- Create: `helm/classifyre/files/iam/theme/login/resources/js/remember-me.js`
- Modify: `helm/classifyre/files/iam/theme/login/theme.properties`
- Modify: `helm/classifyre/templates/iam-theme-configmap.yaml:23-24`
- Modify: `docker/rootfs/opt/classifyre/install-iam-theme.sh:26-27`
- Create: `apps/web/lib/iam/remember-me-script.spec.ts`
- Regenerate: `helm/snapshots/default.yaml`

**Interfaces:**
- Produces: browser-executed script `helm/classifyre/files/iam/theme/login/resources/js/remember-me.js` (IIFE, no bundler/imports, ES5/modern-browser compatible, safe when `#rememberMe` is missing or `sessionStorage` throws).
- Storage key: `classifyre:iam:rememberMeUnchecked` in `sessionStorage` (`"1"` when user explicitly unchecks during the current tab's login flow).

- [ ] **Step 1: Write the failing unit test `apps/web/lib/iam/remember-me-script.spec.ts`**

Load `helm/classifyre/files/iam/theme/login/resources/js/remember-me.js` via `fs.readFileSync` and execute it in a minimal mocked DOM (`document`, `sessionStorage`) using `vm.runInNewContext`. Assert:
1. Fresh page with unchecked `#rememberMe` and no error alert (`[role="alert"]`, `.pf-m-danger`, `.alert-error`) → sets `checkbox.checked = true`.
2. Page with an error alert present (e.g. `.pf-m-danger` or `[role="alert"]`) and unchecked `#rememberMe` → leaves `checkbox.checked = false`.
3. User unchecks `#rememberMe` (`change` event with `checked = false`) → stores `"1"` in `sessionStorage`; subsequent fresh load in the same tab keeps `checkbox.checked = false`.
4. User re-checks `#rememberMe` (`change` event with `checked = true`) → removes key from `sessionStorage`.
5. No `#rememberMe` element (e.g. Remember Me turned off in Keycloak Admin UI, or password-only step) → exits cleanly without throwing.
6. `sessionStorage` throws `SecurityError` → still checks `#rememberMe` on a fresh page without throwing.

- [ ] **Step 2: Run test to verify it fails**

Run: `bun run --cwd apps/web test:unit -- lib/iam/remember-me-script.spec.ts`
Expected: FAIL (`ENOENT` reading `remember-me.js`).

- [ ] **Step 3: Implement `remember-me.js` and wire theme + cache-busting**

1. Create `helm/classifyre/files/iam/theme/login/resources/js/remember-me.js`:
   - Runs on `DOMContentLoaded` (or immediately if `document.readyState !== "loading"`).
   - Finds `document.getElementById("rememberMe")`; returns early if absent or not an input.
   - Detects validation error alerts via `document.querySelector('[role="alert"], .pf-m-danger, .alert-error')`.
   - Wraps `sessionStorage` reads/writes in `try/catch`.
   - Checks `checkbox.checked = true` only when `!checkbox.checked && !hasError && !wasExplicitlyUnchecked`.
   - Attaches a `change` listener that sets/removes `classifyre:iam:rememberMeUnchecked` in `sessionStorage`.
2. In `helm/classifyre/files/iam/theme/login/theme.properties`, add `scripts=js/remember-me.js`.
3. In `helm/classifyre/templates/iam-theme-configmap.yaml` and `docker/rootfs/opt/classifyre/install-iam-theme.sh`, extend the cache-busting extension group from `(css|svg|png|woff2|ico)` to `(css|js|svg|png|woff2|ico)` so `remember-me.js?v=<hash>` is cache-busted identically in Helm and Docker.
4. Regenerate `helm/snapshots/default.yaml` (`bash scripts/helm-snapshot.sh`) and confirm `scripts=js/remember-me.js?v=...` appears in the rendered theme ConfigMap.

- [ ] **Step 4: Run tests and Helm checks**

Run:
```bash
bun run --cwd apps/web test:unit -- lib/iam/remember-me-script.spec.ts
bash scripts/helm-lint.sh
bash scripts/helm-snapshot.sh --check
```
Expected: All pass.

- [ ] **Step 5: Commit Task 2**

```bash
git add helm/classifyre/files/iam/theme/login/resources/js/remember-me.js helm/classifyre/files/iam/theme/login/theme.properties helm/classifyre/templates/iam-theme-configmap.yaml docker/rootfs/opt/classifyre/install-iam-theme.sh apps/web/lib/iam/remember-me-script.spec.ts helm/snapshots/default.yaml
git commit -m "feat(iam): pre-tick Remember me checkbox in Classifyre login theme"
```

---

### Task 3: Server-side single-flight `renew()` & single-writer `apps/web/proxy.ts`

**Files:**
- Modify: `apps/web/lib/iam/session.ts`
- Modify: `apps/web/lib/iam/session.spec.ts`
- Modify: `apps/web/proxy.ts`
- Create: `apps/web/lib/iam/proxy.spec.ts`

**Interfaces:**
- Produces in `apps/web/lib/iam/session.ts`:
  - `renew(config: IamWebConfig, sealedRefresh: string | undefined): Promise<TokenSet | null>` (unchanged signature; coalesces concurrent in-flight refreshes for the same plaintext refresh token and caches successful `TokenSet` results for 5 seconds keyed by `sha256(refreshToken)` — never caches `null` or `IdentityUnavailableError`).
  - `resetRenewCacheForTests(): void` (clears in-flight and settled caches for deterministic tests).
- Updates `apps/web/proxy.ts`:
  - `proxy(request: NextRequest): Promise<NextResponse>` — no longer calls `renew()`; skips readiness check whenever `SESSION_COOKIE` or `REFRESH_COOKIE` is present; keeps `checkDeploymentReadiness()` on unauthenticated page navigations; excludes `api/` from `config.matcher`.

- [ ] **Step 1: Write failing unit tests in `apps/web/lib/iam/session.spec.ts` and `apps/web/lib/iam/proxy.spec.ts`**

1. In `apps/web/lib/iam/session.spec.ts`, add tests:
   - `coalesces concurrent renew() calls for the same refresh token into one token request` (two parallel `renew(config, seal(config, "rt-1"))` calls → `global.fetch` called once, both resolve to the same `TokenSet`).
   - `reuses a successful renew() result briefly to absorb duplicate rotation requests` (second sequential `renew()` within 5s with same plaintext token → `global.fetch` still called once; after advancing fake timers by 6s → calls `fetch` again).
   - `does not cache refused (null) or unavailable (503) renew() outcomes` (two sequential `renew()` calls after 400 or 503 → `fetch` called twice).
   - `honors long Remember Me refresh_expires_in on session cookies` (`refresh_expires_in: 1209600` → all cookies get `maxAge: 1209600`).
2. Create `apps/web/lib/iam/proxy.spec.ts`, mocking `@/lib/iam/readiness` and `global.fetch`, testing:
   - `does not call the token endpoint when cf_session is expired and cf_refresh is present` (`fetch` called 0 times, returns pass-through response without `Set-Cookie`).
   - `checks readiness and rewrites to /auth/starting/ on unauthenticated page load when not ready` (no cookies, `readiness.ready = false` → rewrite header points to `/auth/starting/`).
   - `passes through unauthenticated page loads when deployment is ready`.
   - `excludes /api/ from the proxy matcher` (checks `config.matcher[0].source` does not match `/api/namespaces`).

- [ ] **Step 2: Run unit tests to verify they fail**

Run: `bun run --cwd apps/web test:unit -- lib/iam/session.spec.ts lib/iam/proxy.spec.ts`
Expected: FAIL (concurrent `renew()` calls `fetch` twice; `proxy.ts` calls `fetch` on expired `cf_session` and matches `/api/`).

- [ ] **Step 3: Implement single-flight `renew()` in `apps/web/lib/iam/session.ts` and simplify `apps/web/proxy.ts`**

1. In `apps/web/lib/iam/session.ts`:
   - Add module-level `inFlightRenewals = new Map<string, Promise<TokenSet | null>>()` and `recentRenewals = new Map<string, { tokens: TokenSet; expiresAt: number }>()` with `RECENT_RENEWAL_TTL_MS = 5_000` (and prune expired entries when size grows > 64 so memory stays bounded).
   - Key by `createHash("sha256").update(refreshToken).digest("hex")` (keyed on the *plaintext* refresh token so two different AES-GCM ciphertexts for the same token — if any — still coalesce, and raw tokens are never held as map keys).
   - Inside `renew()`: check `recentRenewals`, then `inFlightRenewals`, otherwise start `tokenRequest(...)`, cache non-null results for 5s on resolve, always delete from `inFlightRenewals` in `finally`.
   - Export `resetRenewCacheForTests()`.
2. In `apps/web/proxy.ts`:
   - Remove `renew`, `needsRenewal`, `secondsLeft`, `sessionCookies`, `cookieOptions`, `IdentityUnavailableError`, `iamWebConfig` imports/calls.
   - If `request.cookies.get(SESSION_COOKIE)?.value || request.cookies.get(REFRESH_COOKIE)?.value`, return `NextResponse.next()`.
   - Otherwise, if `isPageNavigation(request)`, check `checkDeploymentReadiness()` and rewrite to `/auth/starting/` when `!readiness.ready`.
   - Update `config.matcher[0].source` to exclude `api/`: `"/((?!api/|auth/|iam/|mcp/|socket\\.io/|_next/|docs/|[^/]+/mcp(?:/|$)|.*\\.[a-zA-Z0-9]+$).*)"`.

- [ ] **Step 4: Run unit tests and typecheck**

Run:
```bash
bun run --cwd apps/web test:unit -- lib/iam/session.spec.ts lib/iam/proxy.spec.ts
bun run --cwd apps/web typecheck
```
Expected: All pass.

- [ ] **Step 5: Commit Task 3**

```bash
git add apps/web/lib/iam/session.ts apps/web/lib/iam/session.spec.ts apps/web/proxy.ts apps/web/lib/iam/proxy.spec.ts
git commit -m "fix(web): make /auth/refresh the single token-rotation writer with single-flight coalescing"
```

---

### Task 4: Cross-tab Web Locks refresh coordinator & hidden-tab guard (`apps/web`)

**Files:**
- Create: `apps/web/lib/iam/refresh-coordinator.ts`
- Create: `apps/web/lib/iam/refresh-coordinator.spec.ts`
- Modify: `apps/web/components/iam-session.tsx`

**Interfaces:**
- Produces in `apps/web/lib/iam/refresh-coordinator.ts`:
  - `export type RefreshOutcome = "refreshed" | "deferred" | "unavailable" | "expired";`
  - `export interface RefreshCoordinatorDeps { isHidden(): boolean; now(): number; requestLock<T>(name: string, fn: () => Promise<T>): Promise<T>; readRefreshedAt(): number | null; writeRefreshedAt(ts: number): void; postRefresh(): Promise<number>; }`
  - `export interface RefreshCoordinator { refreshOnUnauthorized(): Promise<RefreshOutcome>; onVisibilityChange(): Promise<RefreshOutcome | null>; }`
  - `export function createRefreshCoordinator(deps?: Partial<RefreshCoordinatorDeps>): RefreshCoordinator`
  - Constants: lock name `"classifyre-iam-refresh"`, storage key `"classifyre:iam:refreshedAt"`, recent refresh window `3_000` ms.
- Consumed by `apps/web/components/iam-session.tsx`.

- [ ] **Step 1: Write failing unit tests in `apps/web/lib/iam/refresh-coordinator.spec.ts`**

Test all 7 scenarios using injected fake deps (shared fake lock + shared fake storage for multi-tab tests):
1. **Hidden tab defers refresh:** `isHidden() === true` → `refreshOnUnauthorized()` returns `"deferred"` and calls `postRefresh` 0 times.
2. **Becoming visible refreshes once after a deferred 401:** After `"deferred"`, switching `isHidden()` to `false` and calling `onVisibilityChange()` calls `postRefresh` once and returns `"refreshed"`; calling `onVisibilityChange()` again returns `null` without calling `postRefresh`.
3. **Becoming visible without a prior deferred 401 is a no-op:** `onVisibilityChange()` returns `null` and calls `postRefresh` 0 times (no gratuitous refresh on tab switches).
4. **Two tabs hitting 401 concurrently trigger only ONE `POST /auth/refresh/`:** Two coordinator instances sharing one serialized `requestLock` and one `refreshedAt` store call `refreshOnUnauthorized()` in parallel → `postRefresh` is called exactly once, both resolve to `"refreshed"`.
5. **Slow in-flight 401 arriving within 3s of another tab's refresh skips `POST /auth/refresh/`:** Tab A completes at `t=1000`, Tab B calls `refreshOnUnauthorized()` at `t=2500` → returns `"refreshed"` without calling `postRefresh`; at `t=5000` → calls `postRefresh`.
6. **503 returns `"unavailable"` and 401 returns `"expired"`** without stamping `refreshedAt`.
7. **Default browser deps degrade safely when `localStorage` throws `SecurityError` or `navigator.locks` is unavailable** → `refreshOnUnauthorized()` still completes via `postRefresh` and returns `"refreshed"`.

- [ ] **Step 2: Run test to verify it fails**

Run: `bun run --cwd apps/web test:unit -- lib/iam/refresh-coordinator.spec.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement `apps/web/lib/iam/refresh-coordinator.ts` and wire into `apps/web/components/iam-session.tsx`**

1. Create `apps/web/lib/iam/refresh-coordinator.ts`:
   - Default `requestLock` uses `navigator.locks.request(name, fn)` when available, else falls back to an in-tab promise queue.
   - Default `readRefreshedAt` / `writeRefreshedAt` wrap `window.localStorage` in `try/catch`.
   - Default `postRefresh` calls `fetch("/auth/refresh/", { method: "POST", credentials: "same-origin" })` and returns `response.status` (or `503` on network throw).
   - Inside `runCoordinatedRefresh()`: capture `startedAt = deps.now()` before acquiring the lock; inside the lock check `last = deps.readRefreshedAt()`; if `last !== null && (last >= startedAt || deps.now() - last < RECENT_REFRESH_WINDOW_MS)` return `"refreshed"`; otherwise call `deps.postRefresh()`, write `deps.now()` on `204` → `"refreshed"`, `503` → `"unavailable"`, else `"expired"`.
   - `refreshOnUnauthorized()`: if `deps.isHidden()`, set `pendingVisibleRefresh = true` and return `"deferred"`; else clear `pendingVisibleRefresh` and call `runCoordinatedRefresh()`.
   - `onVisibilityChange()`: if `!deps.isHidden() && pendingVisibleRefresh`, clear `pendingVisibleRefresh` and call `runCoordinatedRefresh()`, else return `null`.
2. Update `apps/web/components/iam-session.tsx`:
   - Instantiate `const coordinator = createRefreshCoordinator()` inside the `useEffect` in `IamProvider`.
   - Replace the raw `fetch("/auth/refresh/", ...)` block in `setUnauthorizedHandler` with `const outcome = await coordinator.refreshOnUnauthorized()`:
     - `"refreshed"` → return `true`
     - `"deferred"` → return `false` (no redirect while hidden)
     - `"unavailable"` → `await redirectIfStarting(); return false;`
     - `"expired"` → redirect to `/auth/login/?returnTo=...` and return `false`
   - Register a `document.addEventListener("visibilitychange", ...)` listener (cleaned up on unmount) that calls `coordinator.onVisibilityChange()` and on `"expired"` redirects to `/auth/login/?returnTo=...` (and on `"unavailable"` calls `redirectIfStarting()`).

- [ ] **Step 4: Run web unit tests, lint, and typecheck**

Run:
```bash
bun run --cwd apps/web test:unit
bun run --cwd apps/web typecheck
bun run --cwd apps/web lint
```
Expected: All pass.

- [ ] **Step 5: Commit Task 4**

```bash
git add apps/web/lib/iam/refresh-coordinator.ts apps/web/lib/iam/refresh-coordinator.spec.ts apps/web/components/iam-session.tsx
git commit -m "feat(web): coordinate token refresh across tabs with Web Locks and pause in hidden tabs"
```

---

### Task 5: Operator docs, release notes fragment, and live Skaffold verification

**Files:**
- Modify: `apps/docs/app/access/operations/page.mdx` (add concise section on sessions, Remember Me, refresh token rotation, and `iam.session.managed: false` for Keycloak Admin UI overrides)
- Create: `changelog.d/keycloak-remember-me-sessions.added.md`

- [ ] **Step 1: Update operator docs and add release-notes fragment**

1. Add a concise **Sessions and Remember Me** subsection to `apps/docs/app/access/operations/page.mdx` documenting:
   - Default timeouts (5-min access token; 30-min idle / 10-h max normal login; 14-day idle / 49-day max with Remember Me; refresh token rotation on with max reuse `0`).
   - How operators can change them via Helm (`iam.session.*`), or directly in Keycloak Admin UI (setting `iam.session.managed: false` so Helm upgrades keep UI changes).
   - How external company directories remain bounded by `iam.directorySignInMaxAgeHours` (30 days default).
2. Create `changelog.d/keycloak-remember-me-sessions.added.md` following the `release-notes` skill (user-facing sentences, no implementation jargon).
3. Validate the fragment:
   Run: `bun run changelog:check`
   Expected: PASS.

- [ ] **Step 2: Commit docs & release notes**

```bash
git add apps/docs/app/access/operations/page.mdx changelog.d/keycloak-remember-me-sessions.added.md
git commit -m "docs(iam): document Remember Me sessions, rotation, and Keycloak UI override"
```

- [ ] **Step 3: Deploy updated chart to the Skaffold dev stack and verify live**

Verify against the live `classifyre-dev` k3d cluster + local web dev server (`http://localhost:3000`, Keycloak at `http://localhost:8280/iam`):
1. **Realm settings applied:** Query Keycloak realm `classifyre` via `kcadm.sh get realms/classifyre` and confirm:
   - `rememberMe: true`
   - `ssoSessionIdleTimeout: 1800`
   - `ssoSessionMaxLifespan: 36000`
   - `ssoSessionIdleTimeoutRememberMe: 1209600`
   - `ssoSessionMaxLifespanRememberMe: 4233600`
   - `revokeRefreshToken: true`
   - `refreshTokenMaxReuse: 0`
   - `accessTokenLifespan: 300`
2. **Login page & Remember Me default:** Open `http://localhost:3000/auth/login` in a real browser (Playwright) and verify `#rememberMe` is visible and **checked by default**; verify unchecking it + triggering a bad-username error keeps it unchecked.
3. **Persistent Remember Me session & browser restart:** Sign in with Remember Me checked, inspect browser cookies and verify:
   - `cf_refresh` is `HttpOnly`, `SameSite=Lax`, with `Max-Age ≈ 1209600` (14 days, persistent).
   - Keycloak's `KEYCLOAK_IDENTITY` cookie is persistent.
   - Expire/delete `cf_session` (simulating sleep/browser restart with persisted `cf_refresh`), reload a workspace page, and confirm the app silently calls `POST /auth/refresh/` (`204`), issues a rotated `cf_refresh`, and loads workspace data with no password prompt.
   - Delete all `cf_*` cookies while keeping Keycloak's persistent `KEYCLOAK_IDENTITY` cookie, open the app, and confirm silent SSO login returns fresh tokens without asking for a password.
4. **Refresh token rotation & replay detection:** Capture `cf_refresh` before a refresh (`R1`), call `POST /auth/refresh/` → gets `204` and `R2`; replay `R1` to `POST /auth/refresh/` → gets `401` and Keycloak revokes the session so `R2` also fails on next refresh.
5. **Multi-tab concurrent 401 refresh:** Sign in with Remember Me, open two tabs on the same workspace, clear `cf_session` (keep `cf_refresh`), trigger API fetches in both tabs simultaneously → confirm only ONE `POST /auth/refresh/` hits the server, both tabs recover with `200`, and the session stays alive.
6. **Keycloak Admin UI override & `IAM_SESSION_MANAGED=false`:** Change `ssoSessionIdleTimeoutRememberMe` directly in Keycloak via `kcadm.sh` (simulating Admin UI), sign in, confirm `cf_refresh` `Max-Age` immediately reflects the new value; re-run `setup-realm.sh` with `IAM_SESSION_MANAGED=false` and confirm the UI value is preserved; then restore the chart's default realm settings via `setup-realm.sh` (`IAM_SESSION_MANAGED=true`).

- [ ] **Step 4: Final verification sweep**

Run:
```bash
bun run --cwd apps/web test:unit
bun run --cwd apps/web typecheck
bun run --cwd apps/web lint
bash scripts/helm-lint.sh
bash scripts/helm-validate.sh
bash scripts/helm-snapshot.sh --check
bun run changelog:check
```
Expected: All pass with zero warnings/errors.
