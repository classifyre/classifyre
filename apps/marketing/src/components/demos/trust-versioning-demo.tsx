import * as React from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  GitBranch,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react";

import { cn } from "@workspace/ui/lib/utils";

import type { Locale } from "@site/src/lib/locale";
import {
  DemoFrame,
  PressButton,
  step,
  useTimeline,
} from "@site/src/components/demos/timeline";

export type TrustVersioningMode = "certification" | "versioning";

/**
 * Interactive animation proving two production Data Product guarantees:
 * 1. `certification` — Self-policing Certification:
 *    Healthy + Certified → upstream freshness breach → Degraded &
 *    `Certified · suspended` (auto-recovers when upstream is healthy again) →
 *    breaking `v2.0.0` promoted to Main → `Certified · needs review`
 *    (requires human re-certification; never auto-restored).
 * 2. `versioning` — Zero-downtime v2 rollout & Blast-Radius view:
 *    `Who uses this` impact list → publish `v2.0.0` side-by-side at
 *    `_v2_0_0` while `v1.0.0` stays Main (0 broken dashboards) → promote
 *    `Make it the main version` → `v1.0.0` stays Available with sunset date.
 */

const L = {
  en: {
    titleCert: "Self-Policing Health & Certification",
    titleVer: "Zero-Downtime Versioning & Blast-Radius",
    tabs: {
      certification: "Self-Policing Certification",
      versioning: "Zero-Downtime v2 Rollout",
    },
    product: "products.commerce.customer_orders",
    cert: {
      upstream: "Upstream input · erp.public.orders",
      stages: [
        {
          step: "01 · Steady state",
          health: "HEALTHY",
          badge: "CERTIFIED",
          note: "Freshness & quality rules passing. Readers and MCP agents trust v1.0.0.",
        },
        {
          step: "02 · Upstream goes stale (> 24h)",
          health: "DEGRADED",
          badge: "CERTIFIED · SUSPENDED",
          note: "Upstream erp.public.orders missed freshness target. Badge suspends itself automatically.",
        },
        {
          step: "03 · Upstream recovers",
          health: "HEALTHY",
          badge: "CERTIFIED",
          note: "Next scan passes freshness check. Suspended badge auto-restores with zero ticket noise.",
        },
        {
          step: "04 · Breaking v2.0.0 promoted to Main",
          health: "HEALTHY",
          badge: "CERTIFIED · NEEDS REVIEW",
          note: "Schema contract changed on Main. Human steward must re-certify — never auto-restored.",
        },
      ],
    },
    ver: {
      blastTitle: "Who uses this · last 30 days",
      blastStats: [
        "14 Power BI readers",
        "2 downstream Data Products",
        "38 MCP AI reads",
      ],
      v1Addr: "products.commerce.customer_orders",
      v2Addr: "products.commerce.customer_orders_v2_0_0",
      v1Label: "v1.0.0",
      v2Label: "v2.0.0",
      mainBadge: "MAIN",
      availBadge: "AVAILABLE",
      sunsetTag: "Ends 2027-06-30 · use v2.0.0",
      zeroBroken: "0 broken Power BI dashboards during migration",
      promoteBtn: "Make it the main version",
      promotedBtn: "✓ v2.0.0 is now Main",
      step1: "1. Publish v2.0.0 side-by-side at _v2_0_0 — v1.0.0 stays Main",
      step2: "2. Downstream teams & MCP validate _v2_0_0 with real masks",
      step3: "3. Promote v2.0.0 to Main; keep v1.0.0 readable until sunset",
    },
  },
  de: {
    titleCert: "Sich selbst prüfender Zustand & Zertifizierung",
    titleVer: "Unterbrechungsfreies v2-Versioning & Blast-Radius",
    tabs: {
      certification: "Sich selbst prüfende Zertifizierung",
      versioning: "Unterbrechungsfreies v2-Rollout",
    },
    product: "products.commerce.customer_orders",
    cert: {
      upstream: "Upstream-Input · erp.public.orders",
      stages: [
        {
          step: "01 · Regelbetrieb",
          health: "HEALTHY",
          badge: "CERTIFIED",
          note: "Aktualitäts- und Qualitätsregeln bestanden. Teams und MCP-Agenten vertrauen v1.0.0.",
        },
        {
          step: "02 · Upstream veraltet (> 24 Std.)",
          health: "DEGRADED",
          badge: "CERTIFIED · SUSPENDED",
          note: "erp.public.orders verfehlt das Aktualitätsziel. Das Certified-Siegel pausiert automatisch.",
        },
        {
          step: "03 · Upstream erholt sich",
          health: "HEALTHY",
          badge: "CERTIFIED",
          note: "Der nächste Scan besteht die Prüfung. Das pausierte Siegel wird automatisch reaktiviert.",
        },
        {
          step: "04 · Breaking v2.0.0 auf Main geschaltet",
          health: "HEALTHY",
          badge: "CERTIFIED · NEEDS REVIEW",
          note: "Schema-Vertrag auf Main geändert. Fachliche Re-Zertifizierung durch Menschen erforderlich.",
        },
      ],
    },
    ver: {
      blastTitle: "Wer nutzt das · letzte 30 Tage",
      blastStats: [
        "14 Power-BI-Lesende",
        "2 nachgelagerte Data Products",
        "38 MCP-KI-Abfragen",
      ],
      v1Addr: "products.commerce.customer_orders",
      v2Addr: "products.commerce.customer_orders_v2_0_0",
      v1Label: "v1.0.0",
      v2Label: "v2.0.0",
      mainBadge: "MAIN",
      availBadge: "AVAILABLE",
      sunsetTag: "Endet 30.06.2027 · v2.0.0 nutzen",
      zeroBroken: "0 defekte Power-BI-Dashboards während der Umstellung",
      promoteBtn: "Zur Hauptversion machen",
      promotedBtn: "✓ v2.0.0 ist jetzt Main",
      step1: "1. v2.0.0 parallel unter _v2_0_0 veröffentlichen – v1.0.0 bleibt Main",
      step2: "2. Fachbereiche & MCP testen _v2_0_0 mit echten Masken",
      step3: "3. v2.0.0 auf Main schalten; v1.0.0 bleibt bis zum Sunset lesbar",
    },
  },
} as const;

