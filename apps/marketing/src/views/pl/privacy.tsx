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
 * Privacy and cookie policy for the public Classifyre websites.
 *
 * Two things this page is deliberately careful about:
 *
 * 1. **It covers the websites, not the software.** Classifyre is Apache-2.0
 *    software people run on their own machines. For those deployments the
 *    operator is the controller and we are not a party at all — saying so
 *    plainly is what keeps an open-source project from being read as a data
 *    processor for every installation of it.
 * 2. **It matches the code.** Every cookie listed here is one the site can
 *    actually set (see `packages/ui/src/lib/cookie-consent.ts` and the
 *    analytics providers). If a vendor is added or dropped, this table and
 *    `COOKIE_CONSENT_VERSION` both have to move.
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
  country: "Austrii, w Unii Europejskiej",
  email: contactEmail,
};

const lastUpdated = "4 sierpnia 2026";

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
  category: "Niezbędne" | "Analityczne";
}[] = [
  {
    name: "classifyre-cookie-consent",
    purpose:
      "Zapisuje twoją odpowiedź na baner cookies, żeby pytanie nie wracało na każdej stronie.",
    provider: "Classifyre (własny)",
    retention: "6 miesięcy",
    category: "Niezbędne",
  },
  {
    name: "classifyre-blog-theme-v2",
    purpose:
      "Pamięta tryb jasny lub ciemny. Zapisany w pamięci lokalnej twojej przeglądarki, nigdzie nie jest wysyłany.",
    provider: "Classifyre (własny)",
    retention: "Do wyczyszczenia danych strony",
    category: "Niezbędne",
  },
  {
    name: "_ga, _ga_*",
    purpose:
      "Google Analytics: odróżnia jedną przeglądarkę od drugiej, żeby wizyty nie liczyły się podwójnie.",
    provider: "Google Ireland Ltd.",
    retention: "Do 24 miesięcy",
    category: "Analityczne",
  },
  {
    name: "ph_*",
    purpose:
      "PostHog: rozpoznaje powracającą przeglądarkę, żeby kolejne odsłony stron liczyły się jako jedna wizyta.",
    provider: "PostHog (region UE)",
    retention: "Do 12 miesięcy",
    category: "Analityczne",
  },
];

