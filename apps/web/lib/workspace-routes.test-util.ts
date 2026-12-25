import * as fs from "node:fs";
import * as path from "node:path";

const LOCALE_DIR = path.join(__dirname, "../app/[locale]");
const DASHBOARD_DIR = path.join(LOCALE_DIR, "[namespaceSlug]/(dashboard)");

export interface PageRoute {
  /** As the folders spell it: `/assets/[id]`. */
  route: string;
  /** The page only forwards to another address. */
  redirects: boolean;
}

function pagesUnder(root: string, skip?: string): PageRoute[] {
  const routes: PageRoute[] = [];
  const walk = (dir: string, route: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === skip) continue;
        // A folder in brackets, `(home)`, is not part of the address.
        const isGroup = /^\(.*\)$/.test(entry.name);
        walk(file, isGroup ? route : `${route}/${entry.name}`);
      } else if (entry.name === "page.tsx") {
        const source = fs.readFileSync(file, "utf8");
        routes.push({
          route: route || "/",
          // Forwards somewhere and draws nothing itself. The dashboard also
          // forwards old links, but has a page to show.
          redirects:
            /<NamespaceRedirect\b|router\.replace\(/.test(source) &&
            !/<(div|main|section)\b/.test(source),
        });
      }
    }
  };
  walk(root, "");
  return routes.sort((a, b) => a.route.localeCompare(b.route));
}

/** Every page inside a workspace, read from the route tree (for tests). */
export const workspaceRoutes = () => pagesUnder(DASHBOARD_DIR);

/** Every page outside a workspace: the directory, the tenant, the account. */
export const outsideRoutes = () => pagesUnder(LOCALE_DIR, "[namespaceSlug]");

/** A real address for a route: `/assets/[id]` with an id in it. */
export function sampleAddress(route: string): string {
  return route
    .replace(/\/\[\[\.\.\.[^\]]+\]\]/g, "")
    .replace(/\[key\]/g, "customer-email")
    .replace(/\[[^\]]+\]/g, "0b9c7a52-6f0e-4a41-9d5b-3c1f0a7e2d11");
}
