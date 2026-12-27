import { Button } from "@workspace/ui/components/button";

import { AboutPillars } from "@site/src/components/about-pillars";
import {
  DocsLink,
  Marker,
  PageHero,
  SectionHead,
  SectionShell,
} from "@site/src/components/page-kit";
import { Reveal } from "@site/src/components/reveal";
import {
  JsonLdScripts,
  generateAboutPageSchema,
  generateBreadcrumbSchema,
  siteOrigin,
} from "@site/src/lib/seo";
import {
  contactEmail,
  docs,
  repoUrl,
  routes,
  showcaseUrlFor,
} from "@site/src/lib/site";
import { withLocalePrefix } from "@site/src/lib/locale";

function SubtleAustrianMark() {
  return (
    <span
      aria-hidden="true"
      className="inline-flex h-3.5 w-5 shrink-0 flex-col overflow-hidden border border-white/25"
    >
      <span className="h-1/3 w-full bg-[#ed2939]" />
      <span className="h-1/3 w-full bg-white" />
      <span className="h-1/3 w-full bg-[#ed2939]" />
    </span>
  );
}

const principles: readonly {
  marker: string;
  title: string;
  body: string;
  href?: string;
  hrefLabel?: string;
}[] = [
  {
    marker: "Integration först",
    title: "Fungerar med systemen du redan kör",
    body: "Behåll dina ETL-pipelines, databaser, Iceberg- och Delta-lakehouse, din katalogtjänst och dina BI-verktyg. Classifyre läggs ovanpå och tvingar inte fram en dyr plattformsmigrering.",
    href: "/sv/sources/",
    hrefLabel: "Se vilka källor som stöds",
  },
  {
    marker: "Datasuveränitet",
    title: "Allt stannar i din egen infrastruktur",
    body: "Classifyre är programvara på egna servrar, aldrig en SaaS-tjänst för flera kunder som du laddar upp data till. Kör det lokalt med Docker, på Kubernetes och OpenShift i eget datacenter eller i ditt eget moln, med ditt eget team eller din integratör som sköter driften.",
    href: docs.deployment,
    hrefLabel: "Arkitektur för driftsättning",
  },
  {
    marker: "Europeiska krav",
    title: "Integritet och säkerhet redan i standardläget",
    body: "Utvecklat i Österrike med GDPR, NIS2, DORA och EU:s AI-förordning i åtanke. Kolumner med personuppgifter maskeras som standard, administratörer får aldrig klartext automatiskt, varje tabell som läses med SQL loggas och valet av AI-modeller är helt och hållet ditt.",
    href: docs.aiProviders,
    hrefLabel: "Konfigurera AI och modeller",
  },
  {
    marker: "Öppet från grunden",
    title: "100 % Apache-2.0, inga låsta nivåer",
    body: "Granska varje rad kod, kontrollera hur maskering och åtkomststyrning fungerar och driftsätt hela plattformen själv utan licens per användare. Frågor om din miljö är alltid välkomna.",
    href: "/sv/support/",
    hrefLabel: "Support och kontakt",
  },
];

const openSourceFacts: readonly {
  label: string;
  value: string;
  detail: string;
}[] = [
  {
    label: "Licens",
    value: "Apache-2.0",
    detail:
      "Tillåtande licens för öppen källkod med uttrycklig patentlicens. Granska, bygg ut och använd kommersiellt utan att låsas till en leverantör.",
  },
  {
    label: "Komplett kärna",
    value: "Alla funktioner ingår",
    detail:
      "SSO, roller, radfilter, dynamisk maskering, gateway för SQL och BI, dataprodukter med live-fråga och externa pipelines, Bitol ODPS v1.1 och ODCS v3.2, MCP-server, granskningslogg, Docker-image och Helm-chart för Kubernetes och OpenShift.",
  },
  {
    label: "Insyn i utvecklingen",
    value: "Utvecklas öppet",
    detail:
      "Arkitektur, konnektorer, versioner och säkerhetsrättningar syns direkt på GitHub, så att ditt team kan bedöma kvaliteten innan ni börjar använda det.",
  },
];

