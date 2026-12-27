"use client";

import Link from "next/link";
import { Bot, Boxes, Database, Loader2 } from "lucide-react";
import { useTranslation } from "@/hooks/use-translation";
import { formatRelative } from "@/lib/date";
import { useNsPath } from "@/lib/ns-path";
import { useDataProductConsumers } from "@/lib/data-products";

/**
 * Who would notice a breaking change, a deprecation or a retirement: the
 * products built on this one, the SQL connections that read it, and MCP
 * readers of the last 30 days. Only those who manage the product see it.
 */
export function ConsumersPanel({
  productId,
  enabled = true,
  compact = false,
}: {
  productId: string;
  enabled?: boolean;
  /** In a dialog: a short summary instead of the full lists. */
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const href = useNsPath();
  const { data, loading } = useDataProductConsumers(productId, enabled);

  if (!enabled) return null;
  if (loading && !data) {
    return (
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Loader2 className="size-3 animate-spin" aria-hidden />
        {t("dataProducts.consumers.loading")}
      </p>
    );
  }
  if (!data) return null;

  const nobody =
    !data.reads &&
    !data.downstream.length &&
    !data.connections.length &&
    !data.agents.length;
  if (nobody) {
    return (
      <p
        className="rounded-[4px] border border-border p-2.5 text-xs text-muted-foreground"
        data-testid="dp-consumers"
        data-empty="true"
      >
        {t("dataProducts.consumers.nobody", { days: data.days })}
      </p>
    );
  }

  const heading = (Icon: typeof Boxes, text: string) => (
    <p className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wide text-muted-foreground">
      <Icon className="size-3" aria-hidden />
      {text}
    </p>
  );

  if (compact) {
    return (
      <div
        className="space-y-1 rounded-[4px] border border-[var(--cb-amber)]/50 bg-[var(--cb-amber)]/10 p-2.5 text-xs"
        data-testid="dp-consumers"
      >
        <p className="font-semibold">{t("dataProducts.consumers.title")}</p>
        <p>
          {t("dataProducts.consumers.summary", {
            products: data.downstream.length,
            connections: data.connections.length,
            agents: data.agents.length,
            reads: data.reads,
            days: data.days,
          })}
        </p>
        {data.downstream.length > 0 && (
          <p className="text-muted-foreground">
            {data.downstream.map((d) => d.name).join(", ")}
          </p>
        )}
      </div>
    );
  }

  return (
    <div
      className="space-y-3 rounded-[4px] border-2 border-border p-3 text-sm"
      data-testid="dp-consumers"
    >
      <div>
        <p className="font-semibold">{t("dataProducts.consumers.title")}</p>
        <p className="text-xs text-muted-foreground">
          {t("dataProducts.consumers.subtitle", {
            reads: data.reads,
            days: data.days,
          })}
        </p>
      </div>
      {data.downstream.length > 0 && (
        <div className="space-y-1">
          {heading(Boxes, t("dataProducts.consumers.downstream"))}
          <ul className="space-y-0.5">
            {data.downstream.map((d) => (
              <li key={d.id} className="text-xs">
                <Link
                  href={href(`/data-products/${d.id}`)}
                  className="font-medium underline-offset-4 hover:underline"
                >
                  {d.name}
                </Link>{" "}
                <span className="text-muted-foreground">
                  {t("dataProducts.consumers.downstreamLine", {
                    owner: d.owner.name,
                    ports: d.reads.join(", "),
                  })}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {data.connections.length > 0 && (
        <div className="space-y-1">
          {heading(Database, t("dataProducts.consumers.connections"))}
          <ul className="space-y-0.5">
            {data.connections.map((c) => (
              <li key={c.id} className="text-xs">
                <span className="font-medium">{c.name}</span>{" "}
                <span className="text-muted-foreground">
                  {t("dataProducts.consumers.connectionLine", {
                    person: c.person.name,
                    queries: c.queries,
                    when: c.lastUsedAt
                      ? formatRelative(c.lastUsedAt)
                      : t("dataProducts.consumers.never"),
                  })}
                  {c.scoped && ` · ${t("dataProducts.consumers.scoped")}`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {data.agents.length > 0 && (
        <div className="space-y-1">
          {heading(Bot, t("dataProducts.consumers.agents"))}
          <ul className="space-y-0.5">
            {data.agents.map((a) => (
              <li key={a.actor.ref} className="text-xs">
                <span className="font-medium">{a.actor.name}</span>{" "}
                <span className="text-muted-foreground">
                  {t("dataProducts.consumers.agentLine", {
                    reads: a.reads,
                    when: formatRelative(a.lastReadAt),
                  })}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
