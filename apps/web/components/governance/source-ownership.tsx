"use client";

import Link from "next/link";
import { api } from "@workspace/api-client";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components";
import { useTranslation } from "@/hooks/use-translation";
import { useCan } from "@/hooks/use-me";
import { useNsPath } from "@/lib/ns-path";
import type { SourceGovernanceDto } from "@/lib/governance";
import { AuditEventTable } from "@/components/audit-history";
import { OwnershipCard } from "./ownership-card";
import { AccessCard } from "./access-card";
import { ConsumingDataProductsCard } from "@/components/data-products/consuming-data-products-card";
import { AccessRequestsCard } from "./access-requests-card";
import { GovernanceAgentsCard } from "@/components/agents/governance-agents-card";

/**
 * A source's Governance tab (GOV §5.7): flat KPI cards with integrated
 * coverage progress, flattened Ownership, side-by-side SQL connections (left)
 * and Access requests (right), dataset uses, and inline Activity at the bottom.
 */
export function SourceGovernanceView({
  sourceId,
  governance,
  onChange,
}: {
  sourceId: string;
  governance: SourceGovernanceDto;
  onChange: (next: SourceGovernanceDto) => void;
}) {
  const { t } = useTranslation();
  const nsPath = useNsPath();
  const canViewActivity = useCan("activity.view");
  const { assets, owned, active, checked, failing } = governance.coverage;
  const ungoverned = Math.max(0, assets - owned);
  const list = (filter?: string) =>
    nsPath(
      `/assets?tab=raw&source=${encodeURIComponent(sourceId)}${filter ? `&governance=${filter}` : ""}`,
    );
  const owner = governance.roles.find((role) => role.role === "OWNER");

  return (
    <div className="w-full space-y-6" data-testid="source-governance">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <CoverageTile
          label={t("governance.coverage.assets")}
          value={assets}
          href={list()}
        />
        <CoverageTile
          label={t("governance.totals.owned")}
          value={owned}
          of={assets}
          progress={{ value: owned, total: assets }}
          note={!owner ? t("governance.coverage.noSourceOwner") : undefined}
          href={list("governed")}
        />
        <CoverageTile
          label={t("governance.totals.active")}
          value={active}
          of={assets}
          progress={{ value: active, total: assets }}
          href={list("active")}
        />
        <CoverageTile
          label={t("governance.totals.ungoverned")}
          value={ungoverned}
          of={assets}
          progress={{ value: ungoverned, total: assets }}
          href={list("ungoverned")}
        />
        <CoverageTile
          label={t("governance.coverage.failing")}
          value={failing}
          of={checked}
          progress={{
            value: checked,
            total: assets,
            label: t("governance.coverage.withChecks"),
          }}
          emphasizeError={failing > 0}
          href={list("failing")}
        />
      </div>

      <OwnershipCard
        scope="source"
        roles={governance.roles}
        canGovern={governance.canAssignRoles}
        onAssign={async (role, principalRef) =>
          onChange(
            await api.governance.governanceControllerAssignSourceRole({
              id: sourceId,
              assignGovernanceRoleDto: { role, principalRef },
            }),
          )
        }
        onRemove={async (roleId) =>
          onChange(
            await api.governance.governanceControllerRemoveSourceRole({
              id: sourceId,
              roleId,
            }),
          )
        }
      />

      {governance.canGovern && (
        <div
          className="grid items-start gap-4 lg:grid-cols-2"
          data-testid="source-governance-access-grid"
        >
          <AccessCard
            target={{
              type: "source",
              id: sourceId,
              name: t("sqlConnections.thisSource"),
            }}
          />
          <AccessRequestsCard
            filter={{ scopeType: "source", scopeId: sourceId }}
          />
        </div>
      )}

      {governance.canGovern && (
        <ConsumingDataProductsCard scopeType="source" scopeId={sourceId} />
      )}

      <GovernanceAgentsCard sourceId={sourceId} />

      {canViewActivity && (
        <Card data-testid="source-governance-activity">
          <CardHeader className="pb-3">
            <CardTitle>{t("governance.activity.title")}</CardTitle>
            <CardDescription>
              {t("governance.activity.description.source")}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <AuditEventTable filter={{ resource: `source:${sourceId}` }} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}

/** One flat KPI card matching the app's border-2 Card language, with optional inline coverage bar. */
function CoverageTile({
  label,
  value,
  of,
  progress,
  note,
  emphasizeError = false,
  href,
}: {
  label: string;
  value: number;
  of?: number;
  progress?: { value: number; total: number; label?: string };
  note?: string;
  emphasizeError?: boolean;
  href: string;
}) {
  const percent =
    progress && progress.total > 0
      ? Math.round((progress.value / progress.total) * 100)
      : 0;
  return (
    <Link
      href={href}
      className="flex flex-col justify-between gap-2.5 rounded-[6px] border-2 border-border bg-card p-4 transition-colors hover:border-foreground/40"
    >
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
            {label}
          </span>
          {progress && (
            <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
              {percent}%
            </span>
          )}
        </div>
        <div
          className={`text-3xl font-black leading-none tabular-nums ${
            emphasizeError ? "text-destructive" : "text-foreground"
          }`}
          style={{ fontFamily: "var(--font-hero)" }}
        >
          {value.toLocaleString()}
          {of !== undefined && (
            <span className="text-sm font-normal text-muted-foreground">
              {" "}
              / {of.toLocaleString()}
            </span>
          )}
        </div>
      </div>

      {(progress || note) && (
        <div className="space-y-1.5">
          {progress && (
            <>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full bg-foreground/80 transition-all"
                  style={{ width: `${percent}%` }}
                />
              </div>
              {progress.label && (
                <p className="text-[11px] text-muted-foreground">
                  {progress.label}: {progress.value.toLocaleString()} /{" "}
                  {progress.total.toLocaleString()}
                </p>
              )}
            </>
          )}
          {note && (
            <p className="line-clamp-2 text-[11px] leading-snug text-muted-foreground">
              {note}
            </p>
          )}
        </div>
      )}
    </Link>
  );
}
