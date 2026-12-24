"use client";

import * as React from "react";
import Link from "next/link";
import { KeyRound } from "lucide-react";
import { api } from "@workspace/api-client";
import { Button } from "@workspace/ui/components";
import { CopyBlock } from "@/components/copy-block";
import { useNamespace } from "@/components/namespace-provider";
import { useTranslation } from "@/hooks/use-translation";
import {
  ACCOUNT_MCP_PATH,
  currentPath,
  withReturnPath,
} from "@/lib/return-path";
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

  return (
    <div className="space-y-4" data-testid="mcp-connect-panel">
      <p className="text-sm text-muted-foreground">{t("connect.mcp.intro")}</p>
      <CopyBlock
        label={t("connect.mcp.endpoint")}
        text={endpoint}
        testId="mcp-connect-endpoint"
      />
      <CopyBlock
        label={t("connect.mcp.askLabel")}
        text={prompt}
        testId="mcp-connect-prompt"
      />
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
