import type { Locale } from "@site/src/lib/locale";
import { docs } from "@site/src/lib/site";
import {
  Marker,
  SectionHead,
  SectionShell,
} from "@site/src/components/page-kit";
import { Reveal } from "@site/src/components/reveal";

/**
 * End-to-end platform pillars on the About page — aligned with the homepage
 * governance flow (Integrate & Detect → Group Access → Multi-Level Masking →
 * SQL & BI → Data Products → Audit & Quality).
 */

type Pillar = {
  marker: string;
  title: string;
  body: string;
  href: string;
  hrefLabel: string;
};

const COPY: Record<
  Locale,
  { marker: string; title: string; lede: string; pillars: readonly Pillar[] }
> = {
  en: {
    marker: "What Classifyre does",
    title: "End-to-end data governance on your own infrastructure",
    lede: "Six connected capabilities that integrate with the systems and tools you already operate.",
    pillars: [
      {
        marker: "01 · Connect & detect",
        title: "40+ sources and flexible detectors",
        body: "Connect databases, Iceberg, Delta, Parquet, object storage, and collaboration platforms — or plug in custom sources. Detect personal data, secrets, and business-specific signals with regex, Python rules, local CPU AI extraction models, or private LLMs.",
        href: docs.detectors,
        hrefLabel: "Explore detectors",
      },
      {
        marker: "02 · Group access",
        title: "Permissions driven by your directory",
        body: "Integrate Entra ID, Active Directory, Okta, or any OIDC/SAML directory. Grants apply to groups with optional expiration dates, owner-approved access requests, and row-level filters per department or region.",
        href: docs.whoMayQuery,
        hrefLabel: "How access control works",
      },
      {
        marker: "03 · Multi-level masking",
        title: "Column and row protection per group",
        body: "Mask sensitive columns as redacted, last-four, deterministic hashed pseudonymisation, empty, or hidden, and hard-block Restricted fields — enforced inside the query engine on both source tables and Data Products. Admins do not get unmasked values by default.",
        href: docs.masking,
        hrefLabel: "How masking works",
      },
      {
        marker: "04 · SQL, BI & MCP access",
        title: "Power BI, Excel, Tableau, ODBC & AI agents",
        body: "Expose governed tables and Data Products over a PostgreSQL-compatible TLS endpoint with personal, expiring connections — plus MCP context contracts for Claude, ChatGPT, and Copilot without shared passwords.",
        href: docs.sqlConnections,
        hrefLabel: "SQL & BI connections",
      },
      {
        marker: "05 · Governed Data Products",
        title: "Live query & external pipeline Data Products",
        body: "Propose, claim, and publish Data Products from live cross-source SQL or dbt, Databricks, and Spark tables — with time-bound owner sign-off, unbreakable mask floors, zero-downtime v2 versioning, and Bitol ODPS v1.1 + ODCS v3.2.",
        href: "/data-products/",
        hrefLabel: "Explore Data Products",
      },
      {
        marker: "06 · Trust, audit & contracts",
        title: "Self-policing Certification & open contracts",
        body: "Every table read with SQL, export, permission change, and owner approval is logged with user and tool. Named owners, scheduled quality checks, self-suspending Certified badges, and Bitol ODCS v3.2 + ODPS v1.1 contracts keep audits straightforward.",
        href: docs.governance,
        hrefLabel: "Governance & audit",
      },
    ],
  },
  de: {
    marker: "Was Classifyre leistet",
    title: "Durchgängige Data Governance auf Ihrer eigenen Infrastruktur",
    lede: "Sechs nahtlos verbundene Bausteine, die sich in Ihre bestehenden Systeme und Werkzeuge einfügen.",
    pillars: [
      {
        marker: "01 · Verbinden & erkennen",
        title: "40+ Quellen und flexible Detektoren",
        body: "Verbinden Sie Datenbanken, Iceberg, Delta, Parquet, Object Storage und Fachsysteme – oder eigene Konnektoren. Erkennen Sie PII, Secrets und Geschäftsregeln per Regex, Python, lokalen CPU-KI-Modellen oder privaten LLMs.",
        href: docs.detectors,
        hrefLabel: "Detektoren ansehen",
      },
      {
        marker: "02 · Gruppenrechte",
        title: "Berechtigungen direkt aus Ihrem Verzeichnis",
        body: "Integrieren Sie Entra ID, Active Directory, Okta oder OIDC/SAML. Freigaben gelten für Gruppen mit optionalem Ablaufdatum, Freigabe durch Data Owner und Zeilenfiltern je Abteilung oder Region.",
        href: docs.whoMayQuery,
        hrefLabel: "Zugriffssteuerung ansehen",
      },
      {
        marker: "03 · Mehrstufige Maskierung",
        title: "Spalten- und Zeilenschutz je Gruppe",
        body: "Maskieren Sie sensible Spalten geschwärzt, mit den letzten vier Stellen, als deterministisch gehashte Pseudonymisierung, leer oder verborgen – direkt in der Abfrage auf Quelltabellen und Datenprodukten.",
        href: docs.masking,
        hrefLabel: "Maskierung verstehen",
      },
      {
        marker: "04 · SQL & BI-Zugriff",
        title: "Power BI, Excel, Tableau und ODBC",
        body: "Stellen Sie verwaltete Daten über einen PostgreSQL-kompatiblen Endpunkt mit persönlichen, befristeten TLS-Verbindungen bereit – für SQL, Power BI, Excel und KI-Agenten via MCP ohne geteilte Passwörter.",
        href: docs.sqlConnections,
        hrefLabel: "SQL- & BI-Verbindungen",
      },
      {
        marker: "05 · Gesteuerte Data Products",
        title: "Live-Abfrage- & externe Pipeline-Data-Products",
        body: "Schlagen Sie Data Products vor, bauen Sie sie per Live-Abfrage oder binden Sie dbt-, Databricks- und Spark-Tabellen an – mit befristeter Owner-Freigabe, unabschwächbaren Masken, sicherem v2-Versioning und Bitol ODPS v1.1 + ODCS v3.2.",
        href: "/de/data-products/",
        hrefLabel: "Data Products entdecken",
      },
      {
        marker: "06 · Vertrauen, Audit & Verträge",
        title: "Live-Zertifizierung & offene Verträge",
        body: "Jeder Tabellenlesezugriff per SQL, Export, jede Freigabe und Änderung wird mit Person und Werkzeug protokolliert. Klare Verantwortlichkeiten, geplante Qualitätsprüfungen, sich selbst prüfende Siegel und Bitol ODCS v3.2 + ODPS v1.1 erleichtern jedes Audit.",
        href: docs.governance,
        hrefLabel: "Governance & Audit",
      },
    ],
  },
};

