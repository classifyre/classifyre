"use client";

import * as React from "react";
import {
  Bot,
  Check,
  ChevronDown,
  Copy,
  KeyRound,
  Loader2,
  Plug,
  SquareTerminal,
  type LucideIcon,
} from "lucide-react";
import { siClaude, siClaudecode, siGithubcopilot } from "simple-icons";
import {
  api,
  type TenantMcpTokenDto,
  type WorkflowDetailDto,
} from "@workspace/api-client";
import {
  Alert,
  AlertDescription,
  Button,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Label,
  Switch,
  Textarea,
} from "@workspace/ui/components";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@workspace/ui/components/sheet";
import { simpleIconComponent } from "@workspace/ui/components/simple-icon";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@workspace/ui/components/toggle-group";
import { STATUS_TONE } from "@workspace/ui/lib/status-tone";
import { cn } from "@workspace/ui/lib/utils";
import { CopyBlock, useCopy } from "@/components/copy-block";
import { useNamespace } from "@/components/namespace-provider";
import { useAttempt } from "@/hooks/use-attempt";
import { useTranslation } from "@/hooks/use-translation";
import {
  AGENT_CLIENTS,
  callsFromTheInternet,
  isLocalAddress,
  reachesWorkspace,
  setupSteps,
  usableConnections,
  type AgentClient,
} from "@/lib/agent-clients";
import { formatRelative } from "@/lib/date";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import {
  ACCOUNT_MCP_PATH,
  currentPath,
  withReturnPath,
} from "@/lib/return-path";

const POLL_MS = 4000;

const ICONS: Record<
  AgentClient,
  LucideIcon | ReturnType<typeof simpleIconComponent>
> = {
  claudeCode: simpleIconComponent(siClaudecode),
  codex: SquareTerminal,
  copilot: simpleIconComponent(siGithubcopilot),
  claude: simpleIconComponent(siClaude),
  copilotStudio: Bot,
  other: Plug,
};

/**
 * Hands the workflow to the agent somebody already works with: lets agents
 * in, gives the agent its address and token, and a first thing to say to it.
 */
export function ConnectAgent({
  workflow,
  onStored,
}: {
  workflow: WorkflowDetailDto;
  onStored: (workflow: WorkflowDetailDto) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = React.useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button
          size="sm"
          variant="outline"
          className="rounded-[4px] border-2"
          data-testid="workflow-connect-agent"
        >
          <Plug className="mr-1.5 size-4" aria-hidden />
          {t("workflows.agent.button")}
        </Button>
      </SheetTrigger>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-xl">
        <SheetHeader className="border-b p-5">
          <SheetTitle>{t("workflows.agent.title")}</SheetTitle>
          <SheetDescription>
            {t("workflows.agent.description")}
          </SheetDescription>
        </SheetHeader>
        {open && <Steps workflow={workflow} onStored={onStored} />}
      </SheetContent>
    </Sheet>
  );
}

function Step({
  number,
  title,
  done,
  children,
}: {
  number: number;
  title: string;
  done?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-3 px-5 py-5">
      <span
        className={cn(
          "flex size-6 items-center justify-center rounded-[4px] border text-xs font-semibold",
          done && "border-transparent bg-accent text-accent-foreground",
        )}
        aria-hidden
      >
        {done ? <Check className="size-3.5" /> : number}
      </span>
      <div className="space-y-3">
        <h3 className="pt-0.5 text-sm font-semibold">{title}</h3>
        {children}
      </div>
    </section>
  );
}

interface Workspace {
  id: string;
  mcpEnabled: boolean;
}

/** Where agents connect, this workspace among those they can reach, and the tokens there are. */
function useConnections(onError: (message: string) => void) {
  const { t } = useTranslation();
  const { slug } = useNamespace();
  const [endpoint, setEndpoint] = React.useState("");
  const [workspace, setWorkspace] = React.useState<Workspace | null>(null);
  const [tokens, setTokens] = React.useState<TenantMcpTokenDto[]>([]);
  const fail = React.useRef(onError);
  fail.current = onError;

  React.useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    void (async () => {
      try {
        const [overview, workspaces] = await Promise.all([
          api.mcp.tenantMcpControllerOverview(),
          api.mcp.tenantMcpControllerWorkspaces(),
        ]);
        if (!alive) return;
        setEndpoint(
          new URL(overview.endpointPath, window.location.origin).toString(),
        );
        setWorkspace(workspaces.find((entry) => entry.slug === slug) ?? null);
      } catch (cause) {
        const why = await extractApiErrorMessage(cause, t("mcp.failedToLoad"));
        if (alive) fail.current(why);
      }
    })();
    const watch = async () => {
      try {
        const next = await api.mcp.tenantMcpControllerList();
        if (alive) setTokens(next);
      } catch {
        // Only tells whether the agent called yet; the next one does too.
      }
      if (alive) timer = setTimeout(() => void watch(), POLL_MS);
    };
    void watch();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [slug, t]);

  return { slug, endpoint, workspace, tokens, setTokens };
}

