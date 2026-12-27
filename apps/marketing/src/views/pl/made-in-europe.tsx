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
    marker: "Najpierw integracja",
    title: "Działa z tym, co już masz",
    body: "Zostają twoje pipeline’y ETL, bazy danych, lakehouse’y Iceberg i Delta, dostawca tożsamości i narzędzia BI. Classifyre staje ponad nimi i nie zmusza cię do kosztownej migracji platformy.",
    href: "/pl/sources/",
    hrefLabel: "Zobacz obsługiwane źródła",
  },
  {
    marker: "Suwerenność danych",
    title: "Wszystko zostaje w twojej infrastrukturze",
    body: "Classifyre to oprogramowanie self-hosted, a nie SaaS dla wielu klientów, do którego wysyła się dane. Uruchamiasz je lokalnie w Dockerze albo na Kubernetes i OpenShift, on-premises lub we własnej chmurze. Utrzymuje je twój zespół lub twój integrator.",
    href: docs.deployment,
    hrefLabel: "Architektura wdrożenia",
  },
  {
    marker: "Europejskie standardy",
    title: "Prywatność i bezpieczeństwo w ustawieniach domyślnych",
    body: "Tworzone w Austrii z myślą o wymaganiach RODO, NIS2, DORA i unijnego aktu o sztucznej inteligencji (AI Act). Kolumny z danymi osobowymi są domyślnie maskowane, administratorzy nigdy nie dostają automatycznie wartości jawnych, każdy odczyt tabeli przez SQL trafia do logu, a wybór modeli AI należy wyłącznie do ciebie.",
    href: docs.aiProviders,
    hrefLabel: "Konfiguracja AI i modeli",
  },
  {
    marker: "Otwarte z założenia",
    title: "100% Apache-2.0, żadnych płatnych edycji",
    body: "Przejrzyj każdy wiersz kodu, sprawdź, jak działają maskowanie i kontrola dostępu, i wdróż całą platformę samodzielnie, bez licencji za użytkownika. Na pytania o twoje środowisko zawsze chętnie odpowiemy.",
    href: "/pl/support/",
    hrefLabel: "Pomoc i kontakt",
  },
];

const openSourceFacts: readonly {
  label: string;
  value: string;
  detail: string;
}[] = [
  {
    label: "Licencja",
    value: "Apache-2.0",
    detail:
      "Liberalna licencja open source z wyraźnym udzieleniem praw patentowych. Sprawdzaj kod, rozbudowuj go i używaj komercyjnie, bez uzależnienia od dostawcy.",
  },
  {
    label: "Pełny zakres",
    value: "Wszystkie funkcje w komplecie",
    detail:
      "SSO, role, filtry wierszy, dynamiczne maskowanie, brama SQL/BI, produkty danych z zapytaniem na żywo i zewnętrzne, Bitol ODPS v1.1 i ODCS v3.2, serwer MCP, log audytowy, obraz Dockera i chart Helm dla Kubernetes i OpenShift.",
  },
  {
    label: "Przejrzysty rozwój",
    value: "Tworzone na oczach wszystkich",
    detail:
      "Architekturę, konektory, wydania i poprawki bezpieczeństwa widać bezpośrednio na GitHubie, więc twój zespół może ocenić jakość jeszcze przed wdrożeniem.",
  },
];

const coordinates: readonly {
  label: string;
  value: string;
  accent?: boolean;
}[] = [
  { label: "Rozwój", value: "Austria, Unia Europejska", accent: true },
  { label: "Zasięg", value: "Europa, Ameryka Północna i cały świat" },
  { label: "Licencja", value: "Apache-2.0 · 100% open source" },
  { label: "Wdrożenie", value: "Docker · Kubernetes · OpenShift" },
];

