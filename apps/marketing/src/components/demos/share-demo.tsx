import * as React from "react";
import { GitBranch, Lock, ShieldCheck } from "lucide-react";

import { cn } from "@workspace/ui/lib/utils";

import type { Locale } from "@site/src/lib/locale";
import {
  Caret,
  DemoFrame,
  step,
  typed,
  typedEnd,
  useTimeline,
} from "@site/src/components/demos/timeline";

/**
 * Interactive 2-mode Data Products builder demo:
 * - Mode A (`live-sql`): Visual canvas joining `crm.public.customers` and
 *   `lake.sales.orders` (columns only, `email` hashed, `national_id`
 *   hard-blocked Restricted), live query tape, 90d owner sign-off, and
 *   `Certified · v1.0.0` + `ODPS v1.1 · ODCS v3.2` stamp.
 * - Mode B (`external`): Bind an externally materialized Gold table
 *   (`dbt_gold.customer_orders`) with explicit column checkboxes (no SELECT *),
 *   5-hop column lineage back to `crm.public.customers`, inherited masks &
 *   disabled Restricted field, and publication into the exact same storefront.
 */

export type ShareDemoMode = "live-sql" | "external";

const SQL_LINES = [
  "SELECT c.email, c.region, o.order_total",
  "FROM crm.public.customers c",
  "INNER JOIN lake.sales.orders o",
  "  ON c.id = o.customer_id",
  "WHERE o.status = 'paid'",
] as const;

const LIVE_SQL_PORT = "products.customer_revenue.main";
const EXTERNAL_PORT = "products.customer_orders.main";
const CPS = 54;

const L = {
  en: {
    title: "Data Products · Live query & External Tables",
    tabs: {
      liveSql: "Live query · Visual Canvas",
      external: "Built Elsewhere · dbt / Databricks",
    },
    columnsOnly: "locked · columns only",
    joinBadge: "INNER",
    joinAria:
      "Inner join from crm.public.customers.id to lake.sales.orders.customer_id",
    maskedTag: "hashed",
    restrictedTag: "restricted · blocked",
    filterTag: "= 'paid'",
    sqlTape: "Live query · generated from canvas",
    routed: "Owner sign-off · 90d expiry",
    audience: "Audience · Regional sales",
    floor:
      "Strict floor: c.email hashed · national_id hard-blocked across SQL & lineage",
    delivered: "Certified · v1.0.0",
    standards: "ODPS v1.1 · ODCS v3.2",
    ext: {
      sourceLabel: "External Gold table · dbt / Databricks",
      sourceTable: "dbt_gold.customer_orders",
      repoPath: "models/marts/customer_orders.sql",
      lineageBadge: "5-hop Column lineage verified",
      lineageTrace: "Traced to crm.public.customers → inherits masks & blocks",
      explicitRule: "Explicit columns only (no SELECT *)",
      cols: [
        { name: "order_id", type: "bigint", checked: true },
        {
          name: "customer_email",
          type: "text",
          checked: true,
          badge: "hashed · inherited",
          kind: "masked" as const,
        },
        { name: "region", type: "text", checked: true },
        { name: "order_total_eur", type: "numeric", checked: true },
        {
          name: "national_id",
          type: "text",
          checked: false,
          badge: "restricted in crm.customers",
          kind: "restricted" as const,
        },
      ],
      consent: "Table owner approved · 180d expiry",
      drift: "Hourly schema drift check active",
      stamp: "Built elsewhere · v1.0.0",
    },
  },
  de: {
    title: "Data Products · Live-Abfragen & externe Tabellen",
    tabs: {
      liveSql: "Live-Abfrage · Visueller Canvas",
      external: "Built elsewhere · dbt / Databricks",
    },
    columnsOnly: "gesperrt · nur Spalten",
    joinBadge: "INNER",
    joinAria:
      "Inner Join von crm.public.customers.id auf lake.sales.orders.customer_id",
    maskedTag: "gehasht",
    restrictedTag: "restricted · gesperrt",
    filterTag: "= 'paid'",
    sqlTape: "Live-Abfrage · vom Canvas erzeugt",
    routed: "Owner-Freigabe · 90 Tage",
    audience: "Zielgruppe · Vertrieb Regionen",
    floor:
      "Strikte Untergrenze: c.email gehasht · national_id über SQL & Lineage gesperrt",
    delivered: "Certified · v1.0.0",
    standards: "ODPS v1.1 · ODCS v3.2",
    ext: {
      sourceLabel: "Externe Gold-Tabelle · dbt / Databricks",
      sourceTable: "dbt_gold.customer_orders",
      repoPath: "models/marts/customer_orders.sql",
      lineageBadge: "5-Hop Spalten-Lineage verifiziert",
      lineageTrace:
        "Rückverfolgt bis crm.public.customers → erbt Masken & Sperren",
      explicitRule: "Nur explizite Spalten (kein SELECT *)",
      cols: [
        { name: "order_id", type: "bigint", checked: true },
        {
          name: "customer_email",
          type: "text",
          checked: true,
          badge: "gehasht · vererbt",
          kind: "masked" as const,
        },
        { name: "region", type: "text", checked: true },
        { name: "order_total_eur", type: "numeric", checked: true },
        {
          name: "national_id",
          type: "text",
          checked: false,
          badge: "restricted in crm.customers",
          kind: "restricted" as const,
        },
      ],
      consent: "Tabellen-Owner freigegeben · 180 Tage",
      drift: "Stündliche Schema-Drift-Prüfung aktiv",
      stamp: "Built elsewhere · v1.0.0",
    },
  },
} as const;

