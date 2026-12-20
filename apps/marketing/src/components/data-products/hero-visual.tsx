import * as React from "react";
import {
  BarChart3,
  Bot,
  CheckCircle2,
  Database,
  GitBranch,
  Layers,
  Lock,
  ShieldCheck,
  Terminal,
} from "lucide-react";

import { cn } from "@workspace/ui/lib/utils";

import type { Locale } from "@site/src/lib/locale";
import { Micro } from "@site/src/components/landing/motifs";

type BuildSource = "live_sql" | "external";

const L = {
  en: {
    caption:
      "Customer Orders v1.0.0 served live from Live SQL or an external dbt/Databricks table with enforced masking, verified lineage, and audited BI, SQL, and MCP access.",
    leftLabel: "Build here or elsewhere",
    sources: [
      {
        id: "live_sql" as const,
        title: "Live SQL",
        sub: "Join up to 8 sources · zero copy",
      },
      {
        id: "external" as const,
        title: "dbt / Databricks / Spark",
        sub: "Bind Gold tables · 5-hop lineage",
      },
    ],
    productTitle: "Customer Orders · v1.0.0",
    productAddr: "products.commerce.customer_orders",
    badges: ["Healthy", "Certified", "Column Lineage Verified"],
    floor: "email: hashed · national_id: hard-blocked",
    standards: "Bitol ODPS v1.1 · ODCS v3.2",
    rightLabel: "Consume safely",
    consumers: [
      { title: "Power BI & Excel", sub: "Personal TLS SQL key" },
      { title: "psql & SQL Gateway", sub: "Versioned port address" },
      { title: "Claude & ChatGPT (MCP)", sub: "Context + live health" },
    ],
    audit: "Every BI, SQL & MCP read audited per person",
  },
  de: {
    caption:
      "Customer Orders v1.0.0 – live aus SQL oder einer externen dbt-/Databricks-Tabelle bereitgestellt, mit erzwungener Maskierung, geprüfter Lineage sowie protokolliertem BI-, SQL- und MCP-Zugriff.",
    leftLabel: "Hier oder extern gebaut",
    sources: [
      {
        id: "live_sql" as const,
        title: "Live-SQL",
        sub: "Bis zu 8 Quellen · ohne Kopie",
      },
      {
        id: "external" as const,
        title: "dbt / Databricks / Spark",
        sub: "Gold-Tabellen · 5-Hop-Lineage",
      },
    ],
    productTitle: "Customer Orders · v1.0.0",
    productAddr: "products.commerce.customer_orders",
    badges: ["Healthy", "Certified", "Spalten-Lineage geprüft"],
    floor: "email: gehasht · national_id: hart gesperrt",
    standards: "Bitol ODPS v1.1 · ODCS v3.2",
    rightLabel: "Sicher nutzen",
    consumers: [
      { title: "Power BI & Excel", sub: "Persönlicher TLS-SQL-Key" },
      { title: "psql & SQL-Gateway", sub: "Versionierte Port-Adresse" },
      { title: "Claude & ChatGPT (MCP)", sub: "Kontext + Live-Zustand" },
    ],
    audit: "Jeder BI-, SQL- & MCP-Zugriff je Person protokolliert",
  },
} as const;

const CONSUMER_ICONS = [BarChart3, Terminal, Bot] as const;

/**
 * Interactive split visual for the /data-products/ Hero:
 * Left: Live SQL vs. External (dbt/Databricks/Spark) inputs
 * Center: Certified Data Product card (`Customer Orders · v1.0.0`)
 * Right: Power BI, psql, and MCP AI Agents with live audit pulse.
 */
