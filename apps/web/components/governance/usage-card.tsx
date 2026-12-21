"use client";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Spinner,
} from "@workspace/ui/components";
import { useTranslation } from "@/hooks/use-translation";
import { ActorChip } from "@/components/actor-chip";
import { asAuditChannel } from "@/lib/audit-channel";
import type { AssetUsageDto } from "@/lib/governance";
import { DayBars } from "./day-bars";

/**
 * Who uses a table (GOV §5.3): reads and exports per day over the last
 * days, the people who read it most, and the export formats. From the audit
 * trail's per-table events, so only reads that went through Classifyre.
 */
export function UsageCard({
  usage,
  loading,
}: {
  usage: AssetUsageDto | null;
  loading: boolean;
}) {
  const { t } = useTranslation();
  if (loading && !usage) {
    return (
      <Card>
        <CardContent className="flex justify-center py-6">
          <Spinner />
        </CardContent>
      </Card>
    );
  }
  if (!usage) return null;
  return (
    <Card data-testid="usage-card">
      <CardHeader>
        <CardTitle>{t("governance.usage.title")}</CardTitle>
        <CardDescription>
          {t("governance.usage.description", { days: usage.days })}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-3 gap-2 text-center">
          {(
            [
              ["reads", usage.reads],
              ["exports", usage.exports],
              ["readers", usage.readers],
            ] as const
          ).map(([key, value]) => (
            <div key={key} className="rounded-md border border-border/60 p-2">
              <div className="text-xl font-black">{value}</div>
              <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
                {t(`governance.usage.${key}`)}
              </div>
            </div>
          ))}
        </div>
        {usage.reads + usage.exports > 0 ? (
          <>
            <DayBars
              className="h-12"
              label={t("governance.usage.chart", { days: usage.days })}
              days={usage.perDay.map((day) => ({
                value: day.reads + day.exports,
                title: `${day.day}: ${day.reads} / ${day.exports}`,
              }))}
            />
            {usage.topReaders.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-semibold">
                  {t("governance.usage.topReaders")}
                </div>
                <ul className="space-y-1">
                  {usage.topReaders.map((reader) => (
                    <li
                      key={reader.actorRef}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <ActorChip actorRef={reader.actorRef} />
                      <span className="text-muted-foreground">
                        {t("governance.usage.readerCounts", {
                          reads: reader.reads,
                          exports: reader.exports,
                        })}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {usage.byChannel.length > 0 && (
              <p className="text-xs text-muted-foreground" data-testid="usage-channels">
                {t("governance.usage.channels", {
                  list: usage.byChannel
                    .map(
                      (item) =>
                        `${t(item.channel === "data_product" ? "governance.usage.channel.data_product" : `governance.usage.channel.${asAuditChannel(item.channel)}`)} ${item.reads + item.exports}`,
                    )
                    .join(" · "),
                })}
              </p>
            )}
            {usage.exportsByFormat.length > 0 && (
              <p className="text-xs text-muted-foreground">
                {t("governance.usage.formats", {
                  list: usage.exportsByFormat
                    .map((item) => `${item.format} × ${item.count}`)
                    .join(", "),
                })}
              </p>
            )}
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            {t("governance.usage.none")}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
