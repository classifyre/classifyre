"use client";

import * as React from "react";
import {
  Bot,
  Check,
  Copy,
  KeyRound,
  Loader2,
  Plug,
  SquareTerminal,
  type LucideIcon,
} from "lucide-react";
import { siClaude, siClaudecode, siGithubcopilot } from "simple-icons";
import { toast } from "sonner";
import {
  api,
  type TenantMcpTokenDto,
  type WorkflowDetailDto,
} from "@workspace/api-client";
import {
  Alert,
  AlertDescription,
  Button,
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
import { copyText } from "@workspace/ui/lib/copy-text";
import { cn } from "@workspace/ui/lib/utils";
import { useNamespace } from "@/components/namespace-provider";
import { useTranslation } from "@/hooks/use-translation";
import {
  AGENT_CLIENTS,
  callsFromTheInternet,
  isLocalAddress,
  masked,
  setupSteps,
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

function Steps({
  workflow,
  onStored,
}: {
  workflow: WorkflowDetailDto;
  onStored: (workflow: WorkflowDetailDto) => void;
}) {
  const { t } = useTranslation();
  const { slug } = useNamespace();
  const [client, setClient] = React.useState<AgentClient>("claudeCode");
  const [endpoint, setEndpoint] = React.useState("");
  const [workspace, setWorkspace] = React.useState<{
    id: string;
    mcpEnabled: boolean;
  } | null>(null);
  const [tokens, setTokens] = React.useState<TenantMcpTokenDto[]>([]);
  /** Shown once, and gone when this closes. */
  const [created, setCreated] = React.useState<{
    id: string;
    plain: string;
  } | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [wish, setWish] = React.useState("");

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
        if (alive) setError(why);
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

  const reaching = tokens
    .filter(
      (token) =>
        token.mine &&
        token.isActive &&
        workspace !== null &&
        (!token.workspaceIds || token.workspaceIds.includes(workspace.id)),
    )
    .sort(
      (a, b) => (b.lastUsedAt?.getTime() ?? 0) - (a.lastUsedAt?.getTime() ?? 0),
    );
  const fresh = created && tokens.find((token) => token.id === created.id);
  const used = created
    ? fresh?.lastUsedAt
      ? fresh
      : null
    : reaching.find((token) => token.lastUsedAt);

  const attempt = async (work: () => Promise<void>, fallback: string) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (cause) {
      setError(await extractApiErrorMessage(cause, fallback));
    } finally {
      setBusy(false);
    }
  };
  const allow = (enabled: boolean) =>
    attempt(async () => {
      onStored(
        await api.workflows.workflowsControllerAgentAccess({
          id: workflow.id,
          workflowAgentAccessDto: { enabled },
        }),
      );
    }, t("workflows.agent.allowFailed"));
  const createToken = () =>
    attempt(async () => {
      const token = await api.mcp.tenantMcpControllerCreate({
        createTenantMcpTokenDto: {
          name: t(`workflows.agent.clients.${client}`),
          workspaceIds: [workspace!.id],
        },
      });
      setCreated({ id: token.id, plain: token.plainTextToken });
    }, t("mcp.createFailed"));

  const copy = async (text: string) => {
    if (await copyText(text)) toast.success(t("connect.mcp.copied"));
    else toast.error(t("workflows.agent.copyFailed"));
  };

  const prompt = [
    t("workflows.agent.prompt.intro", {
      name: workflow.name,
      id: workflow.id,
      workspace: slug,
    }),
    wish.trim() || t("workflows.agent.prompt.wish"),
    t("workflows.agent.prompt.how"),
  ].join("\n\n");
  const steps =
    created && endpoint
      ? setupSteps(client, { url: endpoint, token: created.plain })
      : [];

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
            checked={workflow.agentAccess}
            disabled={busy}
            onCheckedChange={(next) => void allow(next)}
            data-testid="workflow-agent-access"
          />
          <Label
            htmlFor="workflow-agent-access"
            className="block text-sm font-normal leading-snug"
          >
            {t("workflows.agent.allowLabel")}
            <span className="mt-1 block text-xs text-muted-foreground">
              {t("workflows.agent.allowHint")}
            </span>
          </Label>
        </div>
      </Step>

      <Step
        number={2}
        title={t("workflows.agent.connect")}
        done={Boolean(used)}
      >
        {used && (
          <p
            className="flex flex-wrap items-center gap-1.5 text-sm"
            data-testid="agent-connected"
          >
            {t("workflows.agent.connected", {
              name: used.name,
              when: formatRelative(used.lastUsedAt),
            })}
          </p>
        )}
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
        {endpoint &&
          callsFromTheInternet(client) &&
          isLocalAddress(endpoint) && (
            <Alert>
              <AlertDescription>
                {t("workflows.agent.notReachable")}
              </AlertDescription>
            </Alert>
          )}
        {created ? (
          <div className="space-y-3">
            {steps.map((step) => (
              <Snippet
                key={step.label}
                label={t(step.label)}
                shown={masked(step.text, created.plain)}
                onCopy={() => void copy(step.text)}
              />
            ))}
            <p className="text-xs text-muted-foreground">
              {t("workflows.agent.tokenOnce")}
            </p>
            {!used && (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
                {t("workflows.agent.waiting")}
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            <Button
              size="sm"
              variant={used ? "outline" : "default"}
              className="rounded-[4px]"
              disabled={busy || !workspace || !endpoint}
              onClick={() => void createToken()}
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
      </Step>

      <Step number={3} title={t("workflows.agent.ask")}>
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
        <Snippet
          label={t("workflows.agent.prompt.label")}
          shown={prompt}
          onCopy={() => void copy(prompt)}
          prose
          testId="agent-prompt"
        />
        <p className="text-xs text-muted-foreground">
          {t("workflows.agent.watch")}
        </p>
      </Step>
    </div>
  );
}

function Snippet({
  label,
  shown,
  onCopy,
  prose = false,
  testId,
}: {
  label: string;
  shown: string;
  onCopy: () => void;
  prose?: boolean;
  testId?: string;
}) {
  const { t } = useTranslation();
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium">{label}</p>
      <div className="rounded-[4px] border bg-muted/40">
        <pre
          className={cn(
            "max-h-52 overflow-auto whitespace-pre-wrap break-words px-3 py-2 text-xs",
            prose ? "font-sans leading-relaxed" : "font-mono",
          )}
          data-testid={testId}
        >
          {shown}
        </pre>
        <div className="flex justify-end border-t p-1">
          <Button
            size="sm"
            variant="ghost"
            className="h-7"
            onClick={onCopy}
            aria-label={t("connect.mcp.copy", { label })}
          >
            <Copy className="mr-1.5 size-3.5" aria-hidden />
            {t("workflows.agent.copy")}
          </Button>
        </div>
      </div>
    </div>
  );
}