export function AboutPillars({ locale }: { locale: Locale }) {
  const copy = COPY[locale];
  return (
    <section aria-labelledby="what-title">
      <SectionShell tone="plain">
        <div className="space-y-8">
          <SectionHead
            id="what-title"
            marker={copy.marker}
            title={copy.title}
            lede={copy.lede}
          />
          <ol className="grid gap-4 lg:grid-cols-2">
            {copy.pillars.map((pillar, index) => (
              <Reveal
                key={pillar.marker}
                as="li"
                delayMs={index * 60}
                className="h-full"
              >
                <div className="flex h-full flex-col items-start gap-3 rounded-xl border border-foreground/15 bg-card p-6 shadow-xs transition-colors hover:border-foreground/30 dark:border-white/12 dark:hover:border-white/25">
                  <Marker label={pillar.marker} />
                  <h3 className="font-sans text-lg font-bold leading-snug text-foreground">
                    {pillar.title}
                  </h3>
                  <p className="text-sm leading-6 text-muted-foreground">
                    {pillar.body}
                  </p>
                  <div className="mt-auto pt-2">
                    <a
                      href={pillar.href}
                      {...(pillar.href.startsWith("http")
                        ? { target: "_blank", rel: "noreferrer" }
                        : {})}
                      className="font-mono text-[11px] uppercase tracking-[0.12em] text-muted-foreground underline-offset-4 hover:text-accent-foreground hover:underline dark:hover:text-accent"
                    >
                      {pillar.hrefLabel} →
                    </a>
                  </div>
                </div>
              </Reveal>
            ))}
          </ol>
        </div>
      </SectionShell>
    </section>
  );
}
