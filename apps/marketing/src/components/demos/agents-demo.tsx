import * as React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  GitBranch,
  Layers,
  Lock,
  ShieldCheck,
  Wrench,
} from "lucide-react";

import { cn } from "@workspace/ui/lib/utils";

import type { Locale } from "@site/src/lib/locale";
import {
  DemoFrame,
  step,
  useTimeline,
} from "@site/src/components/demos/timeline";

type WorkflowTab = "access" | "reuse" | "quality";

const TABS: readonly WorkflowTab[] = ["access", "reuse", "quality"];

const L = {
  en: {
    frameTitle: "Settings · Automated Agents · Live workspace rules",
    tabs: {
      access: {
        num: "01",
        label: "Auto-approve vs. escalate",
        event: "access_request.created",
      },
      reuse: {
        num: "02",
        label: "Reuse before create",
        event: "data_product.proposed",
      },
      quality: {
        num: "03",
        label: "Quality & source triage",
        event: "governance.quality_failing · scan.failed",
      },
    },
    access: {
      ruleStrip:
        "Agents: Access Request & Data Product Consent Reviewer · Scope: Everything I govern · Owner: Clara Bauer",
      safe: {
        badge: "AUTO-APPROVED · 30 DAYS",
        requester: "Lukas Weber · /bi-analysts",
        request: "data-reader (masked) on shop.public.customers",
        reason:
          "“Monthly regional cohort retention dashboard for Q4 board pack; masked PII is fine.”",
        checks: [
          "email → personal · hashed in DuckDB",
          "name → restricted · hidden from analysts",
          "duration 30d ≤ 90d policy ceiling",
        ],
        sqlHead: "Live SQL result as Lukas (engine-enforced):",
        sqlRows: [
          ["1", "e8c91a4f7b02c11d", "DE", "— hidden"],
          ["2", "3f74b29e0a61d8e5", "DE", "— hidden"],
        ],
        sqlCols: ["id", "email (hashed)", "country", "name"],
        provenance:
          "Channel: Agent · Clara Bauer · via Access Request Reviewer",
      },
      risky: {
        badge: "ESCALATED TO HUMAN OWNER",
        requester: "Nina Keller · /finance",
        request: "data-reader-unmasked · 180 days on shop.public.customers",
        reason:
          "“Need full raw customer records for an ad-hoc spreadsheet export.”",
        checks: [
          "Unmasked PII requested (> 90 days)",
          "Table holds Restricted column (name)",
          "No compliance justification provided",
        ],
        reviewTitle: "Dashboard → Waiting on you · HIGH",
        reviewBody:
          "Held PENDING. Recommend denying or asking Nina for a masked 30-day request instead.",
        actions: ["Approve", "Deny", "Dismiss"],
      },
    },
    reuse: {
      ruleStrip:
        "Agent: Data Product Proposal Triage · Search before create",
      incomingLabel: "PROPOSED DATA PRODUCT",
      incomingTitle: "EU Customer Directory & Country Breakdown for BI",
      incomingMeta:
        "Proposed by Lukas Weber · No team yet",
      incomingCols: ["shop.public.customers.id", "email (masked)", "country"],
      scanLabel: "SEARCH BEFORE CREATE · list_data_products()",
      matchBadge: "CERTIFIED MATCH FOUND",
      matchName: "products.customers_eu.metrics",
      matchMeta:
        "Zero-copy live SQL view · Inherited floor: email hashed · name excluded",
      matchAudience: "Already shared with /bi-analysts (data-reader)",
      outcomeTitle: "Duplicate prevented: reuse recommended",
      outcomeBody:
        "Instead of creating a 6th copy of customers, the agent puts a note on the team’s dashboard that products.customers_eu.metrics already covers the proposal.",
      auditStrip:
        "Channel: Agent · flag_for_human_review · 0 duplicate tables created",
    },
    quality: {
      ruleStrip:
        "Agents: Data Quality Watchdog + Failed Scan Auto-Fixer · 0 writes to source DBs",
      odcsLabel: "ODCS QUALITY BREACH · 1-QUERY CHECK",
      odcsTitle: "Country code must be AT (eu_country_only_at)",
      odcsStat: "4,389 invalid rows · threshold 0 · severity HIGH",
      lineageLabel: "DOWNSTREAM IMPACT · list_data_product_uses()",
      impacted: "products.customers_eu.metrics",
      impactedNote:
        "Reads shop.public.customers unfiltered · flagged degraded in review brief",
      reviewLabel: "Dashboard → Waiting on you · Reversible recommendation",
      reviewBody:
        "Upstream scan succeeded cleanly — data content drift, not pipeline outage. Review country contract or block the Data Product input. Zero source tables modified.",
      scanLabel: "FAILED SCAN AUTO-FIXER · scan.failed",
      scanSteps: [
        "1. Read run logs: Lab · Broken ERP timed out on port 5439",
        "2. Updated Classifyre source config: port 5439 → 5432",
        "3. test_source_connection: PASS → queued recovery scan",
      ],
      boundaryBadge: "HARD BOUNDARY · NEVER WRITES BACK TO SOURCE DATABASES",
    },
  },
  de: {
    frameTitle: "Einstellungen · Automatisierte Agenten · Live-Regeln",
    tabs: {
      access: {
        num: "01",
        label: "Auto-Freigabe vs. Eskalation",
        event: "access_request.created",
      },
      reuse: {
        num: "02",
        label: "Wiederverwenden statt kopieren",
        event: "data_product.proposed",
      },
      quality: {
        num: "03",
        label: "Qualitäts- & Quellen-Triage",
        event: "governance.quality_failing · scan.failed",
      },
    },
    access: {
      ruleStrip:
        "Agenten: Access Request & Data Product Consent Reviewer · Bereich: Alles, was ich verwalte · Owner: Clara Bauer",
      safe: {
        badge: "AUTO-FREIGEGEBEN · 30 TAGE",
        requester: "Lukas Weber · /bi-analysts",
        request: "data-reader (maskiert) auf shop.public.customers",
        reason:
          "„Monatliches Kohorten-Dashboard nach Ländern für Q4; maskierte PII reichen aus.“",
        checks: [
          "email → personenbezogen · in DuckDB gehasht",
          "name → Restricted · für Analysten verborgen",
          "Laufzeit 30 Tage ≤ 90-Tage-Grenze",
        ],
        sqlHead: "Live-SQL-Ergebnis als Lukas (Engine-erzwungen):",
        sqlRows: [
          ["1", "e8c91a4f7b02c11d", "DE", "— verborgen"],
          ["2", "3f74b29e0a61d8e5", "DE", "— verborgen"],
        ],
        sqlCols: ["id", "email (gehasht)", "country", "name"],
        provenance: "Kanal: Agent · Clara Bauer · über Access Request Reviewer",
      },
      risky: {
        badge: "AN DATA OWNER ESKALIERT",
        requester: "Nina Keller · /finance",
        request: "data-reader-unmasked · 180 Tage auf shop.public.customers",
        reason:
          "„Benötige vollständige Rohdaten für einen Ad-hoc-Tabellenexport.“",
        checks: [
          "Klartext-PII angefragt (> 90 Tage)",
          "Tabelle enthält Restricted-Spalte (name)",
          "Keine Compliance-Begründung angegeben",
        ],
        reviewTitle: "Dashboard → Wartet auf Sie · HOCH",
        reviewBody:
          "Bleibt OFFEN. Empfehlung: Ablehnen oder auf maskierten 30-Tage-Zugriff verweisen.",
        actions: ["Freigeben", "Ablehnen", "Verwerfen"],
      },
    },
    reuse: {
      ruleStrip:
        "Agent: Data Product Proposal Triage · Prüfen vor Erstellen",
      incomingLabel: "VORGESCHLAGENES DATENPRODUKT",
      incomingTitle: "EU-Kundenverzeichnis & Länderverteilung für BI",
      incomingMeta:
        "Vorgeschlagen von Lukas Weber · Noch kein Team",
      incomingCols: ["shop.public.customers.id", "email (maskiert)", "country"],
      scanLabel: "PRÜFEN VOR ERSTELLEN · list_data_products()",
      matchBadge: "ZERTIFIZIERTER TREFFER",
      matchName: "products.customers_eu.metrics",
      matchMeta:
        "Zero-Copy Live-SQL-View · Vererbte Untergrenze: email gehasht · name ausgeschlossen",
      matchAudience: "Bereits für /bi-analysts freigegeben (data-reader)",
      outcomeTitle: "Duplikat verhindert: Wiederverwendung empfohlen",
      outcomeBody:
        "Statt einer 6. Kopie von customers legt der Agent dem Team einen Hinweis ins Dashboard, dass products.customers_eu.metrics den Vorschlag bereits abdeckt.",
      auditStrip:
        "Kanal: Agent · flag_for_human_review · 0 doppelte Tabellen erzeugt",
    },
    quality: {
      ruleStrip:
        "Agenten: Data Quality Watchdog + Failed Scan Auto-Fixer · 0 Schreibzugriffe auf Quellen",
      odcsLabel: "ODCS-QUALITÄTSVERSTOSS · 1-QUERY-CHECK",
      odcsTitle: "Ländercode muss AT sein (eu_country_only_at)",
      odcsStat: "4.389 ungültige Zeilen · Schwellwert 0 · Schwere HOCH",
      lineageLabel: "AUSWIRKUNG · list_data_product_uses()",
      impacted: "products.customers_eu.metrics",
      impactedNote:
        "Liest shop.public.customers ungefiltert · im Prüfbericht als beeinträchtigt markiert",
      reviewLabel: "Dashboard → Wartet auf Sie · Reversibler Vorschlag",
      reviewBody:
        "Quell-Scan lief sauber durch — Dateninhalt statt Pipeline-Ausfall. Vertrag prüfen oder Input des Datenprodukts vorübergehend sperren. Keine Quelltabellen verändert.",
      scanLabel: "FAILED SCAN AUTO-FIXER · scan.failed",
      scanSteps: [
        "1. Run-Logs gelesen: Lab · Broken ERP Timeout auf Port 5439",
        "2. Classifyre-Quellenkonfig korrigiert: Port 5439 → 5432",
        "3. test_source_connection: OK → Wiederherstellungs-Scan gestartet",
      ],
      boundaryBadge:
        "HARTE GRENZE · SCHREIBT NIEMALS IN QUELLDATENBANKEN ZURÜCK",
    },
  },
} as const;

