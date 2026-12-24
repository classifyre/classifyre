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
  /** Holds the token, so it is masked on screen. */
  secret?: boolean;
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
          secret: true,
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
          secret: true,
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
          secret: true,
        },
      ];
    case "claude":
      return [
        { label: "workflows.agent.setup.claudeUrl", text: url },
        {
          label: "workflows.agent.setup.claudeKey",
          text: token,
          secret: true,
        },
      ];
    case "copilotStudio":
      return [
        { label: "workflows.agent.setup.studioUrl", text: url },
        {
          label: "workflows.agent.setup.studioKey",
          text: `Bearer ${token}`,
          secret: true,
        },
      ];
    case "other":
      return [
        { label: "workflows.agent.setup.otherUrl", text: url },
        {
          label: "workflows.agent.setup.otherHeader",
          text: `Authorization: Bearer ${token}`,
          secret: true,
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

/** The text with the token's middle left out, for the screen. */
export function masked(text: string, token: string): string {
  return token ? text.replace(token, `${token.slice(0, 8)}…`) : text;
}
