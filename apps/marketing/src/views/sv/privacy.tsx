import type { ReactNode } from "react";

import { CookieSettingsButton } from "@workspace/ui/components/cookie-consent-banner";

import { translate } from "@site/src/i18n-data";
import { Marker, PageHero, SectionShell } from "@site/src/components/page-kit";
import {
  contactEmail,
  marketingSiteUrl,
  repoUrl,
  showcaseUrlFor,
} from "@site/src/lib/site";

/**
 * Integritets- och cookiepolicy för Classifyres publika webbplatser.
 *
 * Two things this page is deliberately careful about:
 *
 * 1. **Den gäller webbplatserna, inte programvaran.** Classifyre är
 *    programvara under Apache-2.0 som folk kör på egna servrar. För de
 *    installationerna är den som driver dem personuppgiftsansvarig och vi är
 *    inte part alls. Att säga det rakt ut hindrar att ett projekt med öppen
 *    källkod läses som personuppgiftsbiträde för varje installation.
 * 2. **Den stämmer med koden.** Varje cookie i listan är en som webbplatsen
 *    faktiskt kan sätta (se `packages/ui/src/lib/cookie-consent.ts` och
 *    leverantörerna för analys). Om en leverantör läggs till eller tas bort
 *    måste både den här tabellen och `COOKIE_CONSENT_VERSION` ändras.
 */

/**
 * Registered operator details.
 *
 * TODO(legal): GDPR Art. 13(1)(a) requires the controller's identity — fill in
 * the registered legal name and postal address before this page goes public.
 * `postalAddress: null` renders the line as pending rather than inventing one.
 */
const operator = {
  tradingName: "Classifyre",
  legalName: null as string | null,
  postalAddress: null as string | null,
  country: "Österrike, Europeiska unionen",
  email: contactEmail,
};

const lastUpdated = "4 augusti 2026";

function Clause({
  id,
  number,
  title,
  children,
}: {
  id: string;
  number: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="space-y-4 border-t-2 border-border pt-8"
    >
      <div className="space-y-3">
        <Marker label={number} />
        <h2
          id={id}
          className="font-serif text-2xl font-black uppercase leading-tight tracking-[0.04em]"
        >
          {title}
        </h2>
      </div>
      <div className="space-y-4 text-base leading-7 text-muted-foreground">
        {children}
      </div>
    </section>
  );
}

