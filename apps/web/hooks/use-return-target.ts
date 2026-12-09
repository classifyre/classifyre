"use client";

import * as React from "react";
import { safeReturnPath, workspaceSlugOf } from "@/lib/return-path";

/**
 * Where "back" goes on a page outside any workspace (`/account/mcp`,
 * `/tenant/webhooks`): the page it was opened from (`?from=`, set by the
 * account menu and the workspace settings), else the workspace directory.
 * `from` is that page as given, null when the link carried none.
 */
export function useReturnTarget(): {
  href: string;
  workspaceSlug: string | null;
  from: string | null;
} {
  const [target, setTarget] = React.useState<{
    href: string;
    workspaceSlug: string | null;
    from: string | null;
  }>({ href: "/", workspaceSlug: null, from: null });
  React.useEffect(() => {
    const from = safeReturnPath(
      new URLSearchParams(window.location.search).get("from"),
    );
    if (from) {
      setTarget({ href: from, workspaceSlug: workspaceSlugOf(from), from });
    }
  }, []);
  return target;
}
