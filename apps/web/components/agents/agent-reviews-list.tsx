"use client";

import * as React from "react";
import Link from "next/link";
import { api, type AgentReviewItemDto } from "@workspace/api-client";
import { Badge, Button } from "@workspace/ui/components";
import { ArrowRight, Check, X } from "lucide-react";
import { toast } from "sonner";
import { useTranslation } from "@/hooks/use-translation";
import { useNsPath } from "@/lib/ns-path";
import { formatRelative } from "@/lib/date";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";

export function useOpenAgentReviews() {
  const [items, setItems] = React.useState<AgentReviewItemDto[]>([]);
  const [loaded, setLoaded] = React.useState(false);

  const reload = React.useCallback(async () => {
    try {
      const res = await api.agents.agentsControllerListReviews({
        status: "OPEN" as never,
      });
      setItems(res);
    } catch {
      setItems([]);
    } finally {
      setLoaded(true);
    }
  }, []);

  React.useEffect(() => {
    void reload();
  }, [reload]);

  return { items, loaded, reload };
}

export function AgentReviewsList({
  items,
  onSettled,
}: {
  items: AgentReviewItemDto[];
  onSettled: () => void;
}) {
  const { t } = useTranslation();
  const nsPath = useNsPath();
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const settle = async (id: string, action: "handle" | "dismiss") => {
    setBusyId(id);
    try {
      if (action === "handle") {
        await api.agents.agentsControllerHandleReview({ id });
      } else {
        await api.agents.agentsControllerDismissReview({ id });
      }
      onSettled();
    } catch (err) {
      toast.error(await extractApiErrorMessage(err, t("agents.actionFailed")));
    } finally {
      setBusyId(null);
    }
  };

  if (!items.length) return null;

  return (
    <ul className="divide-y divide-border/20" data-testid="agent-review-items">
      {items.map((item) => {
        const isBusy = busyId === item.id;
        return (
          <li key={item.id} className="space-y-2 py-3 first:pt-1">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium">{item.title}</span>
                  <Badge
                    variant={
                      item.urgency === "HIGH" ? "destructive" : "outline"
                    }
                    className="text-[10px]"
                  >
                    {item.urgency}
                  </Badge>
                  <span className="text-xs text-muted-foreground">
                    · {item.agentName} · {formatRelative(item.createdAt)}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">{item.summary}</p>
                {item.recommendation && (
                  <p className="text-xs text-foreground">
                    <span className="font-medium">
                      {t("agents.reviews.recommendation")}:{" "}
                    </span>
                    {item.recommendation}
                  </p>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {item.actionUrl && (
                  <Button variant="outline" size="sm" className="h-7 text-xs" asChild>
                    <Link href={nsPath(item.actionUrl)}>
                      {t("agents.reviews.open")}
                      <ArrowRight className="ml-1 h-3 w-3" />
                    </Link>
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  disabled={isBusy}
                  onClick={() => void settle(item.id, "handle")}
                >
                  <Check className="mr-1 h-3 w-3" />
                  {t("agents.reviews.markHandled")}
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  disabled={isBusy}
                  title={t("agents.reviews.dismiss")}
                  onClick={() => void settle(item.id, "dismiss")}
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
