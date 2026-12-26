"use client";

import Link from "next/link";
import {
  ArrowUpRight,
  Ban,
  Code2,
  ExternalLink,
  GitBranch,
  Package,
  Pencil,
  TerminalSquare,
} from "lucide-react";
import {
  Alert,
  AlertDescription,
  Button,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  ToneBadge,
} from "@workspace/ui/components";
import {
  PanelCard,
  microLabelClass,
  panelHeadingClass,
} from "@/components/panel-card";
import { ColumnAccessChip } from "@/components/governance/column-access-chip";
import { useTranslation } from "@/hooks/use-translation";
import { editPath } from "@/lib/data-product-paths";
import { useNsPath } from "@/lib/ns-path";
import type {
  DataProductColumnDto,
  DataProductDto,
  DataProductInputPortDto,
  DataProductOutputPortDto,
} from "@workspace/api-client";
import {
  DataProductBadgePill,
  DataProductHealthPill,
  DataProductLifecycleBadge,
  OutputPortTypeBadge,
} from "./data-product-badges";
import { PortWorkflowNote } from "./workflow-port";
import { InheritedTag } from "./inherited-tag";
import {
  InputConsentBadge,
  inputKindKey,
  useConsentWhy,
} from "./input-consent";

function effectivePolicyForFloor(floor: string | null) {
  if (floor === "secret") return { action: "hide" as const };
  if (floor === "personal" || floor === "sensitive") {
    return { action: "mask" as const, mask: "redact" as const };
  }
  return { action: "clear" as const };
}

/**
 * Shown on `/assets/[id]` and `/query` Asset Tab when viewing a Data Product
 * Output Port's 1:1 backing Asset (`sourceType === "DATA_PRODUCT"`).
 */
