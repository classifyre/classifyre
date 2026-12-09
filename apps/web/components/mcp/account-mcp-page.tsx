"use client";

import * as React from "react";
import { ArrowLeft, Server } from "lucide-react";
import type { TenantMcpWorkspaceDto } from "@workspace/api-client";
import { Button } from "@workspace/ui/components/button";
import { AccountMcpTokens } from "@/components/mcp/account-mcp-tokens";
import { useTenant } from "@/hooks/use-tenant";
import { useTranslation } from "@/hooks/use-translation";
import { safeReturnPath, workspaceSlugOf } from "@/lib/return-path";

/**
 * Where "back" goes: the page this one was opened from (`?from=`, set by the
 * account menu and the workspace settings), else the workspace directory.
 */
function useReturnTarget(): { href: string; workspaceSlug: string | null } {
  const [target, setTarget] = React.useState<{
    href: string;
    workspaceSlug: string | null;
  }>({ href: "/", workspaceSlug: null });
  React.useEffect(() => {
    const from = safeReturnPath(new URLSearchParams(window.location.search).get("from"));
    if (from) setTarget({ href: from, workspaceSlug: workspaceSlugOf(from) });
  }, []);
  return target;
}

/**
 * `/account/mcp`: the signed-in person's MCP connections for their whole
 * tenant, outside any workspace. The account menu links here.
 */
export function AccountMcpPage() {
  const { t } = useTranslation();
  const tenant = useTenant();
  const back = useReturnTarget();
  const [workspaces, setWorkspaces] = React.useState<TenantMcpWorkspaceDto[]>([]);

  const workspaceName = React.useMemo(
    () => workspaces.find((w) => w.slug === back.workspaceSlug)?.name ?? null,
    [workspaces, back.workspaceSlug],
  );

  const backLabel =
    back.href === "/"
      ? t("access.allWorkspaces")
      : workspaceName
        ? t("mcp.backTo", { name: workspaceName })
        : t("mcp.back");

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-8" data-testid="account-mcp-page">
      <Button variant="ghost" size="sm" asChild className="-ml-2">
        {/* A full navigation: the way back may lead into a workspace. */}
        <a href={back.href} data-testid="account-mcp-back">
          <ArrowLeft className="h-4 w-4" /> {backLabel}
        </a>
      </Button>
      <div className="flex items-center gap-3">
        <Server className="h-6 w-6" />
        <div>
          <h1 className="font-serif text-3xl font-black uppercase tracking-[0.06em]">
            {t("account.mcp")}
          </h1>
          {tenant ? (
            <p className="text-sm text-muted-foreground">
              {t("account.tenant", { name: tenant.name })}
            </p>
          ) : null}
        </div>
      </div>
      <AccountMcpTokens onWorkspaces={setWorkspaces} />
    </div>
  );
}
