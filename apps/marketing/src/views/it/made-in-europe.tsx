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
    marker: "Prima l’integrazione",
    title: "Funziona con lo stack che usi già",
    body: "Tieni le tue pipeline ETL, i database, i lakehouse Iceberg e Delta, l’identity provider e gli strumenti di BI. Classifyre si integra sopra ciò che hai, senza costringerti a una costosa migrazione di piattaforma.",
    href: "/it/sources/",
    hrefLabel: "Esplora le sorgenti supportate",
  },
  {
    marker: "Sovranità dei dati",
    title: "Tutto resta sulla tua infrastruttura",
    body: "Classifyre è un software self-hosted, mai un SaaS multi-tenant su cui caricare i dati. Eseguilo in locale con Docker, oppure su Kubernetes e OpenShift, on-premise o nel tuo cloud, gestito dal tuo team o dal tuo system integrator.",
    href: docs.deployment,
    hrefLabel: "Architettura di deployment",
  },
  {
    marker: "Standard europei",
    title: "Privacy e sicurezza già nelle impostazioni predefinite",
    body: "Sviluppato in Austria tenendo conto di GDPR, NIS2, DORA e AI Act europeo. Le colonne con dati personali sono mascherate per impostazione predefinita, gli admin non vedono mai automaticamente i valori in chiaro, ogni lettura di tabella via SQL viene registrata e la scelta dei modelli AI resta interamente tua.",
    href: docs.aiProviders,
    hrefLabel: "Configurazione di AI e modelli",
  },
  {
    marker: "Aperto per scelta",
    title: "100% Apache-2.0, nessuna funzione a pagamento",
    body: "Esamina ogni riga di codice, verifica come funzionano mascheramento e controllo degli accessi e installa da te l’intera piattaforma, senza licenze per utente. Le domande sul tuo ambiente sono sempre benvenute.",
    href: "/it/support/",
    hrefLabel: "Supporto e contatti",
  },
];

const openSourceFacts: readonly {
  label: string;
  value: string;
  detail: string;
}[] = [
  {
    label: "Licenza",
    value: "Apache-2.0",
    detail:
      "Licenza open source permissiva con concessione esplicita dei brevetti. Verificalo, estendilo e usalo a scopo commerciale, senza vendor lock-in.",
  },
  {
    label: "Nucleo completo",
    value: "Tutte le funzioni incluse",
    detail:
      "SSO, ruoli, filtri di riga, mascheramento dinamico, gateway SQL/BI, data product da SQL live e pipeline esterne, Bitol ODPS v1.1 e ODCS v3.2, server MCP, log di audit, immagine Docker e chart Helm per Kubernetes e OpenShift.",
  },
  {
    label: "Sviluppo trasparente",
    value: "Sviluppato alla luce del sole",
    detail:
      "Architettura, connettori, release e correzioni di sicurezza sono visibili direttamente su GitHub, così il tuo team può verificarne la qualità prima di adottarlo.",
  },
];

const coordinates: readonly {
  label: string;
  value: string;
  accent?: boolean;
}[] = [
  { label: "Sviluppo", value: "Austria, Unione europea", accent: true },
  { label: "Diffusione", value: "Europa, Nord America e resto del mondo" },
  { label: "Licenza", value: "Apache-2.0 · 100% open source" },
  { label: "Installazione", value: "Docker · Kubernetes · OpenShift" },
];

export default function MadeInEuropePageIt() {
  const siteUrl = siteOrigin();
  const getHref = `${withLocalePrefix("it", routes.get)}/`;
  const supportHref = `${withLocalePrefix("it", routes.support)}/`;

  return (
    <>
      <JsonLdScripts
        schemas={[
          generateBreadcrumbSchema(siteUrl, [
            { name: "Classifyre", path: "/it/" },
            { name: "Chi siamo", path: "/it/made-in-europe/" },
          ]),
          generateAboutPageSchema(siteUrl, "/it/made-in-europe/", "it"),
        ]}
      />
      <main className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 sm:px-6 lg:px-8">
        <PageHero
          eyebrow="Chi siamo"
          title={
            <>
              Creato in Austria.
              <br />
              <span className="inline-block bg-accent px-[0.12em] text-black">
                Usato in tutto il mondo.
              </span>
            </>
          }
          lede={
            <>
              Classifyre è una piattaforma di data governance sovrana,
              sviluppata in Austria secondo gli standard europei di privacy e
              sicurezza per organizzazioni in Europa, in Nord America e nel
              resto del mondo. Crediamo che un’infrastruttura critica come
              quella di data governance debba essere trasparente, self-hosted e
              libera dal lock-in dei fornitori proprietari.
            </>
          }
          actions={
            <>
              <Button
                asChild
                size="lg"
                className="border-2 border-accent bg-accent text-black hover:bg-accent/90"
              >
                <a href={supportHref}>Contattaci</a>
              </Button>
              <Button
                asChild
                size="lg"
                variant="ghost"
                className="border-2 border-white/35 bg-white/10 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-white hover:border-accent hover:bg-white/15 hover:text-accent"
              >
                <a href={repoUrl} target="_blank" rel="noreferrer">
                  Codice sorgente su GitHub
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

        {/* ── Funzionalità dall’inizio alla fine ───────────────────────────────────────── */}
        <AboutPillars locale="it" />

        {/* ── Principi di sviluppo ────────────────────────────────────────── */}
        <section aria-labelledby="principles-title">
          <SectionShell tone="plain">
            <div className="space-y-8">
              <SectionHead
                id="principles-title"
                marker="Come lavoriamo"
                title="Ingegneria concreta, confini chiari"
                lede="Pensato per le organizzazioni che hanno bisogno di una data governance rigorosa senza cedere il controllo del proprio patrimonio di dati a un fornitore closed source."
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
                  <Marker label="Nota sulla compliance" />
                  <p className="pt-1 text-sm leading-6 text-muted-foreground">
                    Nessun software rende da solo un’organizzazione conforme
                    alle norme. Classifyre dà ai tuoi team di sicurezza, dati e
                    legale i controlli tecnici (permessi per gruppi, filtri di
                    riga, mascheramento delle colonne e log delle letture
                    verificabili) a supporto di GDPR, NIS2, DORA e regole
                    interne di governance.
                  </p>
                </div>
                <DocsLink href={docs.deployment}>
                  Documentazione sull’architettura
                </DocsLink>
              </div>
            </div>
          </SectionShell>
        </section>

        {/* ── Impegno open source ────────────────────────────────────────── */}
        <section aria-labelledby="open-source-title">
          <SectionShell tone="signal" fullWidth className="bg-black">
            <div className="mx-auto max-w-7xl space-y-8 text-white">
              <div className="max-w-2xl space-y-3">
                <Marker label="Open source" />
                <h2
                  id="open-source-title"
                  className="font-hero text-[clamp(2.2rem,5vw,3.8rem)] uppercase leading-[0.9] tracking-[0.01em] text-white"
                >
                  Verifica tu la qualità.
                </h2>
                <p className="text-base leading-7 text-white/70">
                  Valuta Classifyre leggendo il codice, provandolo sui tuoi
                  database e installandolo nel tuo ambiente, senza alcuna
                  funzione bloccata.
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
                  <a href={getHref}>Installa Classifyre</a>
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
                  href={showcaseUrlFor("it")}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono text-[11px] uppercase tracking-[0.14em] text-white/75 underline-offset-4 hover:text-accent hover:underline"
                >
                  Esplora lo showcase live →
                </a>
              </div>
            </div>
          </SectionShell>
        </section>
      </main>
    </>
  );
}
