"use client";

import * as React from "react";
import {
  namespaceSlugFromPath,
  setUnauthorizedHandler,
  setUnavailableHandler,
} from "@workspace/api-client";
import { redirectIfStarting } from "@/lib/iam/client-readiness";
import {
  REFRESHED_AT_KEY,
  createRefreshCoordinator,
  isDirectoryPath,
  resolveUnauthorizedAction,
} from "@/lib/iam/refresh-coordinator";
import { isRefusedReason } from "@/lib/iam/refused-reasons";
import {
  notifySessionRefreshed,
  setSocketSessionRefresher,
} from "@/lib/iam/socket-session";

const IamConsoleContext = React.createContext(false);

/**
 * True when the realm's identity console is reachable through the app
 * (`iam.realmConsole`): operators get links to it, via `/auth/console/`.
 */
export function useIamConsole(): boolean {
  return React.useContext(IamConsoleContext);
}

/**
 * Sign-in state for the whole app (docs/prd §12.1). A 401 from the API means the session ran out between page loads: renew it once
 * and retry, or go to sign-in. The tokens never reach the browser; only the
 * server can renew.
 */
/** Asked of the API as it is, so a role taken away counts within a minute. */
async function isOperator(): Promise<boolean> {
  try {
    // Plain fetch, not the API client: a 401 here must not re-enter this handler.
    const base = (process.env.NEXT_PUBLIC_API_URL || "/api").replace(
      /\/+$/,
      "",
    );
    const response = await fetch(`${base}/platform/me`, {
      credentials: "same-origin",
    });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Whether the page is a workspace the visitor may read (a public one). A
 * visitor has no session to renew: inside a public workspace, a request for
 * something closed to them (settings, activity, SQL, …) simply fails and the
 * page goes on; only a workspace closed to them sends them to sign in.
 */
const publicSlugs = new Map<string, Promise<boolean>>();
function readsPublicWorkspace(): Promise<boolean> {
  const slug = namespaceSlugFromPath(window.location.pathname);
  // Outside a workspace, only the root workspace directory may show public
  // workspaces to visitors; authenticated routes (/tenant/, /platform/,
  // /namespaces/categories) always require sign-in.
  if (!slug) return Promise.resolve(isDirectoryPath(window.location.pathname));
  let known = publicSlugs.get(slug);
  if (!known) {
    known = (async () => {
      try {
        const base = (process.env.NEXT_PUBLIC_API_URL || "/api").replace(
          /\/+$/,
          "",
        );
        // Plain fetch, not the API client: no re-entry into this handler.
        const response = await fetch(`${base}/namespaces`, {
          credentials: "same-origin",
        });
        if (!response.ok) return false;
        const listed = (await response.json()) as Array<{ slug?: string }>;
        return listed.some((workspace) => workspace.slug === slug);
      } catch {
        return false;
      }
    })();
    publicSlugs.set(slug, known);
  }
  return known;
}

export function IamProvider({
  console: consoleEnabled = false,
  children,
}: {
  console?: boolean;
  children: React.ReactNode;
}) {
  React.useEffect(() => {
    const coordinator = createRefreshCoordinator();
    const redirectToLogin = () => {
      const returnTo = `${window.location.pathname}${window.location.search}`;
      window.location.assign(
        `/auth/login/?returnTo=${encodeURIComponent(returnTo)}`,
      );
    };

    const handleVisibilityChange = () => {
      void coordinator.onVisibilityChange();
    };
    const handleStorage = (event: StorageEvent) => {
      if (event.key === REFRESHED_AT_KEY && event.newValue) {
        notifySessionRefreshed();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("storage", handleStorage);
    setSocketSessionRefresher(() => coordinator.refreshOnUnauthorized());

    setUnavailableHandler(() => redirectIfStarting());
    setUnauthorizedHandler(async ({ code }) => {
      // Signed in, but in no tenant, in several or in a suspended one, or too
      // long after the last sign-in through the company directory: a renewed
      // session would be refused the same way, so say so instead of retrying.
      // An operator in no tenant has the Platform page instead.
      if (isRefusedReason(code)) {
        if (code === "NO_TENANT" && (await isOperator())) {
          if (!window.location.pathname.startsWith("/platform")) {
            window.location.assign("/platform/");
          }
          return false;
        }
        window.location.assign(`/auth/no-tenant/?reason=${code}`);
        return false;
      }

      const action = await resolveUnauthorizedAction({
        code,
        coordinator,
        isPublicWorkspace: readsPublicWorkspace,
      });
      if (action === "retry") return true;
      if (action === "deferred") return false;
      if (action === "ignore") {
        await redirectIfStarting();
        return false;
      }
      // The identity server is away for a moment: if the deployment is still
      // preparing, show the auto-refreshing setup screen; otherwise keep the
      // session and let the next request try again.
      if (action === "unavailable") {
        await redirectIfStarting();
        return false;
      }
      redirectToLogin();
      return false;
    });
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("storage", handleStorage);
      setSocketSessionRefresher(null);
      coordinator.dispose();
      setUnauthorizedHandler(null);
      setUnavailableHandler(null);
    };
  }, []);

  return (
    <IamConsoleContext.Provider value={consoleEnabled}>
      {children}
    </IamConsoleContext.Provider>
  );
}