export default function MadeInEuropePagePl() {
  const siteUrl = siteOrigin();
  const getHref = `${withLocalePrefix("pl", routes.get)}/`;
  const supportHref = `${withLocalePrefix("pl", routes.support)}/`;

  return (
    <>
      <JsonLdScripts
        schemas={[
          generateBreadcrumbSchema(siteUrl, [
            { name: "Classifyre", path: "/pl/" },
            { name: "O Classifyre", path: "/pl/made-in-europe/" },
          ]),
          generateAboutPageSchema(siteUrl, "/pl/made-in-europe/", "pl"),
        ]}
      />
      <main className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 sm:px-6 lg:px-8">
        <PageHero
          eyebrow="O Classifyre"
          title={
            <>
              Tworzone w Austrii.
              <br />
              <span className="inline-block bg-accent px-[0.12em] text-black">
                Wdrażane na całym świecie.
              </span>
            </>
          }
          lede={
            <>
              Classifyre to suwerenna platforma data governance tworzona w
              Austrii według europejskich standardów prywatności i
              bezpieczeństwa, dla organizacji w Europie, Ameryce Północnej i na
              całym świecie. Uważamy, że tak ważna infrastruktura jak data
              governance powinna być przejrzysta, self-hosted i wolna od
              uzależnienia od zamkniętych rozwiązań jednego dostawcy.
            </>
          }
          actions={
            <>
              <Button
                asChild
                size="lg"
                className="border-2 border-accent bg-accent text-black hover:bg-accent/90"
              >
                <a href={supportHref}>Napisz do nas</a>
              </Button>
              <Button
                asChild
                size="lg"
                variant="ghost"
                className="border-2 border-white/35 bg-white/10 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-white hover:border-accent hover:bg-white/15 hover:text-accent"
              >
                <a href={repoUrl} target="_blank" rel="noreferrer">
                  Kod źródłowy na GitHubie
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

        {/* ── End-to-end capabilities ───────────────────────────────────────── */}
        <AboutPillars locale="pl" />

        {/* ── Engineering principles ────────────────────────────────────────── */}
        <section aria-labelledby="principles-title">
          <SectionShell tone="plain">
            <div className="space-y-8">
              <SectionHead
                id="principles-title"
                marker="Jak pracujemy"
                title="Praktyczna inżynieria, jasne granice"
                lede="Dla organizacji, które potrzebują rygorystycznego data governance, ale nie chcą oddawać kontroli nad swoimi danymi dostawcy zamkniętego oprogramowania."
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
                  <Marker label="Uwaga o zgodności" />
                  <p className="pt-1 text-sm leading-6 text-muted-foreground">
                    Żadne narzędzie samo nie zapewni organizacji zgodności z
                    przepisami. Classifyre daje zespołom bezpieczeństwa, danych
                    i prawnemu techniczne środki egzekwowania reguł: uprawnienia
                    grup, filtry wierszy, maskowanie kolumn i weryfikowalne logi
                    odczytów. Wspierają one spełnianie wymagań RODO, NIS2, DORA
                    i wewnętrznych zasad governance.
                  </p>
                </div>
                <DocsLink href={docs.deployment}>
                  Dokumentacja architektury
                </DocsLink>
              </div>
            </div>
          </SectionShell>
        </section>

        {/* ── Open-source commitment ────────────────────────────────────────── */}
        <section aria-labelledby="open-source-title">
          <SectionShell tone="signal" fullWidth className="bg-black">
            <div className="mx-auto max-w-7xl space-y-8 text-white">
              <div className="max-w-2xl space-y-3">
                <Marker label="Open source" />
                <h2
                  id="open-source-title"
                  className="font-hero text-[clamp(2.2rem,5vw,3.8rem)] uppercase leading-[0.9] tracking-[0.01em] text-white"
                >
                  Oceń jakość samodzielnie.
                </h2>
                <p className="text-base leading-7 text-white/70">
                  Oceń Classifyre na podstawie kodu, przetestuj go na własnych
                  bazach danych i wdróż w swoim środowisku. Żadna funkcja nie
                  jest zablokowana.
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
                  <a href={getHref}>Wdróż Classifyre</a>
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
                  href={showcaseUrlFor("pl")}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono text-[11px] uppercase tracking-[0.14em] text-white/75 underline-offset-4 hover:text-accent hover:underline"
                >
                  Zobacz wersję pokazową na żywo →
                </a>
              </div>
            </div>
          </SectionShell>
        </section>
      </main>
    </>
  );
}
