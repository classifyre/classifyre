"use client";

import { useTenant } from "@/hooks/use-tenant";
import { useUserScope, VISITOR_SCOPE } from "@/lib/user-scope";

/**
 * Whether a registry list can be trusted to say which remembered workspaces
 * are gone. A list is only the person's own when the API saw the same person
 * this browser remembers: if the sign-in lapsed under a page, the API answers
 * as it does for a visitor (the public workspaces only), and pruning against
 * that would wipe what the person had opened.
 */
export function useCanPruneWorkspaces(): boolean {
  const scope = useUserScope();
  const tenant = useTenant();
  if (!scope || !tenant) return false;
  return tenant.visitor === (scope === VISITOR_SCOPE);
}