function Steps({
  workflow,
  onStored,
}: {
  workflow: WorkflowDetailDto;
  onStored: (workflow: WorkflowDetailDto) => void;
}) {
  const { t } = useTranslation();
  const [error, setError] = React.useState<string | null>(null);
  const { slug, endpoint, workspace, tokens, setTokens } =
    useConnections(setError);
  const { busy, attempt } = useAttempt(setError);
  const [mode, setMode] = React.useState<"new" | "existing">("new");
  /** Its token is shown once, and gone when this closes. */
  const [created, setCreated] = React.useState<{
    id: string;
    plain: string;
  } | null>(null);
  const [picked, setPicked] = React.useState<string | null>(null);
  /** On from the start; saved with the first step that connects an agent. */
  const [wanted, setWanted] = React.useState(true);

  const existing = workspace
    ? usableConnections(tokens, workspace.id).filter(
        (token) => token.id !== created?.id,
      )
    : [];
  const chosen = existing.find((token) => token.id === picked) ?? existing[0];
  const ready =
    mode === "existing"
      ? Boolean(chosen && workspace && reachesWorkspace(chosen, workspace.id))
      : Boolean(tokens.find((token) => token.id === created?.id)?.lastUsedAt);

  const run = (work: () => Promise<void>, fallback: string) => {
    setError(null);
    void attempt(work, fallback);
  };
  const storeAccess = async (enabled: boolean) => {
    if (enabled === workflow.agentAccess) return;
    onStored(
      await api.workflows.workflowsControllerAgentAccess({
        id: workflow.id,
        workflowAgentAccessDto: { enabled },
      }),
    );
  };
  const allow = (enabled: boolean) => {
    setWanted(enabled);
    run(() => storeAccess(enabled), t("workflows.agent.allowFailed"));
  };
  /** Opening this only to look lets nobody in; going on with a step does. */
  const letAgentsIn = () => {
    if (wanted && !workflow.agentAccess) allow(true);
  };
  const createToken = (client: AgentClient) =>
    run(async () => {
      if (wanted) await storeAccess(true);
      const token = await api.mcp.tenantMcpControllerCreate({
        createTenantMcpTokenDto: {
          name: t(`workflows.agent.clients.${client}`),
          workspaceIds: [workspace!.id],
        },
      });
      setCreated({ id: token.id, plain: token.plainTextToken });
    }, t("mcp.createFailed"));
  const letIn = (token: TenantMcpTokenDto) =>
    run(async () => {
      const next = await api.mcp.tenantMcpControllerUpdate({
        id: token.id,
        updateTenantMcpTokenDto: {
          workspaceIds: [...(token.workspaceIds ?? []), workspace!.id],
        },
      });
      setPicked(next.id);
      setTokens((all) => all.map((one) => (one.id === next.id ? next : one)));
    }, t("mcp.updateFailed"));

  return (
    <div className="divide-y">
      {error && (
        <div className="p-5">
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        </div>
      )}
      <Step
        number={1}
        title={t("workflows.agent.allow")}
        done={workflow.agentAccess}
      >
        <div className="flex items-start gap-3">
          <Switch
            id="workflow-agent-access"
            checked={workflow.agentAccess || wanted}
            disabled={busy}
            onCheckedChange={allow}
            data-testid="workflow-agent-access"
          />
          <Label
            htmlFor="workflow-agent-access"
            className="block text-sm font-normal leading-snug"
          >
            {t("workflows.agent.allowLabel")}
            <span className="mt-1 block text-xs text-muted-foreground">
              {t("workflows.agent.allowHint")}
              {wanted &&
                !workflow.agentAccess &&
                ` ${t("workflows.agent.allowPending")}`}
            </span>
          </Label>
        </div>
      </Step>

      <Step number={2} title={t("workflows.agent.connect")} done={ready}>
        {workspace && !workspace.mcpEnabled && (
          <Alert>
            <AlertDescription>
              <span>
                {t("workflows.agent.mcpOff")}{" "}
                {/* A full navigation: it lies outside the workspace. */}
                <a
                  href={withReturnPath(ACCOUNT_MCP_PATH, currentPath())}
                  className="underline"
                >
                  {t("mcp.title")}
                </a>
              </span>
            </AlertDescription>
          </Alert>
        )}
        <ToggleGroup
          type="single"
          size="sm"
          variant="outline"
          value={mode}
          onValueChange={(next) => {
            if (!next) return;
            setMode(next as typeof mode);
            if (next === "existing") letAgentsIn();
          }}
          aria-label={t("workflows.agent.connection")}
        >
          <ToggleGroupItem
            value="new"
            className="px-3 text-xs"
            data-testid="agent-connection-new"
          >
            {t("workflows.agent.new")}
          </ToggleGroupItem>
          <ToggleGroupItem
            value="existing"
            className="px-3 text-xs"
            disabled={!existing.length}
            title={
              existing.length ? undefined : t("workflows.agent.noneExisting")
            }
            data-testid="agent-connection-existing"
          >
            {t("workflows.agent.existing")}
          </ToggleGroupItem>
        </ToggleGroup>
        {mode === "existing" && chosen && workspace ? (
          <ExistingConnection
            connections={existing}
            chosen={chosen}
            workspaceId={workspace.id}
            busy={busy}
            onChoose={setPicked}
            onLetIn={letIn}
          />
        ) : (
          <NewConnection
            endpoint={endpoint}
            token={created?.plain ?? null}
            called={ready}
            disabled={busy || !workspace || !endpoint}
            onCreate={createToken}
          />
        )}
      </Step>

      <Step number={3} title={t("workflows.agent.ask")}>
        <AskAgent workflow={workflow} workspace={slug} onCopied={letAgentsIn} />
      </Step>
    </div>
  );
}