export function DataProductHeroVisual({ locale }: { locale: Locale }) {
  const l = L[locale];
  const [activeSource, setActiveSource] =
    React.useState<BuildSource>("live_sql");
  const [consumerBeat, setConsumerBeat] = React.useState(0);
  const [pinned, setPinned] = React.useState(false);

  React.useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => {
      setConsumerBeat((b) => (b + 1) % 3);
      if (!pinned) {
        setActiveSource((prev) => (prev === "live_sql" ? "external" : "live_sql"));
      }
    }, 2600);
    return () => window.clearInterval(id);
  }, [pinned]);

  return (
    <figure className="relative overflow-hidden border-2 border-white/20 bg-white/[0.03] p-4 sm:p-5">
      <div
        aria-hidden="true"
        className="landing-grid pointer-events-none absolute inset-0 opacity-[0.09]"
      />

      {/* Interactive split schematic (aria-hidden so llms.txt reads the crisp figcaption) */}
      <div
        aria-hidden="true"
        className="relative grid gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.35fr)_minmax(0,0.9fr)] lg:items-center"
      >
        {/* Left: Two build paths */}
        <div className="space-y-2">
          <Micro className="text-white/55">{l.leftLabel}</Micro>
          {l.sources.map((src) => {
            const selected = activeSource === src.id;
            const Icon = src.id === "live_sql" ? Database : Layers;
            return (
              <button
                key={src.id}
                type="button"
                onClick={() => {
                  setPinned(true);
                  setActiveSource(src.id);
                }}
                className={cn(
                  "flex w-full cursor-pointer items-start gap-2.5 border p-3 text-left transition-all",
                  selected
                    ? "border-accent bg-accent/15 text-white"
                    : "border-white/15 bg-black/60 text-white/70 hover:border-white/35",
                )}
              >
                <Icon
                  className={cn(
                    "mt-0.5 size-4 shrink-0",
                    selected ? "text-accent" : "text-white/50",
                  )}
                />
                <span className="min-w-0">
                  <span className="block font-mono text-xs font-bold">
                    {src.title}
                  </span>
                  <span className="mt-0.5 block font-mono text-[10px] leading-4 text-white/60">
                    {src.sub}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        {/* Center: Certified Data Product card */}
        <div className="border-2 border-accent bg-black p-4 shadow-[0_0_32px_-12px_rgba(183,255,0,0.45)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/15 pb-3">
            <div>
              <div className="font-mono text-[9.5px] font-bold uppercase tracking-[0.14em] text-accent">
                {activeSource === "live_sql" ? "LIVE SQL" : "BUILT ELSEWHERE"}
              </div>
              <div className="mt-0.5 font-serif text-base font-black uppercase tracking-[0.03em] text-white">
                {l.productTitle}
              </div>
              <div className="mt-0.5 font-mono text-[11px] text-white/75">
                {l.productAddr}
              </div>
            </div>
            <span className="flex size-8 items-center justify-center bg-accent text-black">
              <ShieldCheck className="size-4" strokeWidth={2.4} />
            </span>
          </div>

          {/* 3 live badges */}
          <div className="mt-3 flex flex-wrap gap-1.5">
            {l.badges.map((badge, idx) => (
              <span
                key={badge}
                className={cn(
                  "inline-flex items-center gap-1 border px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-[0.08em]",
                  idx === 1
                    ? "border-accent bg-accent text-black"
                    : "border-white/25 bg-white/10 text-white",
                )}
              >
                {idx === 0 ? (
                  <CheckCircle2 className="size-2.5 text-accent" />
                ) : idx === 2 ? (
                  <GitBranch className="size-2.5 text-accent" />
                ) : null}
                {badge}
              </span>
            ))}
          </div>

          {/* Strict mask floor & standards */}
          <div className="mt-3 space-y-1.5 border-t border-white/15 pt-3 font-mono text-[10.5px]">
            <div className="flex items-center gap-1.5 text-white/85">
              <Lock className="size-3 shrink-0 text-accent" />
              <span>{l.floor}</span>
            </div>
            <div className="text-[10px] uppercase tracking-[0.12em] text-white/55">
              {l.standards}
            </div>
          </div>
        </div>

        {/* Right: Governed consumption fan-out */}
        <div className="space-y-2">
          <Micro className="text-white/55">{l.rightLabel}</Micro>
          {l.consumers.map((consumer, idx) => {
            const Icon = CONSUMER_ICONS[idx] ?? BarChart3;
            const lit = consumerBeat === idx;
            return (
              <div
                key={consumer.title}
                className={cn(
                  "flex items-start gap-2.5 border p-2.5 transition-colors duration-300",
                  lit
                    ? "border-accent/80 bg-accent/10 text-white"
                    : "border-white/15 bg-black/60 text-white/75",
                )}
              >
                <Icon
                  className={cn(
                    "mt-0.5 size-3.5 shrink-0",
                    lit ? "text-accent" : "text-white/50",
                  )}
                />
                <div className="min-w-0">
                  <div className="font-mono text-[11px] font-bold">
                    {consumer.title}
                  </div>
                  <div className="font-mono text-[10px] text-white/60">
                    {consumer.sub}
                  </div>
                </div>
              </div>
            );
          })}
          <div className="border-l-2 border-accent pl-2 font-mono text-[9.5px] uppercase tracking-[0.1em] text-accent">
            {l.audit}
          </div>
        </div>
      </div>

      <figcaption className="relative mt-4 border-t border-white/15 pt-3 font-mono text-[11px] leading-5 text-white/65">
        {l.caption}
      </figcaption>
    </figure>
  );
}
