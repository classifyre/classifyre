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
 * Politique de confidentialité et de cookies des sites publics de Classifyre.
 *
 * Two things this page is deliberately careful about:
 *
 * 1. **It covers the websites, not the software.** Whoever runs Classifyre is
 *    the controller of that deployment; we are not a party to it.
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
  country: "Autriche, Union européenne",
  email: contactEmail,
};

const lastUpdated = "4 août 2026";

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
  category: "Essentiel" | "Mesure d’audience";
}[] = [
  {
    name: "classifyre-cookie-consent",
    purpose:
      "Enregistre votre réponse au bandeau de cookies pour ne pas vous la redemander à chaque page.",
    provider: "Classifyre (cookie interne)",
    retention: "6 mois",
    category: "Essentiel",
  },
  {
    name: "classifyre-blog-theme-v2",
    purpose:
      "Mémorise le mode clair ou sombre. Conservé dans le stockage local de votre navigateur, envoyé nulle part.",
    provider: "Classifyre (stockage interne)",
    retention: "Jusqu’à ce que vous effaciez les données du site",
    category: "Essentiel",
  },
  {
    name: "_ga, _ga_*",
    purpose:
      "Google Analytics : distingue un navigateur d’un autre pour ne pas compter deux fois la même visite.",
    provider: "Google Ireland Ltd.",
    retention: "24 mois au maximum",
    category: "Mesure d’audience",
  },
  {
    name: "ph_*",
    purpose:
      "PostHog : reconnaît un navigateur déjà venu pour qu’une suite de pages vues compte comme une seule visite.",
    provider: "PostHog (région UE)",
    retention: "12 mois au maximum",
    category: "Mesure d’audience",
  },
];