/** Choose the agent, create its token, and paste what it needs. */
function NewConnection({
  endpoint,
  token,
  called,
  disabled,
  onCreate,
}: {
  endpoint: string;
  /** Null until it is created. */
  token: string | null;
  /** The agent used it. */
  called: boolean;
  disabled: boolean;
  onCreate: (client: AgentClient) => void;
}) {
  const { t } = useTranslation();
  const [client, setClient] = React.useState<AgentClient>("claudeCode");
  const steps =
    token && endpoint ? setupSteps(client, { url: endpoint, token }) : [];
  // Some clients take the token by itself: then it is that step.
  const alone = steps.find((step) => step.text === token);
  return (
    <>
      <div
        role="radiogroup"
        aria-label={t("workflows.agent.which")}
        className="grid grid-cols-2 gap-2 sm:grid-cols-3"
      >
        {AGENT_CLIENTS.map((one) => {
          const Icon = ICONS[one];
          return (
            <button
              key={one}
              type="button"
              role="radio"
              aria-checked={client === one}
              onClick={() => setClient(one)}
              className={cn(
                "flex items-center gap-2 rounded-[4px] border px-2.5 py-2 text-left text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                client === one
                  ? "border-foreground bg-foreground text-background"
                  : "hover:bg-muted",
              )}
              data-testid={`agent-client-${one}`}
            >
              <span aria-hidden className="contents">
                <Icon className="size-4 shrink-0" />
              </span>
              {t(`workflows.agent.clients.${one}`)}
            </button>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">
        {t(`workflows.agent.hint.${client}`)}
      </p>
      {endpoint && callsFromTheInternet(client) && isLocalAddress(endpoint) && (
        <Alert>
          <AlertDescription>
            {t("workflows.agent.notReachable")}
          </AlertDescription>
        </Alert>
      )}
      {token ? (
        <>
          <div
            className={cn(
              "space-y-2 rounded-[4px] border p-3",
              STATUS_TONE.active,
            )}
          >
            <div className="space-y-2 text-foreground">
              <CopyBlock
                label={t(alone?.label ?? "workflows.agent.token")}
                text={token}
                testId="agent-token"
              />
              <p className="text-xs text-muted-foreground">
                {t("workflows.agent.tokenOnce")}
              </p>
            </div>
          </div>
          {steps
            .filter((step) => step !== alone)
            .map((step) => (
              <CopyBlock
                key={step.label}
                label={t(step.label)}
                text={step.text}
              />
            ))}
          <p
            className="flex items-center gap-1.5 text-xs text-muted-foreground"
            role="status"
            data-testid="agent-call-state"
          >
            {called ? (
              <Check className="size-3.5" aria-hidden />
            ) : (
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
            )}
            {t(called ? "workflows.agent.called" : "workflows.agent.waiting")}
          </p>
        </>
      ) : (
        <div className="space-y-2">
          <Button
            size="sm"
            className="rounded-[4px]"
            disabled={disabled}
            onClick={() => onCreate(client)}
            data-testid="agent-create-token"
          >
            <KeyRound className="mr-1.5 size-4" aria-hidden />
            {t("workflows.agent.createToken")}
          </Button>
          <p className="text-xs text-muted-foreground">
            {t("workflows.agent.tokenHint")}
          </p>
        </div>
      )}
    </>
  );
}

/** Go on with an agent that is set up already: nothing to paste again. */
function ExistingConnection({
  connections,
  chosen,
  workspaceId,
  busy,
  onChoose,
  onLetIn,
}: {
  connections: TenantMcpTokenDto[];
  chosen: TenantMcpTokenDto;
  workspaceId: string;
  busy: boolean;
  onChoose: (id: string) => void;
  onLetIn: (token: TenantMcpTokenDto) => void;
}) {
  const { t } = useTranslation();
  const ready = reachesWorkspace(chosen, workspaceId);
  return (
    <>
      <div
        role="radiogroup"
        aria-label={t("workflows.agent.existing")}
        className="max-h-60 divide-y overflow-y-auto rounded-[4px] border"
        data-testid="agent-connections"
      >
        {connections.map((token) => {
          const active = token.id === chosen.id;
          return (
            <button
              key={token.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChoose(token.id)}
              className={cn(
                "flex w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-muted/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                active && "bg-muted/60",
              )}
            >
              <span
                className={cn(
                  "flex size-4 shrink-0 items-center justify-center rounded-full border",
                  active && "border-foreground",
                )}
                aria-hidden
              >
                {active && (
                  <span className="size-2 rounded-full bg-foreground" />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">
                  {token.name}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {token.lastUsedAt
                    ? t("workflows.agent.lastCall", {
                        when: formatRelative(token.lastUsedAt),
                      })
                    : t("mcp.neverUsed")}
                  {!reachesWorkspace(token, workspaceId) &&
                    ` · ${t("workflows.agent.elsewhere")}`}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      {ready ? (
        <p className="text-sm" data-testid="agent-connected">
          {t("workflows.agent.ready")}
        </p>
      ) : (
        <Button
          size="sm"
          variant="outline"
          className="rounded-[4px]"
          disabled={busy}
          onClick={() => onLetIn(chosen)}
          data-testid="agent-let-in"
        >
          {t("workflows.agent.letIn", { name: chosen.name })}
        </Button>
      )}
      <p className="text-xs text-muted-foreground">
        {t("workflows.agent.existingHint")}
      </p>
    </>
  );
}

/** What to say to the agent: the wish, wrapped in what it has to know. */
function AskAgent({
  workflow,
  workspace,
  onCopied,
}: {
  workflow: WorkflowDetailDto;
  /** Its slug, as the tools take it. */
  workspace: string;
  onCopied: () => void;
}) {
  const { t } = useTranslation();
  const { copied, copy } = useCopy();
  const [wish, setWish] = React.useState("");
  const prompt = [
    t("workflows.agent.prompt.intro", {
      name: workflow.name,
      id: workflow.id,
      workspace,
    }),
    wish.trim() || t("workflows.agent.prompt.wish"),
    t("workflows.agent.prompt.how"),
  ].join("\n\n");
  return (
    <>
      <Label htmlFor="agent-wish" className="text-xs">
        {t("workflows.agent.wish")}
      </Label>
      <Textarea
        id="agent-wish"
        value={wish}
        rows={3}
        onChange={(event) => setWish(event.target.value)}
        placeholder={t("workflows.agent.wishPlaceholder")}
        className="rounded-[4px] text-sm"
        data-testid="agent-wish"
      />
      <Collapsible className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            className="rounded-[4px]"
            onClick={() => {
              void copy(prompt);
              onCopied();
            }}
            data-testid="agent-copy-prompt"
          >
            {copied ? (
              <Check className="mr-1.5 size-4" aria-hidden />
            ) : (
              <Copy className="mr-1.5 size-4" aria-hidden />
            )}
            {t("workflows.agent.prompt.copy")}
          </Button>
          <CollapsibleTrigger asChild>
            <Button
              size="sm"
              variant="ghost"
              className="group rounded-[4px] text-muted-foreground"
              data-testid="agent-show-prompt"
            >
              {t("workflows.agent.prompt.show")}
              <ChevronDown
                className="ml-1 size-3.5 transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none"
                aria-hidden
              />
            </Button>
          </CollapsibleTrigger>
        </div>
        <CollapsibleContent>
          <p
            className="max-h-60 overflow-y-auto whitespace-pre-wrap break-words rounded-[4px] border bg-muted/40 px-3 py-2 text-xs leading-relaxed"
            data-testid="agent-prompt"
          >
            {prompt}
          </p>
        </CollapsibleContent>
      </Collapsible>
      <p className="text-xs text-muted-foreground">
        {t("workflows.agent.watch")}
      </p>
    </>
  );
}
