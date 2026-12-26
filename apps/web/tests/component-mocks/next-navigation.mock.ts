/**
 * Component-test double for `next/navigation`.
 *
 * Playwright CT renders outside the Next app router, where `useRouter()` and
 * friends throw ("invariant expected app router to be mounted"). Mounted
 * components only need inert navigation, so nothing navigates and the pathname
 * is fixed. `window.__ctPushed` and `window.__ctReplaced` keep the last path a
 * component went to, or replaced the address with.
 */
type CtWindow = {
  __ctPathname?: string;
  __ctSearch?: string;
  __ctPushed?: string;
  __ctReplaced?: string;
};

export function useRouter() {
  return {
    push: (path: string) => {
      (window as CtWindow).__ctPushed = path;
    },
    replace: (path: string) => {
      (window as CtWindow).__ctReplaced = path;
    },
    back: () => {},
    forward: () => {},
    refresh: () => {},
    prefetch: async () => {},
  };
}

/** Set by `mount(…, { hooksConfig: { pathname } })`, see `playwright/index.tsx`. */
export function usePathname(): string {
  return (window as CtWindow).__ctPathname ?? "/";
}

/** Set by `mount(…, { hooksConfig: { search } })`. */
export function useSearchParams(): URLSearchParams {
  return new URLSearchParams((window as CtWindow).__ctSearch);
}

export function useParams(): Record<string, string> {
  return {};
}