export default function PrivacyPagePl() {
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 sm:px-6 lg:px-8">
      <PageHero
        eyebrow="Prywatność"
        title={
          <>
            Polityka
            <br />
            <span className="inline-block bg-accent px-[0.12em] text-black">
              prywatności i cookies
            </span>
          </>
        }
        lede={
          <>
            W skrócie: ta strona liczy odsłony, i to dopiero po twojej zgodzie.
            Samo oprogramowanie uruchamiasz na własnych maszynach. Niczego nam
            nie wysyła, nigdy, a my nigdy nie widzimy, co nim skanujesz.
          </>
        }
        aside={
          <div className="flex flex-col gap-3">
            <div className="border-2 border-white/20 bg-white/[0.04] p-5">
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-white/50">
                Dotyczy
              </p>
              <p className="mt-2 text-white/78">
                www.classifyre.com i docs.classifyre.com
              </p>
            </div>
            <div className="border-2 border-white/20 bg-white/[0.04] p-5">
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-white/50">
                Ostatnia aktualizacja
              </p>
              <p className="mt-2 text-white/78">{lastUpdated}</p>
            </div>
          </div>
        }
      />

      <SectionShell>
        <div className="mx-auto max-w-3xl space-y-10">
          <p className="text-lg leading-8 text-muted-foreground">
            Z tej polityki dowiesz się, co zbierają strony Classifyre, po co i
            jaki masz na to wpływ. Ma się ją dać przeczytać, a nie tylko
            przetrwać, i opisuje to, co kod tych stron naprawdę robi. Kod
            źródłowy jest <ExternalLink href={repoUrl}>publiczny</ExternalLink>,
            więc możesz to sprawdzić.
          </p>

          <Clause id="who-we-are" number="01" title="Kim jesteśmy">
            <p>
              {operator.tradingName} to projekt open source prowadzony w{" "}
              {operator.country}. W przypadku stron opisanych poniżej jesteśmy
              administratorem danych w rozumieniu ogólnego rozporządzenia o
              ochronie danych (RODO).
            </p>
            <div className="border-2 border-border bg-muted/30 p-5 text-sm leading-6">
              <p>
                <strong className="text-foreground">Operator:</strong>{" "}
                {operator.legalName ?? operator.tradingName}
              </p>
              {operator.postalAddress ? (
                <p>
                  <strong className="text-foreground">Adres:</strong>{" "}
                  {operator.postalAddress}
                </p>
              ) : null}
              <p>
                <strong className="text-foreground">E-mail:</strong>{" "}
                <a
                  href={`mailto:${operator.email}`}
                  className="text-foreground underline decoration-accent decoration-2 underline-offset-2 hover:text-accent"
                >
                  {operator.email}
                </a>
              </p>
              <p>
                <strong className="text-foreground">Strona:</strong>{" "}
                {marketingSiteUrl.replace("https://", "")}
              </p>
            </div>
            <p>
              Nie wyznaczyliśmy inspektora ochrony danych, bo nie mamy takiego
              obowiązku. We wszystkich sprawach objętych tą polityką pisz na
              adres podany wyżej.
            </p>
          </Clause>

          <Clause
            id="scope"
            number="02"
            title="Co obejmuje ta polityka, a czego nie"
          >
            <p>Ta polityka dotyczy stron, które prowadzimy:</p>
            <Bullets
              items={[
                <>
                  <strong className="text-foreground">
                    {marketingSiteUrl.replace("https://", "")}
                  </strong>{" "}
                  – ta strona razem z blogiem.
                </>,
                <>
                  <strong className="text-foreground">
                    docs.classifyre.com
                  </strong>{" "}
                  – strona z dokumentacją.
                </>,
                <>
                  <strong className="text-foreground">
                    showcase.classifyre.com
                  </strong>{" "}
                  – publiczna wersja pokazowa tylko do odczytu, opisana w sekcji
                  08.
                </>,
              ]}
            />
            <p>
              <strong className="text-foreground">Nie</strong> dotyczy natomiast
              samego oprogramowania Classifyre. Classifyre to oprogramowanie na
              licencji Apache-2.0, które instalujesz i uruchamiasz na własnych
              maszynach lub we własnym klastrze. Taka instalacja komunikuje się
              z twoją infrastrukturą, a nie z nami: nie dostajemy z niej żadnej
              telemetrii, wyników skanów, dokumentów ani kont użytkowników.
              Administratorem danych we własnej instalacji jesteś ty, a my w
              ogóle nie uczestniczymy w przetwarzaniu.
            </p>
          </Clause>

          <Clause id="what-we-collect" number="03" title="Co zbieramy">
            <p>
              <strong className="text-foreground">Logi serwera.</strong> Jak
              przy każdym serwerze WWW, nasz dostawca hostingu zapisuje żądania:
              adres IP, czas, żądaną stronę, adres strony odsyłającej i
              identyfikator przeglądarki (user agent). Służą do utrzymania
              strony i wykrywania nadużyć. Nie łączymy ich z opisanymi niżej
              danymi analitycznymi.
            </p>
            <p>
              <strong className="text-foreground">
                Analityka, jeśli się zgodzisz.
              </strong>{" "}
              Po akceptacji analitycznych plików cookie zapisujemy, które strony
              są czytane, w jakiej kolejności i jak długo, skąd mniej więcej (z
              dokładnością do kraju) i na jakim urządzeniu. Na tej podstawie
              decydujemy, o czym pisać i co opisać w dokumentacji. Nie tworzymy
              profili reklamowych, nie korzystamy z sieci reklamowych i niczego
              z tego nie sprzedajemy ani nie wynajmujemy.
            </p>
            <p>
              Nie prosimy o założenie konta, a na tych stronach nie ma
              logowania. Jeśli do nas napiszesz, mamy oczywiście twój adres
              e-mail: przechowujemy korespondencję i nic poza nią.
            </p>
          </Clause>

          <Clause id="cookies" number="04" title="Jakich plików cookie używamy">
            <p>
              Niezbędne wpisy zapisujemy bez pytania, bo to dzięki nim twoje
              wybory są pamiętane. Na taki wąski wyjątek pozwala dyrektywa
              ePrivacy. Analityczne pliki cookie pojawiają się dopiero wtedy,
              gdy klikniesz „Akceptuj”.
            </p>

            <div className="overflow-x-auto border-2 border-border">
              <table className="w-full min-w-[38rem] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b-2 border-border bg-muted/40">
                    {[
                      "Nazwa",
                      "Kategoria",
                      "Cel",
                      "Dostawca",
                      "Okres przechowywania",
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
                            cookie.category === "Niezbędne"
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

            <p>Zdanie możesz zmienić w każdej chwili, jednym kliknięciem:</p>
            <div className="flex flex-wrap items-center gap-3 border-2 border-border bg-muted/30 p-5">
              <CookieSettingsButton
                label={translate("pl", "footer.cookieSettings")}
                className="h-9 cursor-pointer border-2 border-accent bg-accent px-4 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-black transition-colors hover:bg-transparent hover:text-foreground hover:no-underline"
              />
              <span className="text-sm leading-6">
                Ponownie otwiera baner zgody, w którym możesz zaakceptować lub
                odrzucić cookies.
              </span>
            </div>
            <p>
              Także twoja przeglądarka może zablokować lub usunąć wszystkie
              pliki cookie, a Google udostępnia{" "}
              <ExternalLink href="https://tools.google.com/dlpage/gaoptout">
                dodatek do przeglądarki, który blokuje Google Analytics
              </ExternalLink>
              . Odmowa nic cię tu nie kosztuje: w obu przypadkach każda strona
              działa tak samo.
            </p>
          </Clause>

          <Clause id="legal-basis" number="05" title="Podstawa prawna">
            <Bullets
              items={[
                <>
                  <strong className="text-foreground">
                    Zgoda (art. 6 ust. 1 lit. a RODO)
                  </strong>{" "}
                  dla analitycznych plików cookie i wszystkiego, co zbierają.
                  Pytamy, zanim cokolwiek się wczyta, „Odrzuć” to jedno
                  kliknięcie tuż obok „Akceptuj”, a odmowa nie ma dla ciebie
                  żadnych konsekwencji.
                </>,
                <>
                  <strong className="text-foreground">
                    Prawnie uzasadniony interes (art. 6 ust. 1 lit. f RODO)
                  </strong>{" "}
                  dla logów serwera i zapobiegania nadużyciom. Tym interesem
                  jest utrzymanie publicznej strony dostępnej i chronionej przed
                  atakami.
                </>,
                <>
                  <strong className="text-foreground">
                    Obowiązek prawny (art. 6 ust. 1 lit. c RODO)
                  </strong>{" "}
                  tam, gdzie prawo wymaga od nas przechowania lub udostępnienia
                  określonych danych.
                </>,
              ]}
            />
          </Clause>

          <Clause id="processors" number="06" title="Kto jeszcze widzi dane">
            <p>
              Ta lista jest krótka celowo. Każda wymieniona tu firma to podmiot
              przetwarzający, który działa na nasze polecenie zgodnie z art. 28
              RODO.
            </p>
            <Bullets
              items={[
                <>
                  <strong className="text-foreground">PostHog</strong> –
                  analityka produktowa, skonfigurowana w{" "}
                  <strong className="text-foreground">regionie UE</strong>, więc
                  te zdarzenia pozostają w Unii Europejskiej. Zobacz{" "}
                  <ExternalLink href="https://posthog.com/privacy">
                    politykę prywatności PostHog
                  </ExternalLink>
                  .
                </>,
                <>
                  <strong className="text-foreground">
                    Google Analytics 4
                  </strong>{" "}
                  (Google Ireland Ltd.) – statystyki odsłon. Google może
                  przekazywać dane do Stanów Zjednoczonych na podstawie Ram
                  ochrony danych UE–USA (EU–US Data Privacy Framework) i
                  standardowych klauzul umownych. Zobacz,{" "}
                  <ExternalLink href="https://policies.google.com/technologies/partner-sites">
                    jak Google wykorzystuje dane ze stron, które korzystają z
                    jego usług
                  </ExternalLink>
                  .
                </>,
                <>
                  <strong className="text-foreground">
                    Nasz dostawca hostingu
                  </strong>{" "}
                  – udostępnia strony i przechowuje logi żądań opisane w sekcji
                  03.
                </>,
              ]}
            />
            <p>
              Nikt więcej. Nie sprzedajemy danych osobowych, nigdy ich nie
              sprzedawaliśmy, a na tych stronach nie ma integracji z sieciami
              reklamowymi ani brokerami danych.
            </p>
          </Clause>

          <Clause
            id="retention"
            number="07"
            title="Jak długo przechowujemy dane"
          >
            <Bullets
              items={[
                <>
                  <strong className="text-foreground">Dane analityczne:</strong>{" "}
                  do 14 miesięcy w Google Analytics i do 12 miesięcy w PostHog,
                  potem zostają tylko zagregowane liczby.
                </>,
                <>
                  <strong className="text-foreground">Logi serwera:</strong>{" "}
                  zwykle 30 dni, dłużej tylko na czas wyjaśniania konkretnego
                  incydentu.
                </>,
                <>
                  <strong className="text-foreground">
                    E-maile, które do nas wysyłasz:
                  </strong>{" "}
                  tak długo, jak trwa rozmowa, a później tylko wtedy, gdy mamy
                  powód, by je zachować.
                </>,
              ]}
            />
          </Clause>

          <Clause
            id="self-hosted"
            number="08"
            title="Instalacje self-hosted i wersja pokazowa"
          >
            <p>
              <strong className="text-foreground">Twoja instalacja.</strong>{" "}
              Instancja Classifyre, którą prowadzisz w Dockerze, Kubernetes lub
              inaczej, nigdy się z nami nie łączy. Nie ma sprawdzania licencji,
              sygnałów o użyciu ani zgłaszania nam awarii. Wszystko, co skanuje,
              zostaje w twojej bazie danych, a administratorem tych danych
              jesteś ty. Oprogramowanie jest udostępniane na licencji
              Apache-2.0, która określa też warunki gwarancji i
              odpowiedzialności. Nic na tej stronie ich nie rozszerza.
            </p>
            <p>
              <strong className="text-foreground">
                Publiczna wersja pokazowa.
              </strong>{" "}
              <ExternalLink href={showcaseUrlFor("pl")}>
                showcase.classifyre.com
              </ExternalLink>{" "}
              to celowo publiczna instancja tylko do odczytu. Prowadzimy ją, aby
              każdy mógł się rozejrzeć, zanim cokolwiek zainstaluje. To witryna
              sklepowa, a nie sejf: traktuj wszystko, co w niej jest, jako
              publiczne i nie przesyłaj tam prawdziwych danych osobowych, danych
              logowania ani niczego poufnego. Możemy ją zresetować bez
              uprzedzenia.
            </p>
          </Clause>

          <Clause id="your-rights" number="09" title="Twoje prawa">
            <p>
              Na podstawie RODO możesz zażądać kopii swoich danych osobowych,
              ich sprostowania, usunięcia lub ograniczenia przetwarzania,
              otrzymać je w formacie nadającym się do przeniesienia i wnieść
              sprzeciw wobec przetwarzania. Gdy podstawą jest zgoda, możesz ją
              wycofać w dowolnym momencie przyciskiem w sekcji 04. Nie wpływa to
              na zgodność z prawem przetwarzania, którego dokonano przed jej
              wycofaniem.
            </p>
            <p>
              Napisz na{" "}
              <a
                href={`mailto:${operator.email}`}
                className="text-foreground underline decoration-accent decoration-2 underline-offset-2 hover:text-accent"
              >
                {operator.email}
              </a>
              . Odpowiadamy w ciągu miesiąca. Żądania są bezpłatne, chyba że są
              ewidentnie nadmierne.
            </p>
            <p>
              Masz też prawo wnieść skargę do organu nadzorczego. W Austrii jest
              nim{" "}
              <ExternalLink href="https://www.dsb.gv.at/">
                Datenschutzbehörde
              </ExternalLink>
              , a w pozostałych krajach EOG właściwy organ krajowy znajdziesz na
              liście{" "}
              <ExternalLink href="https://edpb.europa.eu/about-edpb/about-edpb/members_en">
                Europejskiej Rady Ochrony Danych
              </ExternalLink>
              .
            </p>
          </Clause>

          <Clause id="children" number="10" title="Dzieci">
            <p>
              Te strony to dokumentacja i marketing oprogramowania
              infrastrukturalnego. Nie są skierowane do dzieci i świadomie nie
              zbieramy danych osób poniżej 16 lat. Jeśli uważasz, że dziecko
              przesłało nam dane osobowe, daj nam znać, a je usuniemy.
            </p>
          </Clause>

          <Clause id="changes" number="11" title="Zmiany tej polityki">
            <p>
              Gdy istotnie zmienia się to, co zbieramy, aktualizujemy tę stronę,
              zmieniamy datę u góry i kasujemy zapisaną zgodę. Baner pyta wtedy
              od nowa, zamiast opierać się na odpowiedzi, która dotyczyła czegoś
              innego. Poprawki redakcyjne tego nie powodują.
            </p>
            <p className="text-sm">Ostatnia aktualizacja: {lastUpdated}.</p>
          </Clause>
        </div>
      </SectionShell>
    </main>
  );
}
