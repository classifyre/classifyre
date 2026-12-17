"use client";

import * as React from "react";
import {
  api,
  type AgentDto,
  type TestAgentResultDto,
} from "@workspace/api-client";
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from "@workspace/ui/components";
import { CheckCircle2, Loader2, Play, XCircle } from "lucide-react";
import { useTranslation } from "@/hooks/use-translation";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import { formatCostUsd, formatTokens, plainEventLabel } from "./agent-helpers";

export function AgentTestDialog({
  agent,
  open,
  onOpenChange,
}: {
  agent: AgentDto | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const [eventType, setEventType] = React.useState("");
  const [dryRun, setDryRun] = React.useState(true);
  const [running, setRunning] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<TestAgentResultDto | null>(null);

  React.useEffect(() => {
    if (open && agent) {
      setEventType(agent.eventTypes[0] ?? "access_request.created");
      setDryRun(true);
      setError(null);
      setResult(null);
    }
  }, [open, agent]);

  const handleRun = async () => {
    if (!agent) return;
    setRunning(true);
    setError(null);
    setResult(null);
    try {
      const res = await api.agents.agentsControllerTest({
        id: agent.id,
        testAgentDto: { eventType, dryRun },
      });
      setResult(res);
    } catch (err) {
      setError(await extractApiErrorMessage(err, t("agents.test.failed")));
    } finally {
      setRunning(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl rounded-[6px] border-2">
        <DialogHeader>
          <DialogTitle>
            {t("agents.test.title", { name: agent?.name ?? "" })}
          </DialogTitle>
          <DialogDescription>{t("agents.test.desc")}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-2">
            <Label>{t("agents.test.eventLabel")}</Label>
            <Select value={eventType} onValueChange={setEventType}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(agent?.eventTypes ?? []).map((ev) => (
                  <SelectItem key={ev} value={ev}>
                    {plainEventLabel(ev)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center justify-between rounded-[4px] border bg-muted/20 p-3">
            <div className="space-y-0.5 pr-4">
              <Label htmlFor="agent-test-dry-run">
                {t("agents.test.dryRunLabel")}
              </Label>
              <p className="text-xs text-muted-foreground">
                {t("agents.test.dryRunHint")}
              </p>
            </div>
            <Switch
              id="agent-test-dry-run"
              checked={dryRun}
              onCheckedChange={setDryRun}
            />
          </div>

          {error && (
            <div className="rounded-[4px] border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
              {error}
            </div>
          )}

          {result && (
            <div className="space-y-3 rounded-[4px] border bg-muted/20 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {result.status === "COMPLETED" ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <XCircle className="h-4 w-4 text-destructive" />
                  )}
                  <Badge variant="outline">{result.status}</Badge>
                  {result.dryRun && (
                    <Badge variant="secondary">{t("agents.test.dryRunBadge")}</Badge>
                  )}
                </div>
                <span className="font-mono text-xs text-muted-foreground">
                  {result.durationMs}ms ·{" "}
                  {formatTokens(result.inputTokens + result.outputTokens)} tokens ·{" "}
                  {formatCostUsd(result.costUsd)}
                </span>
              </div>

              {result.summary && (
                <p className="whitespace-pre-wrap text-sm">{result.summary}</p>
              )}
              {result.error && (
                <p className="text-sm text-destructive">{result.error}</p>
              )}

              {result.toolCalls.length > 0 && (
                <div className="space-y-1.5 border-t pt-3">
                  <p className="text-xs font-medium text-muted-foreground">
                    {t("agents.test.stepsLabel", {
                      count: result.toolCalls.length,
                    })}
                  </p>
                  <ul className="max-h-48 space-y-1.5 overflow-y-auto">
                    {result.toolCalls.map((call, idx) => (
                      <li
                        key={`${call.tool}-${idx}`}
                        className="rounded-[4px] border bg-background p-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-medium">
                            {call.tool}
                          </span>
                          <Badge
                            variant={call.ok ? "outline" : "destructive"}
                            className="text-[10px]"
                          >
                            {call.ok ? "OK" : "Error"}
                          </Badge>
                        </div>
                        <p className="mt-1 line-clamp-2 font-mono text-[11px] text-muted-foreground">
                          {call.preview}
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t("common.close")}
          </Button>
          <Button onClick={() => void handleRun()} disabled={running || !agent}>
            {running ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Play className="mr-2 h-4 w-4" />
            )}
            {running ? t("agents.test.running") : t("agents.test.run")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
