"use client";

import Link from "next/link";
import { Archive, CircleCheck, Link2, PencilRuler } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  ToneBadge,
} from "@workspace/ui/components";
import type { StatusTone } from "@workspace/ui/lib/status-tone";
import { ChoiceTiles } from "@/components/choice-tiles";
import { useTranslation } from "@/hooks/use-translation";
import { formatRelative } from "@/lib/date";
import type {
  DataProductVersionDto,
  DataProductVersionPortDto,
} from "@/lib/data-products";
import { useNsPath } from "@/lib/ns-path";
import type { PortChange } from "@/lib/product-versions";

export type VersionStateKey = "draft" | "main" | "available" | "retired";

const STATE: Record<
  VersionStateKey,
  { tone: StatusTone; icon: typeof Archive }
> = {
  draft: { tone: "changed", icon: PencilRuler },
  main: { tone: "done", icon: CircleCheck },
  available: { tone: "fresh", icon: Link2 },
  retired: { tone: "archived", icon: Archive },
};

export function VersionStateBadge({ state }: { state: string }) {
  const { t } = useTranslation();
  const key = (state in STATE ? state : "retired") as VersionStateKey;
  const Icon = STATE[key].icon;
  return (
    <ToneBadge tone={STATE[key].tone} data-testid={`dp-version-state-${key}`}>
      <Icon className="mr-1 inline h-3 w-3" aria-hidden />
      {t(`dataProducts.versions.state.${key}`)}
    </ToneBadge>
  );
}

/** How much a version is read: what decides whether it can be retired. */
export function useVersionReads(): (version: DataProductVersionDto) => string {
  const { t } = useTranslation();
  return ({ version, usage, lastReadAt }) => {
    if (!lastReadAt) {
      return t("dataProducts.versions.neverRead", { version });
    }
    return t("dataProducts.versions.readsNote", {
      version,
      days: usage.days,
      reads: usage.reads,
      readers: usage.readers,
      when: formatRelative(lastReadAt),
    });
  };
}

export type PreviousChoice = "retire" | "keep";

/** What happens to the version that is replaced. Retiring is the default. */
export function PreviousVersionChoice<T extends PreviousChoice | "beside">({
  value,
  onChange,
  current,
  next,
  withBeside = false,
}: {
  value: T;
  onChange: (value: T) => void;
  current: string;
  next: string;
  /** Offer to leave the main version alone. */
  withBeside?: boolean;
}) {
  const { t } = useTranslation();
  const at = (version: string) => `_v${version.replaceAll(".", "_")}`;
  return (
    <ChoiceTiles<string>
      layout="rows"
      label={t("dataProducts.versions.choice.label")}
      testId="dp-previous"
      value={value}
      onChange={(choice) => onChange(choice as T)}
      options={[
        {
          value: "retire",
          label: t("dataProducts.versions.choice.retire", { current }),
          hint: t("dataProducts.versions.choice.retireHint", { next, current }),
          icon: Archive,
        },
        {
          value: "keep",
          label: t("dataProducts.versions.choice.keep", { current }),
          hint: t("dataProducts.versions.choice.keepHint", {
            next,
            current,
            address: at(current),
          }),
          icon: Link2,
        },
        ...(withBeside
          ? [
              {
                value: "beside",
                label: t("dataProducts.versions.choice.beside", { current }),
                hint: t("dataProducts.versions.choice.besideHint", {
                  next,
                  address: at(next),
                }),
                icon: CircleCheck,
              },
            ]
          : []),
      ]}
    />
  );
}

/** One port as a version had it: its tables, columns and SQL. */
export function VersionPortContents({
  port,
  change,
}: {
  port: DataProductVersionPortDto;
  change?: PortChange;
}) {
  const { t } = useTranslation();
  const href = useNsPath();
  return (
    <section
      className="space-y-3 border-t border-border pt-4 first:border-t-0 first:pt-0"
      data-testid={`dp-version-port-${port.portName}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="font-mono text-sm font-semibold">{port.portName}</h4>
        {change && change.kind !== "same" && (
          <ToneBadge tone="changed">
            {t(`dataProducts.versions.change.${change.kind}`)}
          </ToneBadge>
        )}
        {port.sqlName && (
          <code className="break-all text-xs text-muted-foreground">
            {port.sqlName}
          </code>
        )}
      </div>
      {port.inputs.length > 0 && (
        <p className="text-xs text-muted-foreground">
          {t("dataProducts.versions.reads")}{" "}
          {port.inputs.map((input, index) => (
            <span key={input.assetId}>
              {index > 0 && ", "}
              <Link
                href={href(`/assets/${input.assetId}`)}
                className="font-mono text-foreground underline-offset-4 hover:underline"
              >
                {input.sqlName}
              </Link>
            </span>
          ))}
        </p>
      )}
      {port.columns.length > 0 && (
        <Table className="text-xs">
          <TableHeader>
            <TableRow>
              <TableHead>{t("dataProducts.columns.name")}</TableHead>
              <TableHead>{t("dataProducts.columns.type")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {port.columns.map((column) => (
              <TableRow key={column.name}>
                <TableCell className="font-mono font-medium">
                  {column.name}
                  {change?.addedColumns.includes(column.name) && (
                    <ToneBadge tone="changed" className="ml-2">
                      {t("dataProducts.versions.change.added")}
                    </ToneBadge>
                  )}
                </TableCell>
                <TableCell className="font-mono text-muted-foreground">
                  {column.type}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {(change?.removedColumns.length ?? 0) > 0 && (
        <p className="text-xs text-destructive">
          {t("dataProducts.versions.removedColumns", {
            columns: change!.removedColumns.join(", "),
          })}
        </p>
      )}
      {port.sql ? (
        <pre className="overflow-x-auto whitespace-pre-wrap rounded-[4px] bg-muted/60 p-3 font-mono text-xs leading-relaxed">
          {port.sql}
        </pre>
      ) : (
        <p className="text-xs text-muted-foreground">
          {t("dataProducts.versions.sqlNotKept")}
        </p>
      )}
    </section>
  );
}