export function TrustVersioningDemo({
  locale,
  mode: controlledMode,
  caption,
}: {
  locale: Locale;
  mode?: TrustVersioningMode;
  caption?: string;
}) {
  const l = L[locale];
  const [internalMode, setInternalMode] = React.useState<TrustVersioningMode>(
    controlledMode ?? "certification",
  );
  const mode = controlledMode ?? internalMode;

  const timeline = useTimeline(6400);
  const { t, replay } = timeline;

  const certStageIndex =
    t < 1500 ? 0 : t < 3200 ? 1 : t < 4600 ? 2 : 3;
  const currentCert = l.cert.stages[certStageIndex] ?? l.cert.stages[0];

  const blastReveal = step(t, 150, 320);
  const v2Reveal = step(t, 1100, 350);
  const promoteAt = 3400;
  const promoted = t >= promoteAt;

  return (
    <DemoFrame
      timeline={timeline}
      title={mode === "certification" ? l.titleCert : l.titleVer}
      caption={caption}
      locale={locale}
    >
      {!controlledMode ? (
        <div
          role="tablist"
          aria-label={l.titleCert}
          className="mb-3 grid grid-cols-2 gap-2"
        >
          {(["certification", "versioning"] as const).map((tab) => {
            const active = mode === tab;
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setInternalMode(tab);
                  replay();
                }}
                className={cn(
                  "cursor-pointer border-2 px-3 py-1.5 text-left font-mono text-[10px] font-bold uppercase tracking-[0.12em] transition-colors",
                  active
                    ? "border-[#0a0a0a] bg-[#0a0a0a] text-accent"
                    : "border-[#0a0a0a]/25 bg-[#f7f7f5] text-[#0a0a0a]/75 hover:border-[#0a0a0a]",
                )}
              >
                {l.tabs[tab]}
              </button>
            );
          })}
        </div>
      ) : null}

      <div aria-hidden="true">
        {mode === "certification" ? (
          <div className="space-y-3">
            {/* Live header card */}
            <div className="border-2 border-[#0a0a0a] bg-white p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#0a0a0a]/15 pb-2.5">
                <div>
                  <div className="font-mono text-[9.5px] font-bold uppercase tracking-[0.14em] text-[#0a0a0a]/60">
                    {l.cert.upstream}
                  </div>
                  <div className="mt-0.5 font-mono text-xs font-bold text-[#0a0a0a] sm:text-sm">
                    {l.product}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 border px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-[0.1em]",
                      certStageIndex === 1
                        ? "border-[#b45309] bg-[#fef3c7] text-[#92400e]"
                        : "border-[#15803d] bg-[#dcfce7] text-[#14532d]",
                    )}
                  >
                    {certStageIndex === 1 ? (
                      <AlertTriangle className="size-3" />
                    ) : (
                      <CheckCircle2 className="size-3" />
                    )}
                    {currentCert.health}
                  </span>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 border px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-[0.1em]",
                      certStageIndex === 1
                        ? "border-[#dc2626] bg-[#fee2e2] text-[#991b1b]"
                        : certStageIndex === 3
                          ? "border-[#b45309] bg-[#fffbeb] text-[#92400e]"
                          : "border-[#0a0a0a] bg-accent text-[#0a0a0a]",
                    )}
                  >
                    {certStageIndex === 1 || certStageIndex === 3 ? (
                      <ShieldAlert className="size-3" />
                    ) : (
                      <ShieldCheck className="size-3" />
                    )}
                    {currentCert.badge}
                  </span>
                </div>
              </div>

              <p className="mt-2.5 border-l-4 border-accent pl-2.5 text-xs leading-5 text-[#262626]">
                {currentCert.note}
              </p>
            </div>

            {/* 4-stage timeline strip */}
            <ol className="grid gap-2 sm:grid-cols-2">
              {l.cert.stages.map((st, idx) => {
                const isActive = idx === certStageIndex;
                const passed = idx < certStageIndex;
                return (
                  <li
                    key={st.step}
                    className={cn(
                      "border-2 p-2.5 transition-colors duration-300",
                      isActive
                        ? "border-[#0a0a0a] bg-[#0a0a0a] text-white"
                        : passed
                          ? "border-[#0a0a0a]/30 bg-white text-[#0a0a0a]/80"
                          : "border-[#0a0a0a]/15 bg-[#f7f7f5] text-[#0a0a0a]/55",
                    )}
                  >
                    <div
                      className={cn(
                        "font-mono text-[9.5px] font-bold uppercase tracking-[0.12em]",
                        isActive ? "text-accent" : "text-current/70",
                      )}
                    >
                      {st.step}
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 font-mono text-[10.5px] font-bold">
                      <span>{st.health}</span>
                      <ArrowRight className="size-3 shrink-0" />
                      <span>{st.badge}</span>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Blast radius bar */}
            <div
              className="border-2 border-[#0a0a0a] bg-[#f7f7f5] p-3"
              style={{ opacity: Math.max(0.25, blastReveal) }}
            >
              <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#0a0a0a]/70">
                <Users className="size-3.5" />
                {l.ver.blastTitle}
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {l.ver.blastStats.map((stat) => (
                  <span
                    key={stat}
                    className="border border-[#0a0a0a]/25 bg-white px-2.5 py-1 font-mono text-[10.5px] font-semibold text-[#0a0a0a]"
                  >
                    {stat}
                  </span>
                ))}
              </div>
            </div>

            {/* Parallel versions table */}
            <div className="divide-y divide-[#0a0a0a]/15 border-2 border-[#0a0a0a] bg-white">
              {/* v2.0.0 row */}
              <div
                className={cn(
                  "flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 transition-colors duration-300",
                  promoted ? "bg-accent/25" : "bg-white",
                )}
                style={{ opacity: Math.max(0.2, v2Reveal) }}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[#0a0a0a]">
                      {l.ver.v2Label}
                    </span>
                    <span
                      className={cn(
                        "border px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-[0.1em]",
                        promoted
                          ? "border-[#0a0a0a] bg-accent text-[#0a0a0a]"
                          : "border-[#0284c7]/40 bg-[#e0f2fe] text-[#0369a1]",
                      )}
                    >
                      {promoted ? l.ver.mainBadge : l.ver.availBadge}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[10.5px] text-[#0a0a0a]/70">
                    {promoted ? l.ver.v1Addr : l.ver.v2Addr}
                  </div>
                </div>
                <PressButton
                  t={t}
                  at={promoteAt}
                  label={l.ver.promoteBtn}
                  done={l.ver.promotedBtn}
                  className="px-2.5 py-1 text-[9.5px]"
                />
              </div>

              {/* v1.0.0 row */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[#0a0a0a]">
                      {l.ver.v1Label}
                    </span>
                    <span
                      className={cn(
                        "border px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-[0.1em]",
                        promoted
                          ? "border-[#0284c7]/40 bg-[#e0f2fe] text-[#0369a1]"
                          : "border-[#0a0a0a] bg-accent text-[#0a0a0a]",
                      )}
                    >
                      {promoted ? l.ver.availBadge : l.ver.mainBadge}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[10.5px] text-[#0a0a0a]/70">
                    {promoted
                      ? `${l.ver.v1Addr}_v1_0_0`
                      : l.ver.v1Addr}
                  </div>
                </div>
                {promoted ? (
                  <span className="border border-[#b45309]/40 bg-[#fffbeb] px-2 py-0.5 font-mono text-[9.5px] font-bold text-[#92400e]">
                    {l.ver.sunsetTag}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-[#15803d]">
                    <GitBranch className="size-3" />
                    {l.ver.zeroBroken}
                  </span>
                )}
              </div>
            </div>

            {/* Footer rollout summary */}
            <ol className="space-y-1 border-l-4 border-accent pl-3 font-mono text-[10.5px] leading-5 text-[#0a0a0a]/80">
              <li>{l.ver.step1}</li>
              <li style={{ opacity: Math.max(0.35, v2Reveal) }}>
                {l.ver.step2}
              </li>
              <li style={{ opacity: promoted ? 1 : 0.35 }}>{l.ver.step3}</li>
            </ol>
          </div>
        )}
      </div>
    </DemoFrame>
  );
}