export function AgentsDemo({
  locale,
  caption,
}: {
  locale: Locale;
  caption?: string;
}) {
  const l = L[locale];
  const [activeTab, setActiveTab] = React.useState<WorkflowTab>("access");
  const timeline = useTimeline(2400, 12000);
  const { t, replay } = timeline;

  const selectTab = (tab: WorkflowTab) => {
    setActiveTab(tab);
    replay();
  };

  const reveal1 = step(t, 120, 320);
  const reveal2 = step(t, 650, 360);
  const reveal3 = step(t, 1250, 380);

  return (
    <DemoFrame
      timeline={timeline}
      locale={locale}
      title={l.frameTitle}
      caption={caption}
    >
      <div className="space-y-4">
        {/* Interactive 3-Workflow Tab Bar */}
        <div
          role="tablist"
          aria-label="Automated governance workflows"
          className="grid gap-2 sm:grid-cols-3"
        >
          {TABS.map((tab) => {
            const meta = l.tabs[tab];
            const selected = activeTab === tab;
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => selectTab(tab)}
                className={cn(
                  "flex flex-col items-start border-2 px-3 py-2 text-left transition-all",
                  selected
                    ? "border-[#0a0a0a] bg-[#0a0a0a] text-white shadow-xs"
                    : "border-[#0a0a0a]/25 bg-[#f7f7f5] text-[#0a0a0a] hover:border-[#0a0a0a]",
                )}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span
                    className={cn(
                      "font-mono text-[10px] font-bold uppercase tracking-[0.14em]",
                      selected ? "text-accent" : "text-[#0a0a0a]/60",
                    )}
                  >
                    {meta.num}
                  </span>
                  <span
                    className={cn(
                      "truncate font-mono text-[9.5px]",
                      selected ? "text-white/65" : "text-[#0a0a0a]/60",
                    )}
                  >
                    {meta.event}
                  </span>
                </div>
                <span className="mt-1 font-sans text-xs font-bold leading-snug sm:text-[13px]">
                  {meta.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* WORKFLOW 1: Auto-approve vs. Escalate */}
        {activeTab === "access" && (
          <div className="space-y-3">
            <div className="border border-[#0a0a0a]/20 bg-[#f6f6f4] px-3 py-1.5 font-mono text-[10.5px] text-[#0a0a0a]/75">
              {l.access.ruleStrip}
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              {/* Safe Masked Card */}
              <div
                className="flex flex-col justify-between rounded-md border border-[#15803d]/40 bg-[#f0fdf4] p-3.5 shadow-xs"
                style={{ opacity: Math.max(0.25, reveal1) }}
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="inline-flex items-center gap-1 bg-[#15803d] px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-[0.1em] text-white">
                      <CheckCircle2 className="size-3" />
                      {l.access.safe.badge}
                    </span>
                    <span className="font-mono text-[10px] text-[#14532d]">
                      {l.access.safe.requester}
                    </span>
                  </div>
                  <p className="mt-2 font-mono text-[11px] font-bold text-[#0a0a0a]">
                    {l.access.safe.request}
                  </p>
                  <p className="mt-1 text-xs italic leading-5 text-[#262626]">
                    {l.access.safe.reason}
                  </p>
                  <ul
                    className="mt-2.5 space-y-1 border-t border-[#15803d]/25 pt-2"
                    style={{ opacity: Math.max(0.25, reveal2) }}
                  >
                    {l.access.safe.checks.map((c) => (
                      <li
                        key={c}
                        className="flex items-center gap-1.5 font-mono text-[10.5px] text-[#14532d]"
                      >
                        <ShieldCheck className="size-3 shrink-0" />
                        <span>{c}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Live SQL result preview */}
                <div
                  className="mt-3 border border-[#0a0a0a]/25 bg-white p-2"
                  style={{ opacity: Math.max(0.25, reveal3) }}
                >
                  <div className="font-mono text-[9.5px] font-bold uppercase tracking-[0.08em] text-[#0a0a0a]/60">
                    {l.access.safe.sqlHead}
                  </div>
                  <div className="mt-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    <table className="w-full border-collapse font-mono text-[10px]">
                      <thead>
                        <tr className="border-b border-[#0a0a0a]/15 text-left text-[#525252]">
                          {l.access.safe.sqlCols.map((col) => (
                            <th key={col} className="py-0.5 pr-2 font-semibold">
                              {col}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {l.access.safe.sqlRows.map((row) => (
                          <tr
                            key={row[0]}
                            className="border-b border-[#0a0a0a]/10 last:border-0"
                          >
                            <td className="py-0.5 pr-2 text-[#0a0a0a]">
                              {row[0]}
                            </td>
                            <td className="py-0.5 pr-2 font-semibold text-[#15803d]">
                              {row[1]}
                            </td>
                            <td className="py-0.5 pr-2 text-[#0a0a0a]">
                              {row[2]}
                            </td>
                            <td className="py-0.5 text-[#737373]">{row[3]}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* Risky Unmasked Card */}
              <div
                className="flex flex-col justify-between rounded-md border border-[#b45309]/40 bg-[#fffbeb] p-3.5 shadow-xs"
                style={{ opacity: Math.max(0.25, reveal1) }}
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="inline-flex items-center gap-1 bg-[#b45309] px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-[0.1em] text-white">
                      <AlertTriangle className="size-3" />
                      {l.access.risky.badge}
                    </span>
                    <span className="font-mono text-[10px] text-[#78350f]">
                      {l.access.risky.requester}
                    </span>
                  </div>
                  <p className="mt-2 font-mono text-[11px] font-bold text-[#0a0a0a]">
                    {l.access.risky.request}
                  </p>
                  <p className="mt-1 text-xs italic leading-5 text-[#262626]">
                    {l.access.risky.reason}
                  </p>
                  <ul
                    className="mt-2.5 space-y-1 border-t border-[#b45309]/25 pt-2"
                    style={{ opacity: Math.max(0.25, reveal2) }}
                  >
                    {l.access.risky.checks.map((c) => (
                      <li
                        key={c}
                        className="flex items-center gap-1.5 font-mono text-[10.5px] text-[#78350f]"
                      >
                        <Lock className="size-3 shrink-0" />
                        <span>{c}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Human review card */}
                <div
                  className="mt-3 border-2 border-[#0a0a0a] bg-white p-2.5"
                  style={{ opacity: Math.max(0.25, reveal3) }}
                >
                  <div className="font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-[#b45309]">
                    {l.access.risky.reviewTitle}
                  </div>
                  <p className="mt-1 text-[11.5px] leading-5 text-[#171717]">
                    {l.access.risky.reviewBody}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {l.access.risky.actions.map((act, i) => (
                      <span
                        key={act}
                        className={cn(
                          "border px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase",
                          i === 1
                            ? "border-[#0a0a0a] bg-[#0a0a0a] text-accent"
                            : "border-[#0a0a0a]/35 bg-[#f7f7f5] text-[#0a0a0a]",
                        )}
                      >
                        {act}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0a0a0a] px-3 py-1.5 font-mono text-[10px] text-white">
              <span className="text-accent">{l.access.safe.provenance}</span>
              <span className="text-white/65">Settings → Activity</span>
            </div>
          </div>
        )}

        {/* WORKFLOW 2: Search-Before-Create */}
        {activeTab === "reuse" && (
          <div className="space-y-3">
            <div className="border border-[#0a0a0a]/20 bg-[#f6f6f4] px-3 py-1.5 font-mono text-[10.5px] text-[#0a0a0a]/75">
              {l.reuse.ruleStrip}
            </div>

            <div className="grid gap-3 md:grid-cols-12">
              {/* Incoming request */}
              <div
                className="rounded-md border border-[#0a0a0a]/20 bg-white p-3.5 shadow-xs md:col-span-5"
                style={{ opacity: Math.max(0.25, reveal1) }}
              >
                <div className="font-mono text-[9.5px] font-bold uppercase tracking-[0.14em] text-[#525252]">
                  {l.reuse.incomingLabel}
                </div>
                <p className="mt-1.5 font-sans text-sm font-bold text-[#0a0a0a]">
                  {l.reuse.incomingTitle}
                </p>
                <p className="mt-1 font-mono text-[10px] text-[#525252]">
                  {l.reuse.incomingMeta}
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {l.reuse.incomingCols.map((col) => (
                    <span
                      key={col}
                      className="border border-[#0a0a0a]/30 bg-[#f7f7f5] px-2 py-0.5 font-mono text-[10px] text-[#0a0a0a]"
                    >
                      {col}
                    </span>
                  ))}
                </div>
              </div>

              {/* Match found */}
              <div
                className="rounded-md border border-[#15803d]/40 bg-[#f0fdf4] p-3.5 shadow-xs md:col-span-7"
                style={{ opacity: Math.max(0.25, reveal2) }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[9.5px] font-bold uppercase tracking-[0.12em] text-[#14532d]">
                    {l.reuse.scanLabel}
                  </span>
                  <span className="inline-flex items-center gap-1 bg-[#15803d] px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase text-white">
                    <Layers className="size-3" />
                    {l.reuse.matchBadge}
                  </span>
                </div>
                <p className="mt-2 font-mono text-sm font-bold text-[#0a0a0a]">
                  {l.reuse.matchName}
                </p>
                <p className="mt-1 text-xs leading-5 text-[#14532d]">
                  {l.reuse.matchMeta}
                </p>
                <p className="mt-1 font-mono text-[10.5px] font-semibold text-[#0a0a0a]">
                  ✓ {l.reuse.matchAudience}
                </p>
              </div>
            </div>

            {/* Outcome strip */}
            <div
              className="border-2 border-[#0a0a0a] bg-accent/25 p-3.5"
              style={{ opacity: Math.max(0.25, reveal3) }}
            >
              <div className="font-sans text-xs font-bold text-[#0a0a0a] sm:text-sm">
                {l.reuse.outcomeTitle}
              </div>
              <p className="mt-1 text-xs leading-5 text-[#262626]">
                {l.reuse.outcomeBody}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0a0a0a] px-3 py-1.5 font-mono text-[10px] text-white">
              <span className="text-accent">{l.reuse.auditStrip}</span>
              <span className="text-white/65">
                {locale === "de"
                  ? "Gesteuerte Data Products"
                  : "Governed Data Products"}
              </span>
            </div>
          </div>
        )}

        {/* WORKFLOW 3: Quality & Source Triage */}
        {activeTab === "quality" && (
          <div className="space-y-3">
            <div className="border border-[#0a0a0a]/20 bg-[#f6f6f4] px-3 py-1.5 font-mono text-[10.5px] text-[#0a0a0a]/75">
              {l.quality.ruleStrip}
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              {/* ODCS failure + downstream impact */}
              <div
                className="flex flex-col justify-between rounded-md border border-[#b45309]/40 bg-[#fffbeb] p-3.5 shadow-xs"
                style={{ opacity: Math.max(0.25, reveal1) }}
              >
                <div>
                  <div className="flex items-center gap-1.5 font-mono text-[9.5px] font-bold uppercase tracking-[0.12em] text-[#b45309]">
                    <AlertTriangle className="size-3.5" />
                    {l.quality.odcsLabel}
                  </div>
                  <p className="mt-1.5 font-sans text-sm font-bold text-[#0a0a0a]">
                    {l.quality.odcsTitle}
                  </p>
                  <p className="mt-0.5 font-mono text-[10.5px] font-semibold text-[#92400e]">
                    {l.quality.odcsStat}
                  </p>

                  <div
                    className="mt-3 border border-[#0a0a0a]/25 bg-white p-2.5"
                    style={{ opacity: Math.max(0.25, reveal2) }}
                  >
                    <div className="flex items-center gap-1 font-mono text-[9.5px] font-bold uppercase text-[#0a0a0a]/65">
                      <GitBranch className="size-3" />
                      {l.quality.lineageLabel}
                    </div>
                    <p className="mt-1 font-mono text-[11px] font-bold text-[#0a0a0a]">
                      → {l.quality.impacted}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-4 text-[#525252]">
                      {l.quality.impactedNote}
                    </p>
                  </div>
                </div>

                <div
                  className="mt-3 border-t border-[#b45309]/25 pt-2"
                  style={{ opacity: Math.max(0.25, reveal3) }}
                >
                  <div className="font-mono text-[9.5px] font-bold uppercase text-[#b45309]">
                    {l.quality.reviewLabel}
                  </div>
                  <p className="mt-1 text-[11.5px] leading-5 text-[#262626]">
                    {l.quality.reviewBody}
                  </p>
                </div>
              </div>

              {/* Failed scan recovery + zero source write boundary */}
              <div className="flex flex-col justify-between gap-3">
                <div
                  className="rounded-md border border-[#0a0a0a]/20 bg-white p-3.5 shadow-xs"
                  style={{ opacity: Math.max(0.25, reveal2) }}
                >
                  <div className="flex items-center gap-1.5 font-mono text-[9.5px] font-bold uppercase tracking-[0.12em] text-[#0a0a0a]">
                    <Wrench className="size-3.5" />
                    {l.quality.scanLabel}
                  </div>
                  <ol className="mt-2.5 space-y-2">
                    {l.quality.scanSteps.map((s) => (
                      <li
                        key={s}
                        className="border-l-2 border-accent pl-2.5 font-mono text-[10.5px] leading-5 text-[#171717]"
                      >
                        {s}
                      </li>
                    ))}
                  </ol>
                </div>

                <div
                  className="flex items-center gap-2.5 rounded-md border border-[#0a0a0a]/30 bg-accent p-3 shadow-xs"
                  style={{ opacity: Math.max(0.25, reveal3) }}
                >
                  <Database className="size-4 shrink-0 text-[#0a0a0a]" />
                  <span className="font-mono text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#0a0a0a]">
                    {l.quality.boundaryBadge}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </DemoFrame>
  );
}
