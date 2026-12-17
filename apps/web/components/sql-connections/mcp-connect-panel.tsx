"use client";

import * as React from "react";
import Link from "next/link";
import { Copy, KeyRound } from "lucide-react";
import { toast } from "sonner";
import { api } from "@workspace/api-client";
import { Button } from "@workspace/ui/components";
import { copyText } from "@workspace/ui/lib/copy-text";
import { useNamespace } from "@/components/namespace-provider";
import { useTranslation } from "@/hooks/use-translation";
import { ACCOUNT_MCP_PATH, currentPath, withReturnPath } from "@/lib/return-path";
import type { ConnectScope } from "./connect-tool-button";

const MCP_DOCS_HREF = "/docs/settings/mcp-server/";

/**
 * How an AI agent reaches these tables: the workspace's MCP server, a personal
 * token, and a first thing to ask. The agent gets what the person gets.
 */
export function McpConnectPanel({ scope }: { scope?: ConnectScope }) {
  const { t } = useTranslation();
  const { slug } = useNamespace();
  const [endpoint, setEndpoint] = React.useState("/mcp/");
  const [tokenHref, setTokenHref] = React.useState(ACCOUNT_MCP_PATH);

  React.useEffect(() => {
    setTokenHref(withReturnPath(ACCOUNT_MCP_PATH, currentPath()));
    // Served from the same origin as this page.
    const absolute = (path: string) =>
      new URL(path, window.location.origin).toString();
    setEndpoint(absolute("/mcp/"));
    let alive = true;
    api.mcp
      .tenantMcpControllerOverview()
      .then((overview) => {
        if (alive) setEndpoint(absolute(overview.endpointPath));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const prompt = scope
    ? t(`connect.mcp.ask.${scope.kind}`, { name: scope.name, workspace: slug })
    : t("connect.mcp.ask.workspace", { workspace: slug });

  const copy = async (value: string) => {
    if (await copyText(value)) toast.success(t("connect.mcp.copied"));
  };

  const line = (label: string, value: string, testId: string) => (
    <div className="space-y-1">
      <p className="text-xs font-medium">{label}</p>
      <div className="flex items-start gap-2 rounded-[4px] border border-border bg-muted/40 px-3 py-2">
        <code
          className="min-w-0 flex-1 whitespace-pre-wrap break-words font-mono text-xs"
          data-testid={testId}
        >
          {value}
        </code>
        <Button
          size="sm"
          variant="ghost"
          className="h-6 px-1.5"
          onClick={() => void copy(value)}
          aria-label={t("connect.mcp.copy", { label })}
          title={t("connect.mcp.copy", { label })}
        >
          <Copy className="size-3.5" aria-hidden />
        </Button>
      </div>
    </div>
  );

  return (
    <div className="space-y-4" data-testid="mcp-connect-panel">
      <p className="text-sm text-muted-foreground">{t("connect.mcp.intro")}</p>
      {line(t("connect.mcp.endpoint"), endpoint, "mcp-connect-endpoint")}
      {line(t("connect.mcp.askLabel"), prompt, "mcp-connect-prompt")}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href={MCP_DOCS_HREF}
          target="_blank"
          className="text-sm font-medium underline underline-offset-4"
        >
          {t("connect.mcp.docs")}
        </Link>
        <Button size="sm" asChild>
          {/* A full navigation: /account/mcp lives outside the workspace. */}
          <a href={tokenHref} data-testid="mcp-connect-token">
            <KeyRound className="mr-1.5 size-4" aria-hidden />
            {t("connect.mcp.token")}
          </a>
        </Button>
      </div>
    </div>
  );
}
