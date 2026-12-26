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
  country: "Austria, Unione europea",
  email: contactEmail,
};

const lastUpdated = "4 agosto 2026";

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
  category: "Necessario" | "Analitico";
}[] = [
  {
    name: "classifyre-cookie-consent",
    purpose:
      "Salva la tua risposta al banner dei cookie, così la domanda non viene ripetuta a ogni pagina.",
    provider: "Classifyre (prima parte)",
    retention: "6 mesi",
    category: "Necessario",
  },
  {
    name: "classifyre-blog-theme-v2",
    purpose:
      "Ricorda la modalità chiara o scura. Si trova nel local storage del tuo browser e non viene inviato da nessuna parte.",
    provider: "Classifyre (prima parte)",
    retention: "Finché non cancelli i dati del sito",
    category: "Necessario",
  },
  {
    name: "_ga, _ga_*",
    purpose:
      "Google Analytics: distingue un browser dall’altro, così le visite non vengono contate due volte.",
    provider: "Google Ireland Ltd.",
    retention: "Fino a 24 mesi",
    category: "Analitico",
  },
  {
    name: "ph_*",
    purpose:
      "PostHog: riconosce un browser che ritorna, così una serie di pagine viste risulta come un’unica visita.",
    provider: "PostHog (regione UE)",
    retention: "Fino a 12 mesi",
    category: "Analitico",
  },
];

