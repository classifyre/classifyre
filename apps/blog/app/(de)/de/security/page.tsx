import type { Metadata } from "next";

import { Button } from "@workspace/ui/components";

import { FaqList } from "@/components/landing/faq";
import {
  DocsLink,
  Marker,
  PageHero,
  SectionHead,
  SectionShell,
} from "@/components/page-kit";
import { Reveal } from "@/components/reveal";
import {
  JsonLdScripts,
  generateBreadcrumbSchema,
  generateFaqSchema,
  siteOrigin,
} from "@/lib/seo";
import { contactEmail, docs, repoUrl } from "@/lib/site";

import "../../../landing.css";

const securityPolicyUrl = `${repoUrl}/blob/main/SECURITY.md`;

export const metadata: Metadata = {
  title: "Sicherheit – Wie Classifyre Ihre Daten schützt",
  description:
    "Wie selbst gehostetes Classifyre Ihre Daten schützt, was es auf Ihrer Infrastruktur speichert, wie Maskierung, Zeilenfilter, Offboarding und SQL-Leseprotokolle funktionieren – und was es nicht tut.",
  alternates: {
    canonical: "/de/security/",
    languages: {
      en: "/security/",
      de: "/de/security/",
      "x-default": "/security/",
    },
  },
  openGraph: {
    title: "Wie Classifyre Ihre Daten schützt – und was es nicht tut",
    description:
      "Klare Sicherheitsübersicht für Prüfungen: selbst gehostetes Apache-2.0-Deployment, gespeicherte Daten, Maskierung & Zeilenfilter, Offboarding-Fristen, SQL-Leseprotokoll, Schwachstellenmeldungen und Zertifizierungsstand.",
    type: "website",
    locale: "de_DE",
  },
};

const architectureCards: readonly {
  marker: string;
  title: string;
  body: string;
  href: string;
  label: string;
  external?: boolean;
}[] = [
  {
    marker: "Wo es läuft",
    title: "Selbst gehostet auf Ihrer eigenen Infrastruktur",
    body: "Classifyre ist zu 100 % Open Source unter Apache-2.0 – ohne Enterprise-Edition und niemals Multi-Tenant-SaaS. Betreiben Sie es lokal mit Docker (classifyre/all-in-one, mindestens 4 GB RAM) oder produktiv auf Kubernetes (1.28+) und OpenShift (4.15+) über das OCI-Helm-Chart. Prüfer können jede Zeile Quellcode einsehen.",
    href: docs.deployment,
    label: "Deployment-Dokumentation",
    external: true,
  },
  {
    marker: "Was gespeichert wird",
    title: "Scan-Befunde & 24-Stunden-Abfrageergebnisse auf Ihrer Infrastruktur",
    body: "Abfragen lesen Tabellen direkt an der Quelle ohne Kopien, jeweils in einem kurzlebigen DuckDB-Worker. Classifyre speichert jedoch Scan-Befunde (die gefundene Werte enthalten können) sowie Abfrageergebnisse (die nach 24 Stunden ablaufen) auf Ihrer eigenen Infrastruktur – gehen Sie nicht davon aus, dass keinerlei Kundendaten gespeichert werden.",
    href: docs.dataQuery,
    label: "So funktionieren Abfragen",
    external: true,
  },
  {
    marker: "Was protokolliert wird",
    title: "Jeder Tabellenlesezugriff per SQL – nicht jeder Zugriff",
    body: "Jeder Tabellenlesezugriff per SQL (Workbench-Abfragen, Exporte, Power-BI-/Excel-/ODBC-Verbindungen, Shared Datasets und MCP-KI-Agenten) wird mit Person und Werkzeug protokolliert, ebenso Workspace- und Mandanten-Admin-Änderungen. Metadaten- und Katalogaufrufe werden im Leseprotokoll nicht erfasst.",
    href: docs.access,
    label: "Zugriffs- & Audit-Doku",
    external: true,
  },
  {
    marker: "Externe KI-Dienste",
    title: "Optional – gesendete Daten verlassen Ihre Umgebung",
    body: "Fertige PII-/Secret-Pakete, Regex, Python und lokale CPU-Modelle (GLiNER2) laufen direkt auf Ihrer Infrastruktur. Externe LLM- oder KI-Anbieter sind vollständig optional: Wenn Sie einen anbinden, verlassen die dorthin gesendeten Daten Ihre Umgebung.",
    href: docs.aiProviders,
    label: "KI-Anbieter-Konfiguration",
    external: true,
  },
];