export function OutputPortOverviewCard({
  product,
  port,
}: {
  product: DataProductDto;
  port: DataProductOutputPortDto;
}) {
  const { t } = useTranslation();
  const href = useNsPath();

  return (
    <PanelCard className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5">
          <p className={microLabelClass}>
            {t("dataProducts.portCard.parentLabel")}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={href(`/data-products/${product.id}`)}
              className="flex items-center gap-1.5 font-serif text-lg font-black uppercase tracking-[0.04em] underline-offset-4 hover:underline"
            >
              <Package className="size-4" aria-hidden />
              {product.name}
            </Link>
            <code className="rounded bg-muted px-2 py-0.5 font-mono text-xs">
              {port.sqlName}
            </code>
            <OutputPortTypeBadge
              portType={port.portType}
              byWorkflow={port.workflow !== null}
            />
            <DataProductBadgePill badge={product.badge} />
            <DataProductLifecycleBadge status={product.lifecycleStatus} />
            <DataProductHealthPill status={port.runtimeStatus} />
          </div>
          {(port.description || product.description) && (
            <p className="text-sm text-muted-foreground">
              {port.description || product.description}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href={href(`/data-products/${product.id}`)}>
              {t("dataProducts.portCard.openProduct")}
              <ArrowUpRight className="ml-1 size-3.5" aria-hidden />
            </Link>
          </Button>
          <Button size="sm" asChild>
            <Link
              href={href(
                `/query?sql=${encodeURIComponent(`SELECT * FROM ${port.sqlName} LIMIT 50`)}`,
              )}
            >
              <TerminalSquare className="mr-1.5 size-3.5" aria-hidden />
              {t("dataProducts.actions.queryInBrowser")}
            </Link>
          </Button>
        </div>
      </div>

      {port.unavailableWhy && (
        <Alert variant="destructive">
          <AlertDescription>{port.unavailableWhy}</AlertDescription>
        </Alert>
      )}

      <div className="grid grid-cols-2 gap-3 border-t border-border pt-3 text-xs sm:grid-cols-4">
        <div>
          <span className={microLabelClass}>
            {t("dataProducts.fields.owner")}
          </span>
          <p className="mt-0.5 font-medium">{product.owner.name}</p>
        </div>
        <div>
          <span className={microLabelClass}>
            {t("dataProducts.fields.owningGroup")}
          </span>
          <p className="mt-0.5 font-medium">{port.owningGroup?.name ?? "—"}</p>
        </div>
        <div>
          <span className={microLabelClass}>
            {t("dataProducts.fields.version")}
          </span>
          <p className="mt-0.5 font-mono">
            v{product.currentVersion} · rev {port.revision}
          </p>
        </div>
        <div>
          <span className={microLabelClass}>
            {t("dataProducts.fields.domains")}
          </span>
          <p className="mt-0.5">
            {product.domains.map((d) => d.term).join(", ")}
          </p>
        </div>
      </div>
    </PanelCard>
  );
}

export function OutputPortColumnsTable({
  columns,
}: {
  columns: DataProductColumnDto[];
}) {
  const { t } = useTranslation();
  const href = useNsPath();

  return (
    <div className="overflow-x-auto rounded-[6px] border-2 border-border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("dataProducts.columns.name")}</TableHead>
            <TableHead>{t("dataProducts.columns.type")}</TableHead>
            <TableHead>{t("dataProducts.columns.upstream")}</TableHead>
            <TableHead>{t("dataProducts.columns.strictFloor")}</TableHead>
            <TableHead>{t("dataProducts.columns.effectiveMask")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {columns.map((col) => (
            <TableRow key={col.name}>
              <TableCell className="font-mono text-xs font-semibold">
                {col.name}
              </TableCell>
              <TableCell className="font-mono text-xs text-muted-foreground">
                {col.type || "—"}
              </TableCell>
              <TableCell className="text-xs">
                {col.upstreams.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1">
                    {col.upstreams.slice(0, 3).map((u) => (
                      <Link
                        key={`${u.assetId}.${u.column}`}
                        href={href(`/assets/${u.assetId}?tab=governance`)}
                        className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] hover:underline"
                      >
                        {u.table}.{u.column}
                      </Link>
                    ))}
                    {col.transform && (
                      <ToneBadge tone="neutral">{col.transform}</ToneBadge>
                    )}
                  </div>
                ) : (
                  <span className="text-muted-foreground">
                    {col.traced
                      ? col.transform || "CONSTANT"
                      : "Untraced (fail-closed)"}
                  </span>
                )}
              </TableCell>
              <TableCell>
                {col.floor ? (
                  <InheritedTag
                    floor={col.floor}
                    from={col.from}
                    traced={col.traced}
                  />
                ) : (
                  <span className="text-xs text-muted-foreground">—</span>
                )}
              </TableCell>
              <TableCell>
                {(() => {
                  const policy = effectivePolicyForFloor(col.floor);
                  return (
                    <ColumnAccessChip
                      action={policy.action}
                      mask={"mask" in policy ? policy.mask : null}
                      fromClassification={Boolean(col.floor)}
                    />
                  );
                })()}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

const LINEAGE_TONE = {
  column: "done",
  table: "progress",
  none: "idle",
} as const;

/**
 * Where an external port's table comes from: the table, how it is built, and
 * what the lineage graph knows about its origin.
 */
function ExternalProvenance({
  external,
  byWorkflow,
}: {
  external: NonNullable<DataProductOutputPortDto["external"]>;
  /** The workflow is named above it: nothing else to say how it is built. */
  byWorkflow: boolean;
}) {
  const { t } = useTranslation();
  const href = useNsPath();
  return (
    <div
      className="grid gap-3 rounded-[4px] border-2 border-border p-3 text-xs sm:grid-cols-2"
      data-testid="dp-external-provenance"
    >
      <div className="space-y-1">
        <span className={microLabelClass}>
          {t("dataProducts.external.table")}
        </span>
        <p>
          <Link
            href={href(`/assets/${external.targetAssetId}`)}
            className="font-mono font-semibold hover:underline"
          >
            {external.targetTable ?? t("dataProducts.external.gone")}
          </Link>
        </p>
        <p className="flex flex-wrap items-center gap-1.5">
          <ToneBadge tone={LINEAGE_TONE[external.lineageCoverage]}>
            <GitBranch className="mr-1 inline size-3" aria-hidden />
            {t(`dataProducts.external.lineage.${external.lineageCoverage}`)}
          </ToneBadge>
        </p>
        {external.builtFrom.length > 0 && (
          <p className="text-muted-foreground">
            {t("dataProducts.external.builtFromLabel")}{" "}
            {external.builtFrom.map((u, index) => (
              <span key={u.assetId}>
                {index > 0 && ", "}
                <Link
                  href={href(`/assets/${u.assetId}`)}
                  className="font-mono hover:underline"
                >
                  {u.name}
                </Link>
              </span>
            ))}
          </p>
        )}
      </div>
      {!byWorkflow && (
        <div className="space-y-1">
          <span className={microLabelClass}>
            {t("dataProducts.external.howBuiltLabel")}
          </span>
          {external.transformationUrl ? (
            <p>
              <a
                href={external.transformationUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center gap-1 break-all hover:underline"
                data-testid="dp-external-link"
              >
                <ExternalLink className="size-3 shrink-0" aria-hidden />
                {external.transformationUrl}
              </a>
            </p>
          ) : (
            <p className="text-muted-foreground">
              {t("dataProducts.external.noLink")}
            </p>
          )}
          {external.linkedAsset && (
            <p>
              <Link
                href={href(`/assets/${external.linkedAsset.assetId}`)}
                className="font-mono hover:underline"
              >
                {external.linkedAsset.name}
              </Link>
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function OutputPortDefinitionCard({
  product,
  port,
}: {
  product: DataProductDto;
  port: DataProductOutputPortDto;
}) {
  const { t } = useTranslation();
  const href = useNsPath();
  const sql = port.sqlDefinition ?? port.draft?.sql;

  return (
    <div className="space-y-4">
      <PanelCard className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Code2 className="size-4" aria-hidden />
            <h3 className="font-serif text-base font-black uppercase tracking-[0.06em]">
              {t("dataProducts.definition.title")}
            </h3>
            <OutputPortTypeBadge
              portType={port.portType}
              byWorkflow={port.workflow !== null}
            />
          </div>
          <div className="flex items-center gap-2">
            {product.canEdit && (
              <Button size="sm" variant="outline" asChild>
                <Link href={href(editPath(product, port))}>
                  <Pencil className="mr-1.5 size-3.5" aria-hidden />
                  {t("dataProducts.builder.open")}
                </Link>
              </Button>
            )}
            {port.isPublished && (
              <Button size="sm" asChild>
                <Link
                  href={href(
                    `/query?sql=${encodeURIComponent(`SELECT * FROM ${port.sqlName} LIMIT 50`)}`,
                  )}
                >
                  <TerminalSquare className="mr-1.5 size-3.5" aria-hidden />
                  {t("dataProducts.actions.queryInBrowser")}
                </Link>
              </Button>
            )}
          </div>
        </div>
        {port.workflow && <PortWorkflowNote workflow={port.workflow} />}
        {port.external && (
          <ExternalProvenance
            external={port.external}
            byWorkflow={port.workflow !== null}
          />
        )}
        {!sql && port.workflow ? null : sql ? (
          <pre className="overflow-x-auto rounded-[6px] border-2 border-border bg-muted/40 p-3 font-mono text-xs leading-relaxed">
            {sql}
          </pre>
        ) : (
          <p className="rounded-[6px] border border-dashed border-border py-6 text-center text-sm text-muted-foreground">
            {t("dataProducts.definition.noSql")}
          </p>
        )}
      </PanelCard>

      {port.isPublished && (
        <PanelCard className="space-y-3">
          <div>
            <p className={microLabelClass}>
              {t("dataProducts.columns.kicker")}
            </p>
            <h3 className="mt-1 font-serif text-base font-black uppercase tracking-[0.06em]">
              {t("dataProducts.columns.title")} ({port.columns.length})
            </h3>
          </div>
          <OutputPortColumnsTable columns={port.columns} />
        </PanelCard>
      )}
    </div>
  );
}

export function OutputPortInputsCard({
  inputs,
}: {
  inputs: DataProductInputPortDto[];
}) {
  const { t } = useTranslation();

  return (
    <PanelCard className="space-y-3">
      <div>
        <h3 className={panelHeadingClass}>
          {t("dataProducts.inputs.title")} ({inputRows(inputs).length})
        </h3>
        <p className="text-xs text-muted-foreground">
          {t("dataProducts.inputs.description")}
        </p>
      </div>

      <OutputPortInputsList inputs={inputs} />
    </PanelCard>
  );
}

/** One table a product reads, with every port that reads it. */
function inputRows(inputs: readonly DataProductInputPortDto[]) {
  const rows = new Map<
    string,
    { input: DataProductInputPortDto; ports: string[] }
  >();
  for (const input of inputs) {
    const row = rows.get(input.assetId);
    if (!row) {
      rows.set(input.assetId, {
        input,
        ports: input.outputPortName ? [input.outputPortName] : [],
      });
      continue;
    }
    // One blocked use is what people need to see.
    if (input.blocked && !row.input.blocked) row.input = input;
    if (input.outputPortName && !row.ports.includes(input.outputPortName)) {
      row.ports.push(input.outputPortName);
    }
  }
  return [...rows.values()];
}

/** The tables a port reads, whether it may, and why. */
export function OutputPortInputsList({
  inputs,
}: {
  inputs: DataProductInputPortDto[];
}) {
  const { t } = useTranslation();
  const href = useNsPath();
  const why = useConsentWhy();
  const rows = inputRows(inputs);

  if (rows.length === 0) {
    return (
      <p className="text-xs text-muted-foreground">
        {t("dataProducts.inputs.empty")}
      </p>
    );
  }
  const withPorts = rows.some((row) => row.ports.length > 0);
  return (
    <Table className="text-xs" data-testid="dp-inputs">
      <TableHeader>
        <TableRow>
          <TableHead>{t("dataProducts.inputs.table")}</TableHead>
          <TableHead>{t("dataProducts.inputs.kind")}</TableHead>
          {withPorts && (
            <TableHead>{t("dataProducts.inputs.readBy")}</TableHead>
          )}
          <TableHead>{t("dataProducts.inputs.approval")}</TableHead>
          <TableHead>{t("dataProducts.inputs.why")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(({ input, ports }) => (
          <TableRow
            key={input.assetId}
            data-testid={`dp-input-${input.sqlName}`}
          >
            <TableCell className="min-w-48 whitespace-normal">
              <Link
                href={href(`/assets/${input.assetId}?tab=governance`)}
                className="break-all font-mono font-semibold underline-offset-4 hover:underline"
              >
                {input.sqlName}
              </Link>
            </TableCell>
            <TableCell className="text-muted-foreground">
              {t(inputKindKey(input.inputKind))}
            </TableCell>
            {withPorts && (
              <TableCell className="whitespace-normal font-mono">
                {ports.join(", ")}
              </TableCell>
            )}
            <TableCell>
              <div className="flex flex-wrap items-center gap-1.5">
                <InputConsentBadge consent={input.consent} />
                {input.blocked && (
                  <ToneBadge tone="error">
                    <Ban className="mr-1 inline h-3 w-3" aria-hidden />
                    {t("dataProducts.health.blocked")}
                  </ToneBadge>
                )}
                {input.groupCanQuery === false &&
                  input.consent.status === "not_required" && (
                    <ToneBadge tone="error">
                      {t("dataProducts.inputs.accessLost")}
                    </ToneBadge>
                  )}
              </div>
            </TableCell>
            <TableCell className="min-w-56 whitespace-normal text-muted-foreground">
              {why(input.consent)}
              {input.blocked && input.blockedReason && (
                <span className="block text-destructive">
                  {input.blockedReason}
                </span>
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