export default function PrivacyPageIt() {
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 sm:px-6 lg:px-8">
      <PageHero
        eyebrow="Privacy"
        title={
          <>
            Informativa su
            <br />
            <span className="inline-block bg-accent px-[0.12em] text-black">
              privacy e cookie
            </span>
          </>
        }
        lede={
          <>
            In breve: questo sito conta le pagine viste, e solo dopo il tuo sì.
            Il software lo esegui sulle tue macchine: non ci invia nulla, mai, e
            noi non vediamo mai che cosa scansioni.
          </>
        }
        aside={
          <div className="flex flex-col gap-3">
            <div className="border-2 border-white/20 bg-white/[0.04] p-5">
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-white/50">
                Si applica a
              </p>
              <p className="mt-2 text-white/78">
                www.classifyre.com e docs.classifyre.com
              </p>
            </div>
            <div className="border-2 border-white/20 bg-white/[0.04] p-5">
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-white/50">
                Ultimo aggiornamento
              </p>
              <p className="mt-2 text-white/78">{lastUpdated}</p>
            </div>
          </div>
        }
      />

      <SectionShell>
        <div className="mx-auto max-w-3xl space-y-10">
          <p className="text-lg leading-8 text-muted-foreground">
            Questa informativa spiega che cosa raccolgono i siti di Classifyre,
            perché, e che cosa puoi fare al riguardo. È scritta per essere
            letta, non per mettere alla prova la tua pazienza, e descrive ciò
            che il codice di questi siti fa davvero: il sorgente è{" "}
            <ExternalLink href={repoUrl}>pubblico</ExternalLink>, quindi puoi
            verificare.
          </p>

          <Clause id="who-we-are" number="01" title="Chi siamo">
            <p>
              {operator.tradingName} è un progetto open source gestito in{" "}
              {operator.country}. Per i siti descritti di seguito siamo il
              titolare del trattamento ai sensi del Regolamento generale sulla
              protezione dei dati (GDPR).
            </p>
            <div className="border-2 border-border bg-muted/30 p-5 text-sm leading-6">
              <p>
                <strong className="text-foreground">Gestore:</strong>{" "}
                {operator.legalName ?? operator.tradingName}
              </p>
              {operator.postalAddress ? (
                <p>
                  <strong className="text-foreground">Indirizzo:</strong>{" "}
                  {operator.postalAddress}
                </p>
              ) : null}
              <p>
                <strong className="text-foreground">Email:</strong>{" "}
                <a
                  href={`mailto:${operator.email}`}
                  className="text-foreground underline decoration-accent decoration-2 underline-offset-2 hover:text-accent"
                >
                  {operator.email}
                </a>
              </p>
              <p>
                <strong className="text-foreground">Sito web:</strong>{" "}
                {marketingSiteUrl.replace("https://", "")}
              </p>
            </div>
            <p>
              Non abbiamo designato un responsabile della protezione dei dati
              (RPD, o DPO), perché non siamo tenuti a farlo. Per tutto ciò che
              riguarda questa informativa scrivi all’indirizzo qui sopra.
            </p>
          </Clause>

          <Clause id="scope" number="02" title="Che cosa copre e che cosa no">
            <p>Questa informativa riguarda i siti che gestiamo:</p>
            <Bullets
              items={[
                <>
                  <strong className="text-foreground">
                    {marketingSiteUrl.replace("https://", "")}
                  </strong>
                  : questo sito, compreso il blog.
                </>,
                <>
                  <strong className="text-foreground">
                    docs.classifyre.com
                  </strong>
                  : il sito della documentazione.
                </>,
                <>
                  <strong className="text-foreground">
                    showcase.classifyre.com
                  </strong>
                  : lo showcase pubblico in sola lettura, trattato nella sezione
                  08.
                </>,
              ]}
            />
            <p>
              <strong className="text-foreground">Non</strong> riguarda invece
              il software Classifyre in sé. Classifyre è un software con licenza
              Apache-2.0 che installi ed esegui sulle tue macchine o nel tuo
              cluster. In quel caso l’installazione comunica con la tua
              infrastruttura e non con noi: non riceviamo telemetria, risultati
              delle scansioni, documenti né account utente. Per la tua
              installazione il titolare del trattamento sei tu, e noi non
              partecipiamo in alcun modo al trattamento.
            </p>
          </Clause>

          <Clause id="what-we-collect" number="03" title="Che cosa raccogliamo">
            <p>
              <strong className="text-foreground">Log del server.</strong> Come
              ogni server web, il nostro provider di hosting registra le
              richieste: indirizzo IP, ora, pagina richiesta, referrer e user
              agent del browser. Questi dati servono a mantenere il sito in
              funzione e a individuare gli abusi, e non vengono combinati con i
              dati analitici descritti sotto.
            </p>
            <p>
              <strong className="text-foreground">Analisi, se accetti.</strong>{" "}
              Se accetti i cookie analitici registriamo quali pagine vengono
              lette, in che ordine, per quanto tempo, all’incirca da dove (a
              livello di paese) e con che tipo di dispositivo. Questi dati ci
              servono per decidere che cosa scrivere e che cosa documentare. Non
              creiamo profili pubblicitari, non usiamo reti pubblicitarie e non
              vendiamo né affittiamo nulla di tutto ciò.
            </p>
            <p>
              Non chiediamo di creare un account e su questi siti non c’è un
              login. Se ci scrivi via email, ovviamente abbiamo la tua email:
              conserviamo la corrispondenza e nient’altro.
            </p>
          </Clause>

          <Clause id="cookies" number="04" title="I cookie che usiamo">
            <p>
              Gli elementi necessari vengono salvati senza chiedere, perché sono
              quelli che fanno valere le tue scelte: è la ristretta eccezione
              ammessa dalla direttiva ePrivacy. I cookie analitici vengono
              impostati solo dopo che hai premuto «Accetta».
            </p>

            <div className="overflow-x-auto border-2 border-border">
              <table className="w-full min-w-[38rem] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b-2 border-border bg-muted/40">
                    {[
                      "Nome",
                      "Categoria",
                      "Finalità",
                      "Fornitore",
                      "Conservazione",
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
                            cookie.category === "Necessario"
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

            <p>Puoi cambiare idea in qualsiasi momento, con un clic:</p>
            <div className="flex flex-wrap items-center gap-3 border-2 border-border bg-muted/30 p-5">
              <CookieSettingsButton
                label={translate("it", "footer.cookieSettings")}
                className="h-9 cursor-pointer border-2 border-accent bg-accent px-4 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-black transition-colors hover:bg-transparent hover:text-foreground hover:no-underline"
              />
              <span className="text-sm leading-6">
                Riapre il banner del consenso, così puoi accettare o rifiutare
                di nuovo.
              </span>
            </div>
            <p>
              Anche il tuo browser può bloccare o eliminare tutti i cookie, e
              Google offre un{" "}
              <ExternalLink href="https://tools.google.com/dlpage/gaoptout">
                componente aggiuntivo per disattivare Google Analytics
              </ExternalLink>
              . Rifiutare qui non ti costa nulla: ogni pagina funziona allo
              stesso modo in entrambi i casi.
            </p>
          </Clause>

          <Clause id="legal-basis" number="05" title="Base giuridica">
            <Bullets
              items={[
                <>
                  <strong className="text-foreground">
                    Consenso (art. 6, par. 1, lett. a) del GDPR)
                  </strong>{" "}
                  per i cookie analitici e tutto ciò che raccolgono. Lo
                  chiediamo prima di caricare qualsiasi cosa, «Rifiuta» richiede
                  un clic e si trova accanto ad «Accetta», e il rifiuto non ha
                  conseguenze per te.
                </>,
                <>
                  <strong className="text-foreground">
                    Legittimo interesse (art. 6, par. 1, lett. f) del GDPR)
                  </strong>{" "}
                  per i log del server e la prevenzione degli abusi: l’interesse
                  è mantenere un sito pubblico disponibile e al riparo dagli
                  attacchi.
                </>,
                <>
                  <strong className="text-foreground">
                    Obbligo legale (art. 6, par. 1, lett. c) del GDPR)
                  </strong>{" "}
                  quando la legge ci impone di conservare o esibire qualcosa.
                </>,
              ]}
            />
          </Clause>

          <Clause id="processors" number="06" title="Chi altro vede i dati">
            <p>
              Questo elenco è breve di proposito. Ogni nome qui indicato è un
              responsabile del trattamento che agisce su nostra istruzione ai
              sensi dell’art. 28 del GDPR.
            </p>
            <Bullets
              items={[
                <>
                  <strong className="text-foreground">PostHog</strong>: analisi
                  dell’uso, configurata sulla sua{" "}
                  <strong className="text-foreground">regione UE</strong>, così
                  questi eventi restano nell’Unione europea. Consulta l’
                  <ExternalLink href="https://posthog.com/privacy">
                    informativa sulla privacy di PostHog
                  </ExternalLink>
                  .
                </>,
                <>
                  <strong className="text-foreground">
                    Google Analytics 4
                  </strong>{" "}
                  (Google Ireland Ltd.): statistiche sulle pagine viste. Google
                  può trasferire dati negli Stati Uniti in base all’EU-US Data
                  Privacy Framework e alle clausole contrattuali tipo. Consulta{" "}
                  <ExternalLink href="https://policies.google.com/technologies/partner-sites">
                    come Google usa i dati dei siti che utilizzano i suoi
                    servizi
                  </ExternalLink>
                  .
                </>,
                <>
                  <strong className="text-foreground">
                    Il nostro provider di hosting
                  </strong>
                  : distribuisce le pagine e conserva i log delle richieste
                  descritti nella sezione 03.
                </>,
              ]}
            />
            <p>
              Nessun altro. Non vendiamo dati personali, non ne abbiamo mai
              venduti e su questi siti non ci sono integrazioni con reti
              pubblicitarie o data broker.
            </p>
          </Clause>

          <Clause
            id="retention"
            number="07"
            title="Per quanto tempo li conserviamo"
          >
            <Bullets
              items={[
                <>
                  <strong className="text-foreground">Dati analitici:</strong>{" "}
                  fino a 14 mesi in Google Analytics e fino a 12 mesi in
                  PostHog; dopo restano solo conteggi aggregati.
                </>,
                <>
                  <strong className="text-foreground">Log del server:</strong>{" "}
                  di norma 30 giorni, più a lungo solo durante l’analisi di un
                  incidente specifico.
                </>,
                <>
                  <strong className="text-foreground">
                    Email che ci invii:
                  </strong>{" "}
                  finché la conversazione è in corso, e in seguito solo se
                  abbiamo un motivo per conservarle.
                </>,
              ]}
            />
          </Clause>

          <Clause
            id="self-hosted"
            number="08"
            title="Installazioni self-hosted e showcase"
          >
            <p>
              <strong className="text-foreground">La tua installazione.</strong>{" "}
              Un’istanza di Classifyre gestita da te, con Docker, Kubernetes o
              altro, non ci contatta mai. Non ci sono controlli della licenza,
              segnali di utilizzo né segnalazioni di arresti anomali inviate a
              noi. Tutto ciò che scansiona resta nel tuo database, e il titolare
              del trattamento sei tu. Il software è fornito con licenza
              Apache-2.0, che contiene le relative condizioni di garanzia e
              responsabilità; nulla in questa pagina vi aggiunge qualcosa.
            </p>
            <p>
              <strong className="text-foreground">Lo showcase pubblico.</strong>{" "}
              <ExternalLink href={showcaseUrlFor("it")}>
                showcase.classifyre.com
              </ExternalLink>{" "}
              è un’istanza volutamente pubblica e in sola lettura, che gestiamo
              per permettere a tutti di dare un’occhiata prima di installare
              qualcosa. È una vetrina, non una cassaforte: considera pubblico
              tutto ciò che contiene e non caricarvi dati personali reali,
              credenziali o altro materiale riservato. Possiamo reimpostarla
              senza preavviso.
            </p>
          </Clause>

          <Clause id="your-rights" number="09" title="I tuoi diritti">
            <p>
              In base al GDPR puoi chiederci una copia dei tuoi dati personali,
              la loro rettifica o cancellazione, la limitazione del trattamento
              o la loro consegna in un formato portabile, e puoi opporti al
              trattamento. Quando ci basiamo sul consenso, puoi revocarlo in
              qualsiasi momento, con il pulsante nella sezione 04, senza
              pregiudicare la liceità del trattamento effettuato prima della
              revoca.
            </p>
            <p>
              Scrivi a{" "}
              <a
                href={`mailto:${operator.email}`}
                className="text-foreground underline decoration-accent decoration-2 underline-offset-2 hover:text-accent"
              >
                {operator.email}
              </a>
              . Rispondiamo entro un mese. Le richieste sono gratuite, salvo
              quelle manifestamente eccessive.
            </p>
            <p>
              Hai anche il diritto di proporre reclamo a un’autorità di
              controllo. In Austria è la{" "}
              <ExternalLink href="https://www.dsb.gv.at/">
                Datenschutzbehörde
              </ExternalLink>
              ; negli altri paesi del SEE trovi la tua autorità nazionale
              nell’elenco del{" "}
              <ExternalLink href="https://edpb.europa.eu/about-edpb/about-edpb/members_en">
                comitato europeo per la protezione dei dati
              </ExternalLink>
              .
            </p>
          </Clause>

          <Clause id="children" number="10" title="Minori">
            <p>
              Questi siti contengono documentazione e marketing per un software
              infrastrutturale; non si rivolgono ai minori e non raccogliamo
              consapevolmente dati di persone con meno di 16 anni. Se ritieni
              che un minore ci abbia inviato dati personali, comunicacelo e li
              cancelleremo.
            </p>
          </Clause>

          <Clause
            id="changes"
            number="11"
            title="Modifiche a questa informativa"
          >
            <p>
              Quando ciò che raccogliamo cambia in modo sostanziale, aggiorniamo
              questa pagina, cambiamo la data in alto e azzeriamo il consenso
              salvato: il banner te lo chiede di nuovo, invece di basarsi su una
              risposta che avevi dato per altro. Le correzioni redazionali non
              hanno questo effetto.
            </p>
            <p className="text-sm">Ultimo aggiornamento: {lastUpdated}.</p>
          </Clause>
        </div>
      </SectionShell>
    </main>
  );
}