const accessRules: readonly {
  marker: string;
  title: string;
  body: string;
}[] = [
  {
    marker: "Verzeichnisgruppen",
    title: "Berechtigungen folgen Ihrem Identity Provider",
    body: "Verbinden Sie Entra ID, Active Directory, Okta, Keycloak oder OIDC/SAML. Freigaben gelten für Gruppen auf Workspace-, Quellen- oder Tabellenebene, und Klartext-Freigaben lassen sich befristen.",
  },
  {
    marker: "5 Spaltenmaskierungs-Modi",
    title: "Wirksam für die gesamte Abfrage, nicht nur die Ausgabe",
    body: "Personenbezogene und sensible Spalten sind standardmäßig maskiert – geschwärzt (****), letzte vier Stellen (••••1234), deterministischer Workspace-Hash (16 Hex-Zeichen für Joins und Distinct-Zählungen), NULL oder Entfernen von Kennungen aus Freitext – und Secrets sind ausgeblendet. Masken gelten in WHERE, JOIN und GROUP BY; Bedingungen auf maskierten Spalten werden nie an die Quelle gesendet.",
  },
  {
    marker: "Fail-Closed-Zeilenfilter",
    title: "Durchgesetzt in SQL, BI-Tools, Exporten und MCP",
    body: "Zeilenfilter greifen vor jedem WHERE, JOIN oder GROUP BY in der Abfrage-Seite, Daten-Tabs, Exporten, PostgreSQL-kompatiblen TLS-SQL-Verbindungen und MCP-KI-Agenten. Direkte Datei-/URL-Zugriffe (read_csv, s3://…) und Tabellenfunktionen sind gesperrt.",
  },
  {
    marker: "Restricted-Spalten",
    title: "Selbst vor Klartext-Lesern verborgen",
    body: "Als Restricted markierte Spalten bleiben selbst für Personen mit der Rolle „Data reader, unmasked“ ausgeblendet. Nur Eigentümer (Owner) und Stewards der Tabelle oder ihrer Quelle sehen sie.",
  },
  {
    marker: "Shared Datasets mit Untergrenze",
    title: "Vererbte Masken lassen sich nicht abschwächen",
    body: "Ein Shared Dataset ist eine gespeicherte Live-SQL-Abfrage, keine Kopie. Es erbt Klassifizierungen, Masken und Zeilenfilter der Quelltabellen als strikte Untergrenze – niemand, nicht einmal ein Mandanten-Admin, kann eine Spalte weniger streng anzeigen. Eigentümer der Quelltabellen werden benachrichtigt und können das Shared Dataset jederzeit sperren.",
  },
  {
    marker: "KI-Agenten über MCP",
    title: "Nur mit Token einer angemeldeten Person",
    body: "Liest ein KI-Agent Zeilen per MCP mit Ihrem Token, sieht er niemals mehr als Sie selbst. Agenten besitzen keine eigene Identität, und eigenständige Autopilot-Läufe lesen keine Tabellenzeilen.",
  },
];

const offboardingRows: readonly {
  action: string;
  effect: string;
  window: string;
}[] = [
  {
    action: "Konto im Identity-Server deaktivieren",
    effect:
      "Stoppt aktive SQL-Verbindungen (Power BI, Excel, ODBC) sowie MCP-Tokens.",
    window: "Innerhalb einer Minute",
  },
  {
    action: "Person nur im Firmenverzeichnis entfernen",
    effect:
      "Beendet aktive SQL-Verbindungen nicht sofort. Verbindungen enden automatisch, auch wenn sich die Person nie wieder anmeldet.",
    window:
      "Spätestens 30 Tage nach der letzten Verzeichnis-Anmeldung (anpassbar)",
  },
];