const coordinates: readonly {
  label: string;
  value: string;
  accent?: boolean;
}[] = [
  { label: "Utveckling", value: "Österrike, Europeiska unionen", accent: true },
  { label: "Räckvidd", value: "Europa, Nordamerika och resten av världen" },
  { label: "Licens", value: "Apache-2.0 · 100 % öppen källkod" },
  { label: "Drift", value: "Docker · Kubernetes · OpenShift" },
];

export default function MadeInEuropePageSv() {
  const siteUrl = siteOrigin();
  const getHref = `${withLocalePrefix("sv", routes.get)}/`;
  const supportHref = `${withLocalePrefix("sv", routes.support)}/`;

  return (
    <>
      <JsonLdScripts
        schemas={[
          generateBreadcrumbSchema(siteUrl, [
            { name: "Classifyre", path: "/sv/" },
            { name: "Om oss", path: "/sv/made-in-europe/" },
          ]),
          generateAboutPageSchema(siteUrl, "/sv/made-in-europe/", "sv"),
        ]}
      />
      <main className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 sm:px-6 lg:px-8">
        <PageHero
          eyebrow="Om Classifyre"
          title={
            <>
              Utvecklat i Österrike.
              <br />
              <span className="inline-block bg-accent px-[0.12em] text-black">
                Används i hela världen.
              </span>
            </>
          }
          lede={
            <>
              Classifyre är en plattform för data governance med digital
              suveränitet, utvecklad i Österrike enligt europeiska krav på
              integritet och säkerhet, för organisationer i Europa, Nordamerika
              och resten av världen. Vi anser att central infrastruktur för data
              governance ska vara transparent, köras på egna servrar och inte
              låsa in någon hos en leverantör.
            </>
          }
          actions={
            <>
              <Button
                asChild
                size="lg"
                className="border-2 border-accent bg-accent text-black hover:bg-accent/90"
              >
                <a href={supportHref}>Kontakta oss</a>
              </Button>
              <Button
                asChild
                size="lg"
                variant="ghost"
                className="border-2 border-white/35 bg-white/10 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-white hover:border-accent hover:bg-white/15 hover:text-accent"
              >
                <a href={repoUrl} target="_blank" rel="noreferrer">
                  Se källkoden på GitHub
                </a>
              </Button>
            </>
          }
          aside={
            <div className="border-2 border-white/20 bg-white/[0.04] p-6">
              <dl className="divide-y divide-white/15">
                {coordinates.map((item) => (
                  <div key={item.label} className="py-3.5 first:pt-0 last:pb-0">
                    <dt className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-white/50">
                      {item.label}
                    </dt>
                    <dd className="mt-1 flex items-center gap-2.5 font-sans text-base font-semibold text-white">
                      {item.accent ? <SubtleAustrianMark /> : null}
                      <span>{item.value}</span>
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          }
        />

        {/* ── Funktioner från början till slut ──────────────────────────────── */}
        <AboutPillars locale="sv" />

        {/* ── Principer för utvecklingen ────────────────────────────────────── */}
        <section aria-labelledby="principles-title">
          <SectionShell tone="plain">
            <div className="space-y-8">
              <SectionHead
                id="principles-title"
                marker="Så bygger vi"
                title="Praktiskt ingenjörsarbete, tydliga gränser"
                lede="För organisationer som behöver sträng data governance utan att lämna över kontrollen över sina data till en leverantör med stängd källkod."
              />

              <div className="grid gap-4 lg:grid-cols-2">
                {principles.map((item, index) => {
                  const external = item.href?.startsWith("http");
                  return (
                    <Reveal
                      key={item.marker}
                      delayMs={index * 70}
                      className="h-full"
                    >
                      <div className="flex h-full flex-col items-start gap-3 rounded-xl border border-foreground/15 bg-card p-6 shadow-xs dark:border-white/12">
                        <Marker label={item.marker} />
                        <h3 className="font-sans text-lg font-bold leading-snug text-foreground">
                          {item.title}
                        </h3>
                        <p className="text-sm leading-6 text-muted-foreground">
                          {item.body}
                        </p>
                        {item.href && item.hrefLabel ? (
                          <div className="mt-auto pt-2">
                            <a
                              href={item.href}
                              {...(external
                                ? { target: "_blank", rel: "noreferrer" }
                                : null)}
                              className="font-mono text-[11px] uppercase tracking-[0.12em] text-muted-foreground underline-offset-4 hover:text-accent-foreground hover:underline dark:hover:text-accent"
                            >
                              {item.hrefLabel} →
                            </a>
                          </div>
                        ) : null}
                      </div>
                    </Reveal>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 border-2 border-border bg-muted/30 p-5 sm:p-6">
                <div className="max-w-3xl space-y-1.5">
                  <Marker label="Om regelefterlevnad" />
                  <p className="pt-1 text-sm leading-6 text-muted-foreground">
                    Inget verktyg gör på egen hand att en organisation följer
                    reglerna. Classifyre ger dina team för säkerhet, data och
                    juridik den tekniska kontrollen – behörigheter för grupper,
                    radfilter, kolumnmaskering och läsloggar som går att
                    kontrollera – som stöd för GDPR, NIS2, DORA och interna
                    ramverk för governance.
                  </p>
                </div>
                <DocsLink href={docs.deployment}>Läs om arkitekturen</DocsLink>
              </div>
            </div>
          </SectionShell>
        </section>

        {/* ── Löftet om öppen källkod ───────────────────────────────────────── */}
        <section aria-labelledby="open-source-title">
          <SectionShell tone="signal" fullWidth className="bg-black">
            <div className="mx-auto max-w-7xl space-y-8 text-white">
              <div className="max-w-2xl space-y-3">
                <Marker label="Öppen källkod" />
                <h2
                  id="open-source-title"
                  className="font-hero text-[clamp(2.2rem,5vw,3.8rem)] uppercase leading-[0.9] tracking-[0.01em] text-white"
                >
                  Granska kvaliteten själv.
                </h2>
                <p className="text-base leading-7 text-white/70">
                  Utvärdera Classifyre genom att läsa koden, testa på dina egna
                  databaser och driftsätta det i din miljö, utan spärrade
                  funktioner.
                </p>
              </div>

              <div className="grid gap-4 md:grid-cols-3">
                {openSourceFacts.map((fact) => (
                  <div
                    key={fact.label}
                    className="flex h-full flex-col gap-2 border-2 border-white/20 bg-white/[0.04] p-5"
                  >
                    <span className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-white/50">
                      {fact.label}
                    </span>
                    <p className="font-sans text-lg font-bold text-white">
                      {fact.value}
                    </p>
                    <p className="text-sm leading-6 text-white/70">
                      {fact.detail}
                    </p>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-4 border-t border-white/15 pt-6">
                <Button
                  asChild
                  size="lg"
                  className="border-2 border-accent bg-accent text-black hover:bg-accent/90"
                >
                  <a href={getHref}>Installera Classifyre</a>
                </Button>
                <Button
                  asChild
                  size="lg"
                  variant="ghost"
                  className="border-2 border-white/35 bg-white/10 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-white hover:border-accent hover:bg-white/15 hover:text-accent"
                >
                  <a href={`mailto:${contactEmail}`}>{contactEmail}</a>
                </Button>
                <a
                  href={showcaseUrlFor("sv")}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono text-[11px] uppercase tracking-[0.14em] text-white/75 underline-offset-4 hover:text-accent hover:underline"
                >
                  Utforska livedemon →
                </a>
              </div>
            </div>
          </SectionShell>
        </section>
      </main>
    </>
  );
}
