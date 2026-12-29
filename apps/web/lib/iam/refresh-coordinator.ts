import { notifySessionRefreshed } from "./socket-session";

/**
 * Cross-tab and visibility-aware refresh coordinator for browser sessions.
 *
 * With Keycloak refresh token rotation (`revokeRefreshToken=true`,
 * `refreshTokenMaxReuse=0`), two tabs refreshing simultaneously would replay
 * the same refresh token and revoke the whole SSO session. This coordinator:
 * - pauses refreshes while a tab is hidden (zero network calls so background
 *   pollers cannot defeat idle timeouts) and resumes them when the tab becomes
 *   visible (so background-opened tabs recover initial loads transparently);
 * - serializes `POST /auth/refresh/` across tabs using the Web Locks API;
 * - stores only a timestamp (`classifyre:iam:refreshedAt`, never a token) in
 *   `localStorage` so waiting or slow in-flight tabs reuse the fresh HttpOnly
 *   cookie written by the winning tab;
 * - distinguishes a cleared stale session (`expired`) from an anonymous visitor
 *   (`unauthenticated`) so public pages retry cleanly once stale cookies are
 *   removed without looping on protected actions.
 */

export type RefreshOutcome =
  | "refreshed"
  | "deferred"
  | "unavailable"
  | "expired"
  | "unauthenticated";

export interface PostRefreshResult {
  status: number;
  clearedSession: boolean;
}

export interface RefreshCoordinatorDeps {
  isHidden(): boolean;
  now(): number;
  requestLock<T>(name: string, fn: () => Promise<T>): Promise<T>;
  readRefreshedAt(): number | null;
  writeRefreshedAt(ts: number): void;
  postRefresh(): Promise<PostRefreshResult>;
}

export interface RefreshCoordinator {
  refreshOnUnauthorized(): Promise<RefreshOutcome>;
  onVisibilityChange(): Promise<RefreshOutcome | null>;
  dispose(): void;
}

export const REFRESHED_AT_KEY = "classifyre:iam:refreshedAt";
const LOCK_NAME = "classifyre-iam-refresh";
const RECENT_REFRESH_WINDOW_MS = 3_000;
const DIRECTORY_PATH_RE = /^\/(?:(?:en|de|es|it|fr|sv|pl)\/?)?$/;

/** True only for the root workspace directory (`/` or `/<locale>/`), never authenticated routes like `/tenant/` or `/platform/`. */
export function isDirectoryPath(pathname: string): boolean {
  return DIRECTORY_PATH_RE.test(pathname);
}

function createFallbackLock() {
  let tail: Promise<unknown> = Promise.resolve();
  return <T,>(_name: string, fn: () => Promise<T>): Promise<T> => {
    const run = tail.then(fn, fn);
    tail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };
}

function defaultDeps(): RefreshCoordinatorDeps {
  const fallbackLock = createFallbackLock();

  return {
    isHidden: () =>
      typeof document !== "undefined" && document.visibilityState === "hidden",
    now: () => Date.now(),
    requestLock: async <T,>(name: string, fn: () => Promise<T>): Promise<T> => {
      if (
        typeof navigator !== "undefined" &&
        navigator.locks &&
        typeof navigator.locks.request === "function"
      ) {
        return navigator.locks.request(name, fn);
      }
      return fallbackLock(name, fn);
    },
    readRefreshedAt: () => {
      try {
        if (typeof window === "undefined") return null;
        const raw = window.localStorage.getItem(REFRESHED_AT_KEY);
        if (!raw) return null;
        const parsed = Number(raw);
        return Number.isFinite(parsed) ? parsed : null;
      } catch {
        return null;
      }
    },
    writeRefreshedAt: (ts: number) => {
      try {
        if (typeof window === "undefined") return;
        window.localStorage.setItem(REFRESHED_AT_KEY, String(ts));
      } catch {
        // Ignore storage errors in restricted/private contexts.
      }
    },
    postRefresh: async () => {
      try {
        const response = await fetch("/auth/refresh/", {
          method: "POST",
          credentials: "same-origin",
          signal:
            typeof AbortSignal !== "undefined" && "timeout" in AbortSignal
              ? AbortSignal.timeout(15_000)
              : undefined,
        });
        return {
          status: response.status,
          clearedSession:
            response.headers.get("X-Classifyre-Session-Cleared") === "1",
        };
      } catch {
        return { status: 503, clearedSession: false };
      }
    },
  };
}