const boundaries: readonly {
  title: string;
  detail: string;
}[] = [
  {
    title: "Noch keine SOC-2- oder ISO-27001-Zertifizierung",
    detail:
      "Classifyre besitzt derzeit keinen SOC-2-Bericht und kein ISO-27001-Zertifikat. Da die Software selbst gehostetes Apache-2.0 Open Source ohne Multi-Tenant-SaaS ist, können Sicherheitsteams Quellcode und Container-Images direkt in ihrer eigenen Umgebung prüfen.",
  },
  {
    title: "Tabellen-Owner und Stewards sehen Originalwerte",
    detail:
      "Workspace-Admins sehen standardmäßig keine Klartext-Werte, und Klartext-Freigaben lassen sich befristen – Eigentümer (Owner) und Stewards einer Tabelle oder Quelle sehen jedoch Originalwerte einschließlich Restricted-Spalten.",
  },
  {
    title: "Direkte DB-, Storage- und CRM-Logins müssen entzogen werden",
    detail:
      "Classifyre steuert ausschließlich Abfragen, die über Classifyre laufen. Entziehen Sie direkte Analysten- und Sammel-BI-Logins auf Datenbanken und Storage; außerdem verändern Classifyre-Regeln nicht, was Nutzer direkt in Salesforce oder anderen CRMs sehen.",
  },
  {
    title: "Nicht jeder Lesezugriff wird geloggt – nur SQL-Tabellenlesezugriffe",
    detail:
      "Das Leseprotokoll erfasst jeden Tabellenlesezugriff per SQL (Abfragen, Exporte, SQL-Verbindungen, Shared Datasets und MCP-Zeilenabfragen) sowie Admin- und Regeländerungen. Metadaten- und Katalogansichten werden im Leseprotokoll nicht protokolliert.",
  },
  {
    title: "Erster Scan bei neu entdeckten Skipped-Assets",
    detail:
      "Neu entdeckte Skipped-Assets sind bereits vor ihrem ersten Inhalts-Scan abfragbar; befundgesteuerte Spaltenmasken greifen nach dem Scan, während Steward- und explizite Spaltenregeln sofort wirken.",
  },
  {
    title: "Eigenbetrieb beseitigt Infrastruktursrisiken nicht automatisch",
    detail:
      "Der Betrieb im eigenen Cluster hält Quell-Zugangsdaten aus fremden SaaS-Diensten heraus, doch die Absicherung von Hosts, Netzgrenzen, TLS-Zertifikaten sowie Kubernetes- und Datenbankzugriffen bleibt Aufgabe Ihres Betriebsteams.",
  },
];

const securityFaq: readonly { q: string; a: string }[] = [
  {
    q: "Speichert Classifyre Kundendaten?",
    a: "Ja, auf Ihrer eigenen Infrastruktur. Classifyre liest Tabellen ohne Vollkopie direkt an der Quelle, speichert aber Scan-Befunde (die erkannte Werte enthalten können) sowie Abfrageergebnisse (die nach 24 Stunden ablaufen) in Datenbank und Storage Ihrer Installation. Gehen Sie niemals davon aus, dass keinerlei Kundendaten gespeichert werden.",
  },
  {
    q: "Wie schnell endet der Zugriff, wenn jemand das Unternehmen verlässt?",
    a: "Das hängt davon ab, wo das Konto gesperrt wird. Das Deaktivieren im Identity-Server stoppt SQL-Verbindungen und MCP-Tokens innerhalb einer Minute. Das bloße Entfernen im Firmenverzeichnis beendet aktive SQL-Verbindungen nicht sofort – sie enden spätestens 30 Tage (anpassbar) nach der letzten Verzeichnis-Anmeldung, selbst ohne erneuten Login.",
  },
  {
    q: "Verfügt Classifyre über eine SOC-2- oder ISO-27001-Zertifizierung?",
    a: "Nein. Classifyre besitzt derzeit weder eine SOC-2- noch eine ISO-27001-Zertifizierung. Classifyre ist selbst gehostete Apache-2.0-Open-Source-Software (niemals Multi-Tenant-SaaS), sodass Ihr Sicherheitsteam den gesamten Quellcode prüfen und es in Ihrer eigenen zertifizierten Umgebung betreiben kann.",
  },
  {
    q: "Wird jeder einzelne Lesezugriff im Audit-Log gespeichert?",
    a: "Nein – im Leseprotokoll wird ausschließlich das Lesen von Tabellenzeilen per SQL erfasst (inkl. Abfragen, Exporten, SQL-Verbindungen wie Power BI und Excel, Shared Datasets und MCP-Zeilenabfragen) sowie Workspace- und Mandanten-Admin-Änderungen. Metadaten-Ansichten werden im Leseprotokoll nicht erfasst.",
  },
  {
    q: "Wie melde ich eine Sicherheitslücke?",
    a: "Bitte senden Sie eine E-Mail an contact@classifyre.com mit dem Betreff „Security“ statt ein öffentliches GitHub-Issue zu eröffnen. In der SECURITY.md im GitHub-Repository finden Sie unterstützte Versionen, die erwartete Rückmeldezeit (2 Werktage) und den Ablauf der koordinierten Offenlegung.",
  },
];