function Bullets({ items }: { items: ReactNode[] }) {
  return (
    <ul className="space-y-2">
      {items.map((item, index) => (
        <li key={index} className="flex gap-3">
          <span
            aria-hidden="true"
            className="mt-2 h-1.5 w-3 shrink-0 bg-accent"
          />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

function ExternalLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="text-foreground underline decoration-accent decoration-2 underline-offset-2 hover:text-accent"
    >
      {children}
    </a>
  );
}

/** One row of the cookie table. Kept in sync with what the code actually sets. */
const cookies: readonly {
  name: string;
  purpose: string;
  provider: string;
  retention: string;
  category: "Nödvändig" | "Analys";
}[] = [
  {
    name: "classifyre-cookie-consent",
    purpose:
      "Sparar ditt svar på cookiefrågan så att du slipper få den på varje sida.",
    provider: "Classifyre (förstapart)",
    retention: "6 månader",
    category: "Nödvändig",
  },
  {
    name: "classifyre-blog-theme-v2",
    purpose:
      "Kommer ihåg ljust eller mörkt läge. Lagras lokalt i din webbläsare (local storage) och skickas ingenstans.",
    provider: "Classifyre (förstapart)",
    retention: "Tills du rensar webbplatsdata",
    category: "Nödvändig",
  },
  {
    name: "_ga, _ga_*",
    purpose:
      "Google Analytics: skiljer en webbläsare från en annan så att besök inte räknas dubbelt.",
    provider: "Google Ireland Ltd.",
    retention: "Upp till 24 månader",
    category: "Analys",
  },
  {
    name: "ph_*",
    purpose:
      "PostHog: känner igen en återkommande webbläsare så att flera sidvisningar i följd räknas som ett besök.",
    provider: "PostHog (EU-region)",
    retention: "Upp till 12 månader",
    category: "Analys",
  },
];

export default function PrivacyPageSv() {
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 sm:px-6 lg:px-8">
      <PageHero
        eyebrow="Integritet"
        title={
          <>
            Integritets- och
            <br />
            <span className="inline-block bg-accent px-[0.12em] text-black">
              cookiepolicy
            </span>
          </>
        }
        lede={
          <>
            Kort sagt: webbplatsen räknar sidvisningar, och bara om du har sagt
            ja. Själva programvaran kör du på dina egna servrar. Den skickar
            aldrig något till oss, och vi ser aldrig vad du skannar med den.
          </>
        }
        aside={
          <div className="flex flex-col gap-3">
            <div className="border-2 border-white/20 bg-white/[0.04] p-5">
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-white/50">
                Gäller för
              </p>
              <p className="mt-2 text-white/78">
                www.classifyre.com och docs.classifyre.com
              </p>
            </div>
            <div className="border-2 border-white/20 bg-white/[0.04] p-5">
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-white/50">
                Senast uppdaterad
              </p>
              <p className="mt-2 text-white/78">{lastUpdated}</p>
            </div>
          </div>
        }
      />

      <SectionShell>
        <div className="mx-auto max-w-3xl space-y-10">
          <p className="text-lg leading-8 text-muted-foreground">
            Här står vad Classifyres webbplatser samlar in, varför och vad du
            kan göra åt det. Policyn är skriven för att läsas, inte för att
            uthärdas, och den beskriver vad koden på webbplatserna faktiskt gör.
            Källkoden är <ExternalLink href={repoUrl}>öppen</ExternalLink>, så
            du kan kontrollera själv.
          </p>

          <Clause id="who-we-are" number="01" title="Vilka vi är">
            <p>
              {operator.tradingName} är ett projekt med öppen källkod som drivs
              från {operator.country}. För webbplatserna som beskrivs nedan är
              vi personuppgiftsansvariga i den mening som avses i den allmänna
              dataskyddsförordningen (GDPR).
            </p>
            <div className="border-2 border-border bg-muted/30 p-5 text-sm leading-6">
              <p>
                <strong className="text-foreground">Ansvarig:</strong>{" "}
                {operator.legalName ?? operator.tradingName}
              </p>
              {operator.postalAddress ? (
                <p>
                  <strong className="text-foreground">Adress:</strong>{" "}
                  {operator.postalAddress}
                </p>
              ) : null}
              <p>
                <strong className="text-foreground">E-post:</strong>{" "}
                <a
                  href={`mailto:${operator.email}`}
                  className="text-foreground underline decoration-accent decoration-2 underline-offset-2 hover:text-accent"
                >
                  {operator.email}
                </a>
              </p>
              <p>
                <strong className="text-foreground">Webbplats:</strong>{" "}
                {marketingSiteUrl.replace("https://", "")}
              </p>
            </div>
            <p>
              Vi har inte utsett något dataskyddsombud och är inte skyldiga att
              göra det. Skriv till adressen ovan om allt som rör den här
              policyn.
            </p>
          </Clause>

          <Clause
            id="scope"
            number="02"
            title="Vad policyn gäller, och vad den inte gäller"
          >
            <p>Policyn gäller webbplatserna som vi driver:</p>
            <Bullets
              items={[
                <>
                  <strong className="text-foreground">
                    {marketingSiteUrl.replace("https://", "")}
                  </strong>{" "}
                  – den här webbplatsen, inklusive bloggen.
                </>,
                <>
                  <strong className="text-foreground">
                    docs.classifyre.com
                  </strong>{" "}
                  – webbplatsen med dokumentationen.
                </>,
                <>
                  <strong className="text-foreground">
                    showcase.classifyre.com
                  </strong>{" "}
                  – den publika livedemon i skrivskyddat läge, som tas upp i
                  avsnitt 08.
                </>,
              ]}
            />
            <p>
              Den gäller <strong className="text-foreground">inte</strong>{" "}
              själva programvaran Classifyre. Classifyre är programvara under
              licensen Apache-2.0 som du installerar och kör på dina egna
              servrar eller i ditt eget kluster. Då kommunicerar installationen
              med din infrastruktur och inte med oss: vi får ingen telemetri,
              inga skanningsresultat, inga dokument och inga användarkonton från
              den. För din egen installation är det du som är
              personuppgiftsansvarig, och vi är inte inblandade i behandlingen
              alls.
            </p>
          </Clause>

          <Clause id="what-we-collect" number="03" title="Vad vi samlar in">
            <p>
              <strong className="text-foreground">Serverloggar.</strong> Precis
              som alla webbservrar registrerar vår webbhotellsleverantör varje
              begäran: IP-adress, tidpunkt, begärd sida, hänvisande sida och
              webbläsarens user agent. Uppgifterna används för att hålla
              webbplatsen i gång och upptäcka missbruk, och de kombineras inte
              med analysdata nedan.
            </p>
            <p>
              <strong className="text-foreground">
                Analys, om du godkänner.
              </strong>{" "}
              Om du godkänner analyscookies registrerar vi vilka sidor som
              läses, i vilken ordning, hur länge, ungefär varifrån (på
              landsnivå) och på vilken typ av enhet. Vi använder det för att
              bestämma vad vi ska skriva om och dokumentera. Vi skapar inga
              annonsprofiler, vi driver inga annonsnätverk och vi varken säljer
              eller hyr ut något av det.
            </p>
            <p>
              Vi ber dig inte skapa något konto, och det finns ingen inloggning
              på webbplatserna. Om du mejlar oss har vi förstås din
              e-postadress. Vi sparar korrespondensen och inget mer.
            </p>
          </Clause>

          <Clause id="cookies" number="04" title="Cookies vi använder">
            <p>
              De nödvändiga sätts utan att vi frågar, eftersom det är de som gör
              att dina egna val gäller. Det är det snäva undantag som
              ePrivacy-direktivet tillåter. Analyscookies sätts först när du har
              valt ”Godkänn”.
            </p>

            <div className="overflow-x-auto border-2 border-border">
              <table className="w-full min-w-[38rem] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b-2 border-border bg-muted/40">
                    {[
                      "Namn",
                      "Kategori",
                      "Syfte",
                      "Leverantör",
                      "Lagringstid",
                    ].map((heading) => (
                      <th
                        key={heading}
                        scope="col"
                        className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground"
                      >
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {cookies.map((cookie) => (
                    <tr
                      key={cookie.name}
                      className="border-b border-border last:border-b-0 align-top"
                    >
                      <td className="px-4 py-3 font-mono text-[12px] text-foreground">
                        {cookie.name}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={
                            cookie.category === "Nödvändig"
                              ? "inline-flex border-2 border-border px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground"
                              : "inline-flex border-2 border-accent bg-accent px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-black"
                          }
                        >
                          {cookie.category}
                        </span>
                      </td>
                      <td className="px-4 py-3 leading-6 text-muted-foreground">
                        {cookie.purpose}
                      </td>
                      <td className="px-4 py-3 leading-6 text-muted-foreground">
                        {cookie.provider}
                      </td>
                      <td className="px-4 py-3 leading-6 text-muted-foreground">
                        {cookie.retention}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <p>Du kan ändra dig när som helst, med ett klick:</p>
            <div className="flex flex-wrap items-center gap-3 border-2 border-border bg-muted/30 p-5">
              <CookieSettingsButton
                label={translate("sv", "footer.cookieSettings")}
                className="h-9 cursor-pointer border-2 border-accent bg-accent px-4 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-black transition-colors hover:bg-transparent hover:text-foreground hover:no-underline"
              />
              <span className="text-sm leading-6">
                Öppnar cookiefrågan igen, så att du kan godkänna eller neka på
                nytt.
              </span>
            </div>
            <p>
              Du kan också blockera eller ta bort alla cookies i webbläsaren,
              och Google har ett{" "}
              <ExternalLink href="https://tools.google.com/dlpage/gaoptout">
                webbläsartillägg som stänger av Google Analytics
              </ExternalLink>
              . Det kostar dig ingenting att neka: alla sidor fungerar precis
              likadant oavsett vad du väljer.
            </p>
          </Clause>

          <Clause id="legal-basis" number="05" title="Rättslig grund">
            <Bullets
              items={[
                <>
                  <strong className="text-foreground">
                    Samtycke (artikel 6.1 a i GDPR)
                  </strong>{" "}
                  för analyscookies och allt som de samlar in. Vi frågar innan
                  något läses in, ”Neka” är ett klick bort och ligger bredvid
                  ”Godkänn”, och att säga nej får inga följder för dig.
                </>,
                <>
                  <strong className="text-foreground">
                    Berättigat intresse (artikel 6.1 f i GDPR)
                  </strong>{" "}
                  för serverloggar och skydd mot missbruk. Intresset är att
                  hålla en publik webbplats tillgänglig och skyddad mot angrepp.
                </>,
                <>
                  <strong className="text-foreground">
                    Rättslig förpliktelse (artikel 6.1 c i GDPR)
                  </strong>{" "}
                  när lagen kräver att vi bevarar eller lämnar ut något.
                </>,
              ]}
            />
          </Clause>

          <Clause
            id="processors"
            number="06"
            title="Vilka andra som ser uppgifterna"
          >
            <p>
              Vi håller listan kort med flit. Alla som nämns här är
              personuppgiftsbiträden som behandlar uppgifter enligt våra
              instruktioner, i enlighet med artikel 28 i GDPR.
            </p>
            <Bullets
              items={[
                <>
                  <strong className="text-foreground">PostHog</strong> –
                  produktanalys, konfigurerad i leverantörens{" "}
                  <strong className="text-foreground">EU-region</strong>, så att
                  händelserna stannar inom Europeiska unionen. Se{" "}
                  <ExternalLink href="https://posthog.com/privacy">
                    PostHogs integritetspolicy
                  </ExternalLink>
                  .
                </>,
                <>
                  <strong className="text-foreground">
                    Google Analytics 4
                  </strong>{" "}
                  (Google Ireland Ltd.) – statistik över sidvisningar. Google
                  kan överföra uppgifter till USA enligt ramen för dataskydd
                  mellan EU och USA (EU–US Data Privacy Framework) och
                  standardavtalsklausuler. Se{" "}
                  <ExternalLink href="https://policies.google.com/technologies/partner-sites">
                    hur Google använder data från webbplatser som använder dess
                    tjänster
                  </ExternalLink>
                  .
                </>,
                <>
                  <strong className="text-foreground">
                    Vår webbhotellsleverantör
                  </strong>{" "}
                  – levererar sidorna och sparar de loggar som beskrivs i
                  avsnitt 03.
                </>,
              ]}
            />
            <p>
              Inga andra. Vi säljer inte personuppgifter, vi har aldrig sålt
              personuppgifter och webbplatserna har inga kopplingar till
              annonsering eller datamäklare.
            </p>
          </Clause>

          <Clause
            id="retention"
            number="07"
            title="Hur länge vi sparar uppgifterna"
          >
            <Bullets
              items={[
                <>
                  <strong className="text-foreground">Analysdata:</strong> upp
                  till 14 månader i Google Analytics och upp till 12 månader i
                  PostHog. Därefter finns bara sammanräknade antal kvar.
                </>,
                <>
                  <strong className="text-foreground">Serverloggar:</strong>{" "}
                  normalt 30 dagar, längre bara medan en viss incident utreds.
                </>,
                <>
                  <strong className="text-foreground">
                    E-post som du skickar till oss:
                  </strong>{" "}
                  så länge vi har kontakt, och därefter bara om vi har skäl att
                  spara den.
                </>,
              ]}
            />
          </Clause>

          <Clause
            id="self-hosted"
            number="08"
            title="Installationer på egna servrar och livedemon"
          >
            <p>
              <strong className="text-foreground">
                Din egen installation.
              </strong>{" "}
              En instans av Classifyre som du själv kör, med Docker, Kubernetes
              eller på annat sätt, kontaktar oss aldrig. Den gör ingen
              licenskontroll och skickar varken användningsdata eller
              kraschrapporter till oss. Det den skannar stannar i din databas,
              och det är du som är personuppgiftsansvarig för det. Programvaran
              tillhandahålls under licensen Apache-2.0, som innehåller villkoren
              för garanti och ansvar. Inget på den här sidan utökar dem.
            </p>
            <p>
              <strong className="text-foreground">
                Den publika livedemon.
              </strong>{" "}
              <ExternalLink href={showcaseUrlFor("sv")}>
                showcase.classifyre.com
              </ExternalLink>{" "}
              är en avsiktligt publik, skrivskyddad instans som vi driver så att
              du kan titta runt innan du installerar något. Den är ett
              skyltfönster, inte ett kassavalv: betrakta allt i den som
              offentligt och ladda inte upp verkliga personuppgifter,
              inloggningsuppgifter eller något annat konfidentiellt. Vi kan
              återställa den utan förvarning.
            </p>
          </Clause>

          <Clause id="your-rights" number="09" title="Dina rättigheter">
            <p>
              Enligt GDPR kan du begära att få en kopia av dina personuppgifter,
              att få dem rättade eller raderade, att behandlingen begränsas
              eller att få ut dem i ett format som går att flytta. Du kan också
              invända mot hur vi använder dem. När behandlingen grundar sig på
              samtycke kan du återkalla det när som helst, med knappen i avsnitt
              04, utan att det påverkar lagligheten av behandlingen innan
              samtycket återkallades.
            </p>
            <p>
              Mejla{" "}
              <a
                href={`mailto:${operator.email}`}
                className="text-foreground underline decoration-accent decoration-2 underline-offset-2 hover:text-accent"
              >
                {operator.email}
              </a>
              . Vi svarar inom en månad. Det är kostnadsfritt, om begäran inte
              är uppenbart orimlig.
            </p>
            <p>
              Du har också rätt att lämna in ett klagomål till en
              tillsynsmyndighet. I Österrike är det{" "}
              <ExternalLink href="https://www.dsb.gv.at/">
                Datenschutzbehörde
              </ExternalLink>
              . För övriga länder inom EES finns den nationella myndigheten i
              listan hos{" "}
              <ExternalLink href="https://edpb.europa.eu/about-edpb/about-edpb/members_en">
                Europeiska dataskyddsstyrelsen
              </ExternalLink>
              .
            </p>
          </Clause>

          <Clause id="children" number="10" title="Barn">
            <p>
              Webbplatserna innehåller dokumentation och marknadsföring för
              infrastrukturprogramvara. De riktar sig inte till barn, och vi
              samlar inte medvetet in uppgifter om någon under 16 år. Om du tror
              att ett barn har skickat personuppgifter till oss, hör av dig så
              raderar vi dem.
            </p>
          </Clause>

          <Clause id="changes" number="11" title="Ändringar av policyn">
            <p>
              När det vi samlar in ändras i väsentlig grad uppdaterar vi sidan,
              ändrar datumet högst upp och nollställer det sparade samtycket. Då
              får du frågan igen, i stället för att vi förlitar oss på ett svar
              som du gav om något annat. Redaktionella rättningar leder inte
              till det.
            </p>
            <p className="text-sm">Senast uppdaterad: {lastUpdated}.</p>
          </Clause>
        </div>
      </SectionShell>
    </main>
  );
}