export default function PrivacyPageFr() {
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 sm:px-6 lg:px-8">
      <PageHero
        eyebrow="Confidentialité"
        title={
          <>
            Confidentialité
            <br />
            <span className="inline-block bg-accent px-[0.12em] text-black">
              et cookies
            </span>
          </>
        }
        lede={
          <>
            En bref : ce site compte les pages vues, et seulement si vous avez
            dit oui. Quant au logiciel, vous l’exécutez sur vos propres
            machines : il ne nous envoie rien, jamais, et nous ne voyons jamais
            ce que vous scannez avec.
          </>
        }
        aside={
          <div className="flex flex-col gap-3">
            <div className="border-2 border-white/20 bg-white/[0.04] p-5">
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-white/50">
                S’applique à
              </p>
              <p className="mt-2 text-white/78">
                www.classifyre.com et docs.classifyre.com
              </p>
            </div>
            <div className="border-2 border-white/20 bg-white/[0.04] p-5">
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-white/50">
                Dernière mise à jour
              </p>
              <p className="mt-2 text-white/78">{lastUpdated}</p>
            </div>
          </div>
        }
      />

      <SectionShell>
        <div className="mx-auto max-w-3xl space-y-10">
          <p className="text-lg leading-8 text-muted-foreground">
            Cette politique explique ce que les sites de Classifyre collectent,
            pourquoi, et ce que vous pouvez y faire. Elle est écrite pour être
            lue, pas pour être endurée, et elle décrit ce que fait réellement le
            code de ces sites. Ce code source est{" "}
            <ExternalLink href={repoUrl}>public</ExternalLink> : vous pouvez
            vérifier.
          </p>

          <Clause id="who-we-are" number="01" title="Qui nous sommes">
            <p>
              {operator.tradingName} est un projet open source exploité depuis
              l’{operator.country}. Pour les sites décrits ci-dessous, nous
              sommes le responsable du traitement au sens du règlement général
              sur la protection des données (RGPD).
            </p>
            <div className="border-2 border-border bg-muted/30 p-5 text-sm leading-6">
              <p>
                <strong className="text-foreground">Exploitant :</strong>{" "}
                {operator.legalName ?? operator.tradingName}
              </p>
              {operator.postalAddress ? (
                <p>
                  <strong className="text-foreground">Adresse :</strong>{" "}
                  {operator.postalAddress}
                </p>
              ) : null}
              <p>
                <strong className="text-foreground">E-mail :</strong>{" "}
                <a
                  href={`mailto:${operator.email}`}
                  className="text-foreground underline decoration-accent decoration-2 underline-offset-2 hover:text-accent"
                >
                  {operator.email}
                </a>
              </p>
              <p>
                <strong className="text-foreground">Site web :</strong>{" "}
                {marketingSiteUrl.replace("https://", "")}
              </p>
            </div>
            <p>
              Nous n’avons pas désigné de délégué à la protection des données ;
              nous n’y sommes pas tenus. Pour tout ce qui relève de cette
              politique, écrivez à l’adresse ci-dessus.
            </p>
          </Clause>

          <Clause
            id="scope"
            number="02"
            title="Ce que cette politique couvre, et ce qu’elle ne couvre pas"
          >
            <p>Cette politique couvre les sites que nous exploitons :</p>
            <Bullets
              items={[
                <>
                  <strong className="text-foreground">
                    {marketingSiteUrl.replace("https://", "")}
                  </strong>{" "}
                  – ce site, blog compris.
                </>,
                <>
                  <strong className="text-foreground">
                    docs.classifyre.com
                  </strong>{" "}
                  – le site de documentation.
                </>,
                <>
                  <strong className="text-foreground">
                    showcase.classifyre.com
                  </strong>{" "}
                  – la démo publique en lecture seule, traitée à la section 08.
                </>,
              ]}
            />
            <p>
              Elle ne couvre <strong className="text-foreground">pas</strong> le
              logiciel Classifyre lui-même. Classifyre est un logiciel sous
              licence Apache-2.0 que vous installez et exécutez sur vos propres
              machines ou dans votre propre cluster. Votre déploiement
              communique alors avec votre infrastructure, pas avec nous : nous
              n’en recevons ni télémétrie, ni résultats de scan, ni documents,
              ni comptes d’utilisateur. Pour votre propre déploiement, vous êtes
              le responsable du traitement, et nous n’intervenons à aucun titre
              dans ce traitement.
            </p>
          </Clause>

          <Clause
            id="what-we-collect"
            number="03"
            title="Ce que nous collectons"
          >
            <p>
              <strong className="text-foreground">Journaux du serveur.</strong>{" "}
              Comme tout serveur web, celui de notre hébergeur enregistre les
              requêtes : adresse IP, heure, page demandée, page d’origine
              (referrer) et user-agent du navigateur. Ces journaux servent à
              maintenir le site en ligne et à repérer les abus ; ils ne sont pas
              rapprochés des données d’audience ci-dessous.
            </p>
            <p>
              <strong className="text-foreground">
                Mesure d’audience, si vous l’acceptez.
              </strong>{" "}
              Si vous acceptez les cookies de mesure d’audience, nous
              enregistrons quelles pages sont lues, dans quel ordre, pendant
              combien de temps, approximativement d’où (à l’échelle du pays) et
              sur quel type d’appareil. Cela nous aide à décider quoi écrire et
              quoi documenter. Nous n’établissons pas de profils publicitaires,
              nous n’exploitons aucune régie publicitaire et nous ne vendons ni
              ne louons aucune de ces données.
            </p>
            <p>
              Nous ne demandons pas de compte, et ces sites n’ont pas d’espace
              de connexion. Si vous nous écrivez, nous avons évidemment votre
              e-mail : nous conservons la correspondance, et rien de plus.
            </p>
          </Clause>

          <Clause
            id="cookies"
            number="04"
            title="Les cookies que nous déposons"
          >
            <p>
              Les éléments essentiels sont déposés sans vous le demander, car ce
              sont eux qui gardent vos propres choix en mémoire : c’est
              l’exemption étroite que permet la directive « vie privée et
              communications électroniques » (ePrivacy). Les cookies de mesure
              d’audience ne sont déposés qu’après un clic sur « Accepter ».
            </p>

            <div className="overflow-x-auto border-2 border-border">
              <table className="w-full min-w-[38rem] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b-2 border-border bg-muted/40">
                    {[
                      "Nom",
                      "Catégorie",
                      "Finalité",
                      "Fournisseur",
                      "Durée de conservation",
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
                            cookie.category === "Essentiel"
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

            <p>Vous pouvez changer d’avis à tout moment, en un clic :</p>
            <div className="flex flex-wrap items-center gap-3 border-2 border-border bg-muted/30 p-5">
              <CookieSettingsButton
                label={translate("fr", "footer.cookieSettings")}
                className="h-9 cursor-pointer border-2 border-accent bg-accent px-4 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-black transition-colors hover:bg-transparent hover:text-foreground hover:no-underline"
              />
              <span className="text-sm leading-6">
                Rouvre le bandeau de consentement pour vous permettre d’accepter
                ou de refuser de nouveau.
              </span>
            </div>
            <p>
              Votre navigateur peut aussi bloquer ou supprimer tous les cookies,
              et Google publie un{" "}
              <ExternalLink href="https://tools.google.com/dlpage/gaoptout">
                module complémentaire de désactivation de Google Analytics
              </ExternalLink>
              . Refuser ne vous coûte rien ici : chaque page fonctionne
              exactement de la même façon dans les deux cas.
            </p>
          </Clause>

          <Clause id="legal-basis" number="05" title="Base légale">
            <Bullets
              items={[
                <>
                  <strong className="text-foreground">
                    Consentement (article 6, paragraphe 1, point a), du RGPD)
                  </strong>{" "}
                  pour les cookies de mesure d’audience et tout ce qu’ils
                  collectent. Nous demandons avant tout chargement, « Refuser »
                  se fait en un clic, juste à côté d’« Accepter », et un refus
                  n’a aucune conséquence pour vous.
                </>,
                <>
                  <strong className="text-foreground">
                    Intérêts légitimes (article 6, paragraphe 1, point f), du
                    RGPD)
                  </strong>{" "}
                  pour les journaux du serveur et la prévention des abus :
                  l’intérêt poursuivi est de maintenir un site public disponible
                  et à l’abri des attaques.
                </>,
                <>
                  <strong className="text-foreground">
                    Obligation légale (article 6, paragraphe 1, point c), du
                    RGPD)
                  </strong>{" "}
                  lorsque la loi nous impose de conserver ou de produire un
                  élément.
                </>,
              ]}
            />
          </Clause>

          <Clause id="processors" number="06" title="Qui d’autre y a accès">
            <p>
              Cette liste est courte, et c’est voulu. Chaque nom cité ici est un
              sous-traitant qui agit sur nos instructions au sens de
              l’article 28 du RGPD.
            </p>
            <Bullets
              items={[
                <>
                  <strong className="text-foreground">PostHog</strong> : analyse
                  d’usage, configurée sur sa{" "}
                  <strong className="text-foreground">région UE</strong>, de
                  sorte que ces événements restent dans l’Union européenne. Voir
                  la{" "}
                  <ExternalLink href="https://posthog.com/privacy">
                    politique de confidentialité de PostHog
                  </ExternalLink>
                  .
                </>,
                <>
                  <strong className="text-foreground">
                    Google Analytics 4
                  </strong>{" "}
                  (Google Ireland Ltd.) : statistiques de pages vues. Google
                  peut transférer des données vers les États-Unis en vertu du
                  cadre de protection des données UE–États-Unis (Data Privacy
                  Framework) et de clauses contractuelles types. Voir{" "}
                  <ExternalLink href="https://policies.google.com/technologies/partner-sites">
                    comment Google utilise les données des sites qui font appel
                    à ses services
                  </ExternalLink>
                  .
                </>,
                <>
                  <strong className="text-foreground">Notre hébergeur</strong> :
                  il sert les pages et conserve les journaux de requêtes décrits
                  à la section 03.
                </>,
              ]}
            />
            <p>
              Personne d’autre. Nous ne vendons pas de données à caractère
              personnel, nous n’en avons jamais vendu, et ces sites n’intègrent
              aucun service de publicité ni de courtage de données.
            </p>
          </Clause>

          <Clause
            id="retention"
            number="07"
            title="Combien de temps nous les conservons"
          >
            <Bullets
              items={[
                <>
                  <strong className="text-foreground">
                    Données d’audience :
                  </strong>{" "}
                  14 mois au maximum dans Google Analytics, 12 mois au maximum
                  dans PostHog, après quoi seuls restent des totaux agrégés.
                </>,
                <>
                  <strong className="text-foreground">
                    Journaux du serveur :
                  </strong>{" "}
                  en général 30 jours, plus longtemps uniquement pendant
                  l’examen d’un incident précis.
                </>,
                <>
                  <strong className="text-foreground">
                    E-mails que vous nous envoyez :
                  </strong>{" "}
                  tant que l’échange est en cours, et ensuite seulement si nous
                  avons une raison de les conserver.
                </>,
              ]}
            />
          </Clause>

          <Clause
            id="self-hosted"
            number="08"
            title="Déploiements auto-hébergés et démo en ligne"
          >
            <p>
              <strong className="text-foreground">
                Votre propre installation.
              </strong>{" "}
              Une instance de Classifyre que vous exploitez, avec Docker,
              Kubernetes ou autrement, ne nous contacte jamais. Il n’y a ni
              contrôle de licence, ni signal d’utilisation, ni rapport de
              plantage envoyé chez nous. Tout ce qu’elle scanne reste dans votre
              base de données, et vous en êtes le responsable du traitement. Le
              logiciel est fourni sous licence Apache-2.0, qui comprend ses
              conditions de garantie et de responsabilité ; rien sur cette page
              ne s’y ajoute.
            </p>
            <p>
              <strong className="text-foreground">
                La démo publique en ligne.
              </strong>{" "}
              <ExternalLink href={showcaseUrlFor("fr")}>
                showcase.classifyre.com
              </ExternalLink>{" "}
              est une instance volontairement publique, en lecture seule, que
              nous exploitons pour que chacun puisse faire le tour avant
              d’installer quoi que ce soit. C’est une vitrine, pas un
              coffre-fort : considérez tout ce qui s’y trouve comme public, et
              n’y déposez ni vraies données à caractère personnel, ni
              identifiants, ni quoi que ce soit de confidentiel. Nous pouvons la
              réinitialiser sans préavis.
            </p>
          </Clause>

          <Clause id="your-rights" number="09" title="Vos droits">
            <p>
              Le RGPD vous permet de nous demander une copie de vos données à
              caractère personnel, leur rectification, leur effacement ou la
              limitation de leur traitement, de vous opposer à ce traitement, ou
              de recevoir ces données dans un format portable. Lorsque nous nous
              fondons sur votre consentement, vous pouvez le retirer à tout
              moment, avec le bouton de la section 04, sans que cela compromette
              la licéité du traitement effectué avant ce retrait.
            </p>
            <p>
              Écrivez à{" "}
              <a
                href={`mailto:${operator.email}`}
                className="text-foreground underline decoration-accent decoration-2 underline-offset-2 hover:text-accent"
              >
                {operator.email}
              </a>
              . Nous répondons dans un délai d’un mois. Les demandes sont
              gratuites, sauf si elles sont manifestement excessives.
            </p>
            <p>
              Vous avez également le droit d’introduire une réclamation auprès
              d’une autorité de contrôle. En Autriche, il s’agit de la{" "}
              <ExternalLink href="https://www.dsb.gv.at/">
                Datenschutzbehörde
              </ExternalLink>
              . Ailleurs dans l’EEE, vous trouverez votre autorité nationale
              dans la liste du{" "}
              <ExternalLink href="https://edpb.europa.eu/about-edpb/about-edpb/members_fr">
                Comité européen de la protection des données
              </ExternalLink>
              .
            </p>
          </Clause>

          <Clause id="children" number="10" title="Enfants">
            <p>
              Ces sites présentent et documentent un logiciel d’infrastructure ;
              ils ne s’adressent pas aux enfants, et nous ne collectons pas
              sciemment de données concernant des personnes de moins de 16 ans.
              Si vous pensez qu’un enfant nous a transmis des données à
              caractère personnel, prévenez-nous et nous les supprimerons.
            </p>
          </Clause>

          <Clause
            id="changes"
            number="11"
            title="Modifications de cette politique"
          >
            <p>
              Lorsque ce que nous collectons change de façon substantielle, nous
              mettons cette page à jour, nous modifions la date affichée en haut
              et nous réinitialisons le consentement enregistré : le bandeau
              vous pose alors de nouveau la question, au lieu de s’appuyer sur
              une réponse donnée à propos d’autre chose. Les corrections
              rédactionnelles n’ont pas cet effet.
            </p>
            <p className="text-sm">Dernière mise à jour : {lastUpdated}.</p>
          </Clause>
        </div>
      </SectionShell>
    </main>
  );
}