interface ColumnSpec {
  name: string;
  key?: boolean;
  tickAt?: number;
  tag?: "masked" | "filter" | "restricted";
}

const LEFT_COLUMNS: readonly ColumnSpec[] = [
  { name: "id", key: true },
  { name: "email", tickAt: 980, tag: "masked" },
  { name: "region", tickAt: 1180 },
  { name: "national_id", tag: "restricted" },
];

const RIGHT_COLUMNS: readonly ColumnSpec[] = [
  { name: "customer_id", key: true },
  { name: "order_total", tickAt: 1380 },
  { name: "status", tickAt: 1520, tag: "filter" },
  { name: "internal_note" },
];

function DemoTableCard({
  sqlName,
  alias,
  columnsOnlyLabel,
  columns,
  side,
  t,
  opacity,
  joinActive,
  maskedTag,
  restrictedTag,
  filterTag,
}: {
  sqlName: string;
  alias: string;
  columnsOnlyLabel: string;
  columns: readonly ColumnSpec[];
  side: "left" | "right";
  t: number;
  opacity: number;
  joinActive: boolean;
  maskedTag: string;
  restrictedTag: string;
  filterTag: string;
}) {
  return (
    <div
      className="min-w-0 overflow-hidden rounded-md border border-[#0a0a0a]/25 bg-white shadow-xs"
      style={{ opacity }}
    >
      <div className="flex flex-wrap items-center justify-between gap-1 border-b-2 border-[#0a0a0a] bg-[#0a0a0a] px-2.5 py-1.5 text-white">
        <span className="truncate font-mono text-[11px] font-bold">
          {sqlName}
        </span>
        <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-accent">
          {alias}
        </span>
      </div>
      <div className="border-b border-[#0a0a0a]/15 bg-[#f6f6f6] px-2.5 py-1 font-mono text-[9.5px] uppercase tracking-[0.12em] text-[#0a0a0a]/60">
        {columnsOnlyLabel}
      </div>
      <ul className="divide-y divide-[#0a0a0a]/10">
        {columns.map((col) => {
          const ticked = col.tickAt !== undefined && t >= col.tickAt;
          const joined = Boolean(col.key) && joinActive;
          const isRestricted = col.tag === "restricted";
          const keyDot = (
            <span
              aria-hidden="true"
              className={cn(
                "size-2.5 shrink-0 rounded-full border-2 border-[#0a0a0a] transition-colors duration-200",
                joined ? "bg-accent" : "bg-white",
              )}
            />
          );
          const checkbox = isRestricted ? (
            <span
              aria-hidden="true"
              className="flex size-3.5 shrink-0 items-center justify-center border border-[#dc2626]/50 bg-[#fef2f2] text-[#dc2626]"
            >
              <Lock className="size-2.5" />
            </span>
          ) : (
            <span
              aria-hidden="true"
              className={cn(
                "flex size-3.5 shrink-0 items-center justify-center border text-[9px] font-bold transition-colors duration-200",
                col.tickAt === undefined
                  ? "border-[#0a0a0a]/20 bg-transparent text-transparent"
                  : ticked
                    ? "border-[#0a0a0a] bg-accent text-[#0a0a0a]"
                    : "border-[#0a0a0a]/40 bg-white text-transparent",
              )}
            >
              ✓
            </span>
          );
          return (
            <li
              key={col.name}
              className={cn(
                "flex items-center justify-between gap-2 px-2.5 py-1.5 font-mono text-[11px]",
                joined && "bg-accent/25",
                isRestricted && "bg-[#fef2f2]/70",
              )}
            >
              <span className="flex min-w-0 items-center gap-1.5">
                {side === "right" && col.key ? keyDot : checkbox}
                <span
                  className={cn(
                    "truncate",
                    isRestricted
                      ? "text-[#991b1b] line-through"
                      : col.tickAt === undefined && !col.key
                        ? "text-[#0a0a0a]/55 line-through"
                        : "font-medium text-[#0a0a0a]",
                  )}
                >
                  {col.name}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-1.5">
                {col.tag === "masked" ? (
                  <span className="border border-[#0a0a0a]/35 bg-[#f6f6f6] px-1 py-px font-mono text-[9px] uppercase tracking-[0.08em] text-[#0a0a0a]/75">
                    {maskedTag}
                  </span>
                ) : null}
                {isRestricted ? (
                  <span className="border border-[#dc2626]/40 bg-[#fee2e2] px-1 py-px font-mono text-[8.5px] font-bold uppercase tracking-[0.06em] text-[#991b1b]">
                    {restrictedTag}
                  </span>
                ) : null}
                {col.tag === "filter" ? (
                  <span
                    className="shrink-0 border border-[#0a0a0a] bg-accent/55 px-1 py-px font-mono text-[9px] font-semibold text-[#0a0a0a]"
                    style={{ opacity: ticked ? 1 : 0.25 }}
                  >
                    {filterTag}
                  </span>
                ) : null}
                {side === "left" && col.key ? keyDot : null}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function SqlLine({ text }: { text: string }) {
  const parts = text.split(/(\b(?:SELECT|FROM|INNER JOIN|ON|WHERE)\b)/);
  return (
    <>
      {parts.map((part, i) =>
        /^(SELECT|FROM|INNER JOIN|ON|WHERE)$/.test(part) ? (
          <span key={i} className="font-bold text-[#0a0a0a]">
            {part}
          </span>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}

export function ShareDemo({
  locale,
  caption,
  initialMode = "live-sql",
}: {
  locale: Locale;
  caption?: string;
  initialMode?: ShareDemoMode;
}) {
  const l = L[locale];
  const [mode, setMode] = React.useState<ShareDemoMode>(initialMode);

  const leftCardAt = 150;
  const rightCardAt = 320;
  const joinAt = 560;
  const sqlStart = 1660;

  let cursor = sqlStart;
  const sqlLines = SQL_LINES.map((line) => {
    const start = cursor;
    cursor = typedEnd(line, start, CPS) + 70;
    return { line, start, end: typedEnd(line, start, CPS) };
  });

  const routeAt = cursor + 220;
  const deliveredAt = routeAt + 760;
  const timeline = useTimeline(deliveredAt + 1500);
  const { t, replay } = timeline;

  const selectMode = (next: ShareDemoMode) => {
    setMode(next);
    replay();
  };

  const leftOpacity = step(t, leftCardAt, 280);
  const rightOpacity = step(t, rightCardAt, 280);
  const joinProgress = step(t, joinAt, 460);
  const routedProgress = step(t, routeAt, 280);
  const deliveredProgress = step(t, deliveredAt, 260);
  const connectorLength = 74;

  // External timeline milestones (compressed into same loop duration)
  const extTableReveal = step(t, 150, 300);
  const extLineageReveal = step(t, 650, 320);
  const extColsReveal = step(t, 1050, 350);
  const extConsentReveal = step(t, 1750, 300);
  const extStampReveal = step(t, 2350, 280);

  return (
    <DemoFrame
      timeline={timeline}
      title={l.title}
      caption={caption}
      locale={locale}
    >
      {/* Interactive 2-mode pill toggle */}
      <div
        role="tablist"
        aria-label={l.title}
        className="mb-3 grid grid-cols-2 gap-2"
      >
        {(
          [
            { id: "live-sql", label: l.tabs.liveSql },
            { id: "external", label: l.tabs.external },
          ] as const
        ).map((tab) => {
          const active = mode === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => selectMode(tab.id)}
              className={cn(
                "cursor-pointer border-2 px-3 py-1.5 text-left font-mono text-[10px] font-bold uppercase tracking-[0.12em] transition-colors",
                active
                  ? "border-[#0a0a0a] bg-[#0a0a0a] text-accent"
                  : "border-[#0a0a0a]/25 bg-[#f7f7f5] text-[#0a0a0a]/75 hover:border-[#0a0a0a]",
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Schematic animated canvas (marked aria-hidden so llms.txt keeps clean figcaption prose) */}
      <div aria-hidden="true">
        {mode === "live-sql" ? (
          <>
            <div
              className="border-2 border-[#0a0a0a] bg-[#f7f7f5] p-3"
              style={{
                backgroundImage:
                  "radial-gradient(rgba(10, 10, 10, 0.14) 1px, transparent 1px)",
                backgroundSize: "14px 14px",
              }}
            >
              <div className="grid items-stretch gap-3 sm:grid-cols-[minmax(0,1fr)_64px_minmax(0,1fr)] sm:gap-0">
                <DemoTableCard
                  sqlName="crm.public.customers"
                  alias="c"
                  columnsOnlyLabel={l.columnsOnly}
                  columns={LEFT_COLUMNS}
                  side="left"
                  t={t}
                  opacity={leftOpacity}
                  joinActive={joinProgress > 0.08}
                  maskedTag={l.maskedTag}
                  restrictedTag={l.restrictedTag}
                  filterTag={l.filterTag}
                />

                <div className="relative flex items-center justify-center sm:flex-col sm:justify-start sm:pt-[48px]">
                  <svg
                    viewBox="0 0 64 46"
                    className="hidden h-[46px] w-[64px] overflow-visible sm:block"
                    aria-hidden="true"
                  >
                    <path
                      d="M 2 22 C 20 8, 44 8, 62 22"
                      fill="none"
                      stroke="#0a0a0a"
                      strokeWidth="2.25"
                      strokeLinecap="round"
                      strokeDasharray={connectorLength}
                      strokeDashoffset={(1 - joinProgress) * connectorLength}
                    />
                    <circle
                      cx="2"
                      cy="22"
                      r="3.5"
                      fill={
                        joinProgress > 0.05
                          ? "var(--accent, #c7ff2e)"
                          : "#ffffff"
                      }
                      stroke="#0a0a0a"
                      strokeWidth="2"
                    />
                    <circle
                      cx="62"
                      cy="22"
                      r="3.5"
                      fill={
                        joinProgress > 0.9
                          ? "var(--accent, #c7ff2e)"
                          : "#ffffff"
                      }
                      stroke="#0a0a0a"
                      strokeWidth="2"
                    />
                  </svg>
                  <span
                    className="border border-[#0a0a0a] bg-accent px-1.5 py-px font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-[#0a0a0a] sm:-mt-3"
                    style={{ opacity: step(t, joinAt + 220, 220) }}
                  >
                    {l.joinBadge}
                  </span>
                </div>

                <DemoTableCard
                  sqlName="lake.sales.orders"
                  alias="o"
                  columnsOnlyLabel={l.columnsOnly}
                  columns={RIGHT_COLUMNS}
                  side="right"
                  t={t}
                  opacity={rightOpacity}
                  joinActive={joinProgress > 0.85}
                  maskedTag={l.maskedTag}
                  restrictedTag={l.restrictedTag}
                  filterTag={l.filterTag}
                />
              </div>
            </div>

            {/* Live query tape */}
            <div className="mt-3 border-2 border-[#0a0a0a] bg-[#f6f6f6]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#0a0a0a]/20 px-3 py-1.5">
                <span className="font-mono text-[9.5px] font-bold uppercase tracking-[0.16em] text-[#0a0a0a]/60">
                  {l.sqlTape}
                </span>
                <span
                  className="font-mono text-[10.5px] font-semibold text-[#0a0a0a]"
                  style={{ opacity: deliveredProgress }}
                >
                  {LIVE_SQL_PORT}
                </span>
              </div>
              <pre className="min-h-[108px] overflow-x-auto bg-transparent px-3 py-2 font-mono text-[11.5px] leading-[1.65] text-[#0a0a0a]/85 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {sqlLines.map(({ line, start, end }, i) => {
                  const text = typed(line, t, start, CPS);
                  const active = t >= start && t < end + 70;
                  const tail =
                    i === sqlLines.length - 1 && t >= end && t < routeAt;
                  return (
                    <div key={line}>
                      {text ? <SqlLine text={text} /> : "\u00a0"}
                      <Caret on={active || tail} />
                    </div>
                  );
                })}
              </pre>
            </div>

            {/* Routing status chip + Certified stamp */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1.5" style={{ opacity: routedProgress }}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 border border-[#0a0a0a] bg-white px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#0a0a0a]">
                    <span className="size-2 rounded-full bg-accent ring-1 ring-[#0a0a0a]" />
                    {l.routed}
                  </span>
                  <span className="font-mono text-[10.5px] text-[#0a0a0a]/65">
                    {l.audience}
                  </span>
                </div>
                <p className="border-l-4 border-accent pl-2.5 font-mono text-[10.5px] leading-4 text-[#0a0a0a]/75">
                  {l.floor}
                </p>
              </div>

              <div
                className="flex flex-col items-end gap-1"
                style={{
                  opacity: deliveredProgress,
                  transform: `rotate(-1.5deg) scale(${1.08 - 0.08 * deliveredProgress})`,
                }}
              >
                <span className="inline-flex shrink-0 items-center rounded border border-[#0a0a0a] bg-accent px-3 py-1 font-mono text-[11px] font-black uppercase tracking-[0.18em] text-[#0a0a0a] shadow-xs">
                  {l.delivered}
                </span>
                <span className="font-mono text-[9.5px] font-bold uppercase tracking-[0.12em] text-[#0a0a0a]/60">
                  {l.standards}
                </span>
              </div>
            </div>
          </>
        ) : (
          <div className="space-y-3">
            {/* External table binding header */}
            <div
              className="border-2 border-[#0a0a0a] bg-white p-3"
              style={{ opacity: Math.max(0.25, extTableReveal) }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#0a0a0a]/15 pb-2">
                <div>
                  <div className="font-mono text-[9.5px] font-bold uppercase tracking-[0.14em] text-[#0a0a0a]/60">
                    {l.ext.sourceLabel}
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-bold text-[#0a0a0a]">
                    {l.ext.sourceTable}
                  </div>
                </div>
                <span className="border border-[#0a0a0a]/25 bg-[#f7f7f5] px-2 py-0.5 font-mono text-[10px] text-[#0a0a0a]/75">
                  {l.ext.repoPath}
                </span>
              </div>

              {/* 5-hop lineage verification banner */}
              <div
                className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border border-[#15803d]/40 bg-[#f0fdf4] px-2.5 py-1.5"
                style={{ opacity: Math.max(0.25, extLineageReveal) }}
              >
                <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#14532d]">
                  <GitBranch className="size-3.5" />
                  {l.ext.lineageBadge}
                </span>
                <span className="font-mono text-[10px] text-[#15803d]">
                  {l.ext.lineageTrace}
                </span>
              </div>

              {/* Explicit column picker (no SELECT *) */}
              <div
                className="mt-3"
                style={{ opacity: Math.max(0.25, extColsReveal) }}
              >
                <div className="mb-1.5 flex items-center justify-between font-mono text-[9.5px] font-bold uppercase tracking-[0.12em] text-[#0a0a0a]/60">
                  <span>{l.ext.explicitRule}</span>
                  <span>{EXTERNAL_PORT}</span>
                </div>
                <ul className="divide-y divide-[#0a0a0a]/10 border border-[#0a0a0a]/20">
                  {l.ext.cols.map((col) => {
                    const isRestricted =
                      "kind" in col && col.kind === "restricted";
                    const isMasked = "kind" in col && col.kind === "masked";
                    return (
                      <li
                        key={col.name}
                        className={cn(
                          "flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 font-mono text-[11px]",
                          isRestricted ? "bg-[#fef2f2]" : "bg-white",
                        )}
                      >
                        <span className="flex items-center gap-2">
                          {isRestricted ? (
                            <span className="flex size-3.5 items-center justify-center border border-[#dc2626]/50 bg-[#fee2e2] text-[#dc2626]">
                              <Lock className="size-2.5" />
                            </span>
                          ) : (
                            <span className="flex size-3.5 items-center justify-center border border-[#0a0a0a] bg-accent text-[9px] font-bold text-[#0a0a0a]">
                              ✓
                            </span>
                          )}
                          <span
                            className={cn(
                              isRestricted
                                ? "text-[#991b1b] line-through"
                                : "font-semibold text-[#0a0a0a]",
                            )}
                          >
                            {col.name}
                          </span>
                          <span className="text-[10px] text-[#0a0a0a]/50">
                            {col.type}
                          </span>
                        </span>
                        {"badge" in col && col.badge ? (
                          <span
                            className={cn(
                              "border px-1.5 py-px font-mono text-[9px] font-bold uppercase tracking-[0.06em]",
                              isRestricted
                                ? "border-[#dc2626]/40 bg-[#fee2e2] text-[#991b1b]"
                                : isMasked
                                  ? "border-[#0a0a0a]/30 bg-[#f6f6f6] text-[#0a0a0a]/80"
                                  : "",
                            )}
                          >
                            {col.badge}
                          </span>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>

            {/* External consent & drift strip + stamp */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                className="space-y-1.5"
                style={{ opacity: Math.max(0.25, extConsentReveal) }}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 border border-[#0a0a0a] bg-white px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#0a0a0a]">
                    <ShieldCheck className="size-3.5" />
                    {l.ext.consent}
                  </span>
                </div>
                <p className="border-l-4 border-accent pl-2.5 font-mono text-[10.5px] leading-4 text-[#0a0a0a]/75">
                  {l.ext.drift}
                </p>
              </div>

              <div
                className="flex flex-col items-end gap-1"
                style={{
                  opacity: extStampReveal,
                  transform: `rotate(-1.5deg) scale(${1.08 - 0.08 * extStampReveal})`,
                }}
              >
                <span className="inline-flex shrink-0 items-center rounded border border-[#0a0a0a] bg-accent px-3 py-1 font-mono text-[11px] font-black uppercase tracking-[0.16em] text-[#0a0a0a] shadow-xs">
                  {l.ext.stamp}
                </span>
                <span className="font-mono text-[9.5px] font-bold uppercase tracking-[0.12em] text-[#0a0a0a]/60">
                  {l.standards}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </DemoFrame>
  );
}