export function createRefreshCoordinator(
  overrides?: Partial<RefreshCoordinatorDeps>,
): RefreshCoordinator {
  const deps: RefreshCoordinatorDeps = { ...defaultDeps(), ...overrides };
  let visibilityWait: {
    promise: Promise<boolean>;
    resolve: (visible: boolean) => void;
  } | null = null;
  let pendingRefreshPromise: Promise<RefreshOutcome> | null = null;

  const runCoordinatedRefresh = (): Promise<RefreshOutcome> => {
    const startedAt = deps.now();
    return deps.requestLock(LOCK_NAME, async () => {
      const lastRefreshedAt = deps.readRefreshedAt();
      if (
        lastRefreshedAt !== null &&
        (lastRefreshedAt >= startedAt ||
          deps.now() - lastRefreshedAt < RECENT_REFRESH_WINDOW_MS)
      ) {
        notifySessionRefreshed();
        return "refreshed";
      }

      const result = await deps.postRefresh();
      if (result.status === 204) {
        deps.writeRefreshedAt(deps.now());
        notifySessionRefreshed();
        return "refreshed";
      }
      if (result.status === 503) {
        return "unavailable";
      }
      return result.clearedSession ? "expired" : "unauthenticated";
    });
  };

  const waitUntilVisible = (): Promise<boolean> => {
    if (!visibilityWait) {
      let resolve!: (visible: boolean) => void;
      const promise = new Promise<boolean>((res) => {
        resolve = res;
      });
      visibilityWait = { promise, resolve };
    }
    return visibilityWait.promise;
  };

  return {
    async refreshOnUnauthorized(): Promise<RefreshOutcome> {
      if (deps.isHidden()) {
        if (!pendingRefreshPromise) {
          pendingRefreshPromise = waitUntilVisible()
            .then((becameVisible) =>
              becameVisible ? runCoordinatedRefresh() : "deferred",
            )
            .finally(() => {
              pendingRefreshPromise = null;
            });
        }
        return pendingRefreshPromise;
      }
      return runCoordinatedRefresh();
    },

    async onVisibilityChange(): Promise<RefreshOutcome | null> {
      if (deps.isHidden() || !visibilityWait) {
        return null;
      }
      const waiter = visibilityWait;
      visibilityWait = null;
      const active = pendingRefreshPromise;
      waiter.resolve(true);
      return active ? await active : null;
    },

    dispose(): void {
      if (visibilityWait) {
        const waiter = visibilityWait;
        visibilityWait = null;
        waiter.resolve(false);
      }
    },
  };
}

export type UnauthorizedAction =
  | "retry"
  | "ignore"
  | "deferred"
  | "unavailable"
  | "login";

/**
 * Resolves what the browser should do after an API 401.
 *
 * The API returns `SIGN_IN_REQUIRED` both for anonymous visitors and for
 * signed-in users whose short-lived access token expired. Always try a
 * coordinated refresh first so a signed-in user with a valid `cf_refresh`
 * cookie recovers cleanly on `/` and in public workspaces. When refresh fails:
 * - if a stale session cookie was just cleared on a public page, retry once so
 *   the page loads cleanly as a visitor instead of rendering 401 errors;
 * - if no session existed at all (true visitor) on a public page, ignore
 *   without redirecting;
 * - otherwise redirect to sign-in.
 */
export async function resolveUnauthorizedAction({
  code,
  coordinator,
  isPublicWorkspace,
}: {
  code: string | null;
  coordinator: RefreshCoordinator;
  isPublicWorkspace: () => Promise<boolean>;
}): Promise<UnauthorizedAction> {
  const outcome = await coordinator.refreshOnUnauthorized();
  if (outcome === "refreshed") return "retry";
  if (outcome === "deferred") return "deferred";
  if (outcome === "unavailable") return "unavailable";
  if (code === "SIGN_IN_REQUIRED" && (await isPublicWorkspace())) {
    return outcome === "expired" ? "retry" : "ignore";
  }
  return "login";
}
