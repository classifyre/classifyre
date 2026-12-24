import type { TenantMcpTokenDto } from "@workspace/api-client";
import type { TranslationKey } from "@/i18n";

/** The agents people connect, the ones that need least explaining first. */
export const AGENT_CLIENTS = [
  "claudeCode",
  "codex",
  "copilot",
  "claude",
  "copilotStudio",
  "other",
] as const;
export type AgentClient = (typeof AGENT_CLIENTS)[number];

export interface SetupStep {
  /** What to do with the text below. */
  label: TranslationKey;
  text: string;
}

/** Where a client keeps the token when it reads it from the environment. */
const TOKEN_VAR = "CLASSIFYRE_TOKEN";
const SERVER = "classifyre";

/**
 * What to paste where, per client, as its own documentation has it
 * (docs/prd/WF-workflows.md §6b lists the pages).
 */
export function setupSteps(
  client: AgentClient,
  { url, token }: { url: string; token: string },
): SetupStep[] {
  switch (client) {
    case "claudeCode":
      return [
        {
          label: "workflows.agent.setup.terminal",
          text: `claude mcp add --transport http ${SERVER} ${url} --header "Authorization: Bearer ${token}"`,
        },
      ];
    case "codex":
      return [
        {
          label: "workflows.agent.setup.codexFile",
          text: `[mcp_servers.${SERVER}]\nurl = "${url}"\nbearer_token_env_var = "${TOKEN_VAR}"`,
        },
        {
          label: "workflows.agent.setup.environment",
          text: `export ${TOKEN_VAR}="${token}"`,
        },
      ];
    case "copilot":
      return [
        {
          label: "workflows.agent.setup.copilotFile",
          text: JSON.stringify(
            {
              mcpServers: {
                [SERVER]: {
                  type: "http",
                  url,
                  headers: { Authorization: `Bearer \${${TOKEN_VAR}}` },
                },
              },
            },
            null,
            2,
          ),
        },
        {
          label: "workflows.agent.setup.environment",
          text: `export ${TOKEN_VAR}="${token}"`,
        },
      ];
    case "claude":
      return [
        { label: "workflows.agent.setup.claudeUrl", text: url },
        {
          label: "workflows.agent.setup.claudeKey",
          text: token,
        },
      ];
    case "copilotStudio":
      return [
        { label: "workflows.agent.setup.studioUrl", text: url },
        {
          label: "workflows.agent.setup.studioKey",
          text: `Bearer ${token}`,
        },
      ];
    case "other":
      return [
        { label: "workflows.agent.setup.otherUrl", text: url },
        {
          label: "workflows.agent.setup.otherHeader",
          text: `Authorization: Bearer ${token}`,
        },
      ];
  }
}

/** Clients that call from their maker's servers, not from this computer. */
export const callsFromTheInternet = (client: AgentClient): boolean =>
  client === "claude" || client === "copilotStudio";

/** Whether an address can only be reached from this computer or network. */
export function isLocalAddress(url: string): boolean {
  const { hostname } = new URL(url);
  return (
    !hostname.includes(".") ||
    /\.(local|localhost|internal|lan|home|test)$/.test(hostname) ||
    /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(hostname) ||
    hostname.startsWith("[")
  );
}

type Connection = Pick<
  TenantMcpTokenDto,
  "mine" | "isActive" | "workspaceIds" | "lastUsedAt" | "createdAt"
>;

/** Whether a token opens a workspace; one without a list opens them all. */
export const reachesWorkspace = (
  token: Pick<Connection, "workspaceIds">,
  workspaceId: string,
): boolean => !token.workspaceIds || token.workspaceIds.includes(workspaceId);

/**
 * The connections somebody can go on using for a workspace: their own working
 * ones, those that reach it first, then the last used.
 */
export function usableConnections<T extends Connection>(
  tokens: readonly T[],
  workspaceId: string,
): T[] {
  const time = (token: T) => (token.lastUsedAt ?? token.createdAt).getTime();
  return tokens
    .filter((token) => token.mine && token.isActive)
    .sort(
      (a, b) =>
        Number(reachesWorkspace(b, workspaceId)) -
          Number(reachesWorkspace(a, workspaceId)) ||
        Number(Boolean(b.lastUsedAt)) - Number(Boolean(a.lastUsedAt)) ||
        time(b) - time(a),
    );
}