export default function SecurityPageDe() {
  const siteUrl = siteOrigin();

  return (
    <>
      <JsonLdScripts
        schemas={[
          generateBreadcrumbSchema(siteUrl, [
            { name: "Classifyre", path: "/de/" },
            { name: "Sicherheit", path: "/de/security/" },
          ]),
          {
            "@context": "https://schema.org",
            "@type": "WebPage",
            "@id": `${siteUrl}/de/security/#webpage`,
            url: `${siteUrl}/de/security/`,
            name: "Wie Classifyre Ihre Daten schützt – und was es nicht tut",
            description:
              "Sicherheitsarchitektur, gespeicherte Daten, Maskierung, Offboarding-Fristen, SQL-Leseprotokoll, Schwachstellenmeldungen und klare Grenzen von selbst gehostetem Classifyre.",
            inLanguage: "de",
          },
          generateFaqSchema(securityFaq),
        ]}
      />

      <main className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 sm:px-6 lg:px-8">
        <PageHero
          eyebrow="Sicherheit & Vertrauen"
          title={
            <>
              Wie Classifyre Ihre Daten schützt –{" "}
              <span className="inline-block bg-accent px-[0.12em] text-black">
                und was es nicht tut.
              </span>
            </>
          }
          lede={
            <>
              Klartext für CISOs, Datenschutzbeauftragte und Plattform-Prüfer:
              wo Classifyre läuft, was auf Ihrer Infrastruktur gespeichert wird,
              wie Zugriffe und Offboarding greifen, was protokolliert wird und
              wo die Grenzen liegen.
            </>
          }
          actions={
            <>
              <Button
                asChild
                size="lg"
                className="border-2 border-accent bg-accent font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-black hover:bg-accent/90"
              >
                <a href={securityPolicyUrl} target="_blank" rel="noreferrer">
                  SECURITY.md lesen
                </a>
              </Button>
              <Button
                asChild
                size="lg"
                variant="ghost"
                className="border-2 border-white/35 bg-white/10 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-white hover:border-accent hover:bg-white/15 hover:text-accent"
              >
                <a
                  href={`mailto:${contactEmail}?subject=${encodeURIComponent("Security")}`}
                >
                  Schwachstelle melden
                </a>
              </Button>
            </>
          }
          aside={
            <div className="flex flex-col gap-3">
              <div className="border-2 border-white/20 bg-white/[0.04] p-5">
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-white/50">
                  Betriebsmodell
                </p>
                <p className="mt-2 text-sm leading-6 text-white/85">
                  100 % Apache-2.0 · Selbst gehostet auf Ihrer Infrastruktur ·
                  Niemals Multi-Tenant-SaaS
                </p>
              </div>
              <div className="border-2 border-white/20 bg-white/[0.04] p-5">
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-white/50">
                  Zertifizierungen
                </p>
                <p className="mt-2 text-sm leading-6 text-white/85">
                  Noch keine SOC-2- oder ISO-27001-Zertifizierung. Der gesamte
                  Quellcode ist auf GitHub öffentlich prüfbar.
                </p>
              </div>
            </div>
          }
        />

        {/* ── Architektur, Speicherung, Protokollierung & externe KI ──── */}
        <section aria-labelledby="security-basics-title">
          <SectionShell tone="plain">
            <div className="space-y-8">
              <SectionHead
                id="security-basics-title"
                marker="01 · Architektur & gespeicherte Daten"
                title="Wo es läuft, was es speichert und was es protokolliert"
                lede="Ausschließlich verifiziertes Verhalten der selbst gehosteten Software – ohne pauschale Null-Daten-Versprechen."
              />
              <div className="grid gap-4 md:grid-cols-2">
                {architectureCards.map((item, index) => (
                  <Reveal
                    key={item.marker}
                    delayMs={index * 60}
                    className="h-full"
                  >
                    <div className="flex h-full flex-col items-start gap-3 border-2 border-border bg-background p-6 shadow-[6px_6px_0_var(--color-border)]">
                      <Marker label={item.marker} />
                      <h3 className="font-sans text-lg font-bold leading-snug text-foreground">
                        {item.title}
                      </h3>
                      <p className="text-sm leading-6 text-muted-foreground">
                        {item.body}
                      </p>
                      <a
                        href={item.href}
                        {...(item.external
                          ? { target: "_blank", rel: "noreferrer" }
                          : null)}
                        className="mt-auto pt-2 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-accent-ink hover:underline dark:text-accent"
                      >
                        {item.label} →
                      </a>
                    </div>
                  </Reveal>
                ))}
              </div>
            </div>
          </SectionShell>
        </section>

        {/* ── Wer sieht was ────────────────────────────────────────────── */}
        <section aria-labelledby="who-sees-what-title">
          <SectionShell tone="plain">
            <div className="space-y-8">
              <SectionHead
                id="who-sees-what-title"
                marker="02 · Zugriffssteuerung & Maskierung"
                title="Wer sieht was"
                lede="Verzeichnisgruppen, fünf Spaltenmaskierungs-Modi, Fail-Closed-Zeilenfilter, Restricted-Spalten und Shared Datasets mit verbindlicher Untergrenze."
              />
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {accessRules.map((rule, index) => (
                  <Reveal
                    key={rule.marker}
                    delayMs={index * 50}
                    className="h-full"
                  >
                    <div className="flex h-full flex-col items-start gap-3 border-2 border-border bg-background p-6">
                      <Marker label={rule.marker} />
                      <h3 className="font-sans text-base font-bold leading-snug text-foreground">
                        {rule.title}
                      </h3>
                      <p className="text-sm leading-6 text-muted-foreground">
                        {rule.body}
                      </p>
                    </div>
                  </Reveal>
                ))}
              </div>
            </div>
          </SectionShell>
        </section>

        {/* ── Offboarding-Fristen & Schwachstellenmeldung ──────────────── */}
        <section aria-labelledby="offboarding-title">
          <SectionShell tone="signal" fullWidth className="bg-black">
            <div className="mx-auto grid max-w-7xl gap-12 lg:grid-cols-12">
              <div className="space-y-6 lg:col-span-7">
                <div className="space-y-3">
                  <Marker label="03 · Offboarding" />
                  <h2
                    id="offboarding-title"
                    className="font-hero text-[clamp(2.1rem,4.6vw,3.4rem)] uppercase leading-[0.92] tracking-[0.01em] text-white"
                  >
                    Wenn jemand geht – zwei genaue Zeitfenster.
                  </h2>
                  <p className="max-w-2xl text-sm leading-6 text-white/75">
                    Wir versprechen keinen sofortigen Entzug bei reinen
                    Verzeichnisänderungen. Hier sehen Sie, welche Maßnahme
                    innerhalb einer Minute greift und welche die automatische
                    Obergrenze auslöst:
                  </p>
                </div>

                <div className="overflow-x-auto border-2 border-white/25">
                  <table className="w-full min-w-[30rem] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b-2 border-white/25 bg-white/[0.06]">
                        <th
                          scope="col"
                          className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white/70"
                        >
                          Maßnahme
                        </th>
                        <th
                          scope="col"
                          className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white/70"
                        >
                          Wirkung
                        </th>
                        <th
                          scope="col"
                          className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-accent"
                        >
                          Zeitfenster
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {offboardingRows.map((row) => (
                        <tr
                          key={row.action}
                          className="border-b border-white/15 last:border-b-0 align-top"
                        >
                          <td className="px-4 py-4 font-semibold text-white">
                            {row.action}
                          </td>
                          <td className="px-4 py-4 leading-6 text-white/75">
                            {row.effect}
                          </td>
                          <td className="px-4 py-4 font-mono text-xs font-bold text-accent">
                            {row.window}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <DocsLink href={docs.sqlConnections} tone="signal">
                  Doku zu SQL-Verbindungen &amp; Widerruf
                </DocsLink>
              </div>

              <div className="flex flex-col justify-between gap-6 border-2 border-white/25 bg-white/[0.04] p-6 sm:p-8 lg:col-span-5">
                <div className="space-y-4">
                  <Marker label="04 · Schwachstellen melden" />
                  <h3 className="font-sans text-xl font-bold text-white">
                    Sicherheitsthemen vertraulich melden
                  </h3>
                  <p className="text-sm leading-6 text-white/75">
                    Bitte eröffnen Sie für Sicherheitslücken kein öffentliches
                    GitHub-Issue. Senden Sie Details per E-Mail an unser
                    Engineering-Team mit{" "}
                    <strong className="text-white">„Security“</strong> im
                    Betreff. Wir bemühen uns um eine Rückmeldung innerhalb von{" "}
                    <strong className="text-white">2 Werktagen</strong> und
                    koordinieren Behebung und Release Notes verantwortungsvoll.
                  </p>
                  <p className="text-sm leading-6 text-white/75">
                    Vollständige Richtlinie, unterstützte Versionen und
                    Disclosure-Regeln stehen in{" "}
                    <a
                      href={securityPolicyUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-accent underline decoration-accent decoration-2 underline-offset-2 hover:text-white"
                    >
                      SECURITY.md
                    </a>
                    .
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 border-t border-white/15 pt-6">
                  <Button
                    asChild
                    size="lg"
                    className="border-2 border-accent bg-accent font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-black hover:bg-accent/90"
                  >
                    <a
                      href={`mailto:${contactEmail}?subject=${encodeURIComponent("Security")}`}
                    >
                      {contactEmail}
                    </a>
                  </Button>
                  <DocsLink href={securityPolicyUrl} tone="signal">
                    SECURITY.md auf GitHub
                  </DocsLink>
                </div>
              </div>
            </div>
          </SectionShell>
        </section>

        {/* ── Klare Grenzen & Zertifizierungsstand ────────────────────── */}
        <section aria-labelledby="boundaries-title">
          <SectionShell tone="plain">
            <div className="space-y-8">
              <SectionHead
                id="boundaries-title"
                marker="05 · Was Classifyre nicht tut"
                title="Klare Grenzen & Zertifizierungsstand"
                lede="Offen zu sagen, was Classifyre nicht abdeckt, spart Sicherheitsteams Stunden an Rückfragen."
              />
              <div className="grid gap-4 md:grid-cols-2">
                {boundaries.map((item, index) => (
                  <Reveal
                    key={item.title}
                    delayMs={index * 50}
                    className="h-full"
                  >
                    <div className="flex h-full flex-col gap-2.5 border-2 border-border bg-background p-6">
                      <h3 className="font-sans text-base font-bold leading-snug text-foreground">
                        {item.title}
                      </h3>
                      <p className="text-sm leading-6 text-muted-foreground">
                        {item.detail}
                      </p>
                    </div>
                  </Reveal>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-4 border-t-2 border-border pt-6 text-sm text-muted-foreground">
                <span>Fragen aus einer Sicherheits- oder DSB-Prüfung?</span>
                <a
                  href="/de/support/"
                  className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-accent-ink hover:underline dark:text-accent"
                >
                  Mit einem Entwickler sprechen →
                </a>
                <a
                  href="/de/privacy/"
                  className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-accent-ink hover:underline dark:text-accent"
                >
                  Datenschutz-Richtlinie der Website →
                </a>
              </div>
            </div>
          </SectionShell>
        </section>

        {/* ── Sicherheits-FAQ ──────────────────────────────────────────── */}
        <FaqList
          id="security-faq-title"
          mark="Sicherheits-FAQ"
          title="Häufige Fragen aus Sicherheitsprüfungen."
          items={securityFaq}
          locale="de"
        />
      </main>
    </>
  );
}
