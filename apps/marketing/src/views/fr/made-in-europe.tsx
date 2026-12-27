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
    marker: "S’intégrer d’abord",
    title: "S’intègre à votre architecture existante",
    body: "Gardez vos pipelines ETL, vos bases de données, vos lakehouses Iceberg et Delta, votre fournisseur d’identité et vos outils BI. Classifyre se place par-dessus, sans vous imposer une migration coûteuse vers une autre plateforme.",
    href: "/fr/sources/",
    hrefLabel: "Voir les sources prises en charge",
  },
  {
    marker: "Souveraineté des données",
    title: "Tout reste dans votre infrastructure",
    body: "Classifyre est un logiciel auto-hébergé : vos données ne partent jamais vers un SaaS multi-tenant. Exécutez-le en local avec Docker, ou sur Kubernetes et OpenShift, sur site ou dans votre propre cloud. C’est votre équipe ou votre intégrateur qui l’exploite.",
    href: docs.deployment,
    hrefLabel: "Architecture de déploiement",
  },
  {
    marker: "Normes européennes",
    title: "Protection des données et sécurité par défaut",
    body: "Conçu en Autriche en tenant compte des attentes du RGPD, de NIS2, de DORA et du règlement européen sur l’IA. Les colonnes personnelles sont masquées par défaut, les administrateurs n’obtiennent jamais automatiquement les valeurs en clair, chaque lecture de table en SQL est journalisée et le choix des modèles d’IA vous appartient entièrement.",
    href: docs.aiProviders,
    hrefLabel: "Configuration de l’IA et des modèles",
  },
  {
    marker: "Ouvert par conception",
    title: "100 % Apache-2.0, aucune fonction réservée",
    body: "Inspectez chaque ligne de code, vérifiez comment fonctionnent le masquage et le contrôle d’accès, et déployez vous-même la plateforme complète, sans licence par utilisateur. Les questions sur votre configuration sont toujours les bienvenues.",
    href: "/fr/support/",
    hrefLabel: "Support et contact",
  },
];

const openSourceFacts: readonly {
  label: string;
  value: string;
  detail: string;
}[] = [
  {
    label: "Licence",
    value: "Apache-2.0",
    detail:
      "Une licence open source permissive, avec concession explicite de brevets. Auditez le code, étendez-le et exploitez-le commercialement, sans dépendre d’un éditeur.",
  },
  {
    label: "Socle complet",
    value: "Toutes les fonctionnalités incluses",
    detail:
      "SSO, rôles, filtres de lignes, masquage dynamique, passerelle SQL/BI, produits de données par requête en direct et externes, Bitol ODPS v1.1 et ODCS v3.2, serveur MCP, journal d’audit, image Docker et chart Helm pour Kubernetes et OpenShift.",
  },
  {
    label: "Transparence technique",
    value: "Développé au grand jour",
    detail:
      "L’architecture, les connecteurs, les versions et les correctifs de sécurité sont visibles directement sur GitHub : votre équipe peut juger de la qualité avant d’adopter Classifyre.",
  },
];

const coordinates: readonly {
  label: string;
  value: string;
  accent?: boolean;
}[] = [
  {
    label: "Conception",
    value: "Autriche, Union européenne",
    accent: true,
  },
  { label: "Présence", value: "Europe, Amérique du Nord et monde entier" },
  { label: "Licence", value: "Apache-2.0 · 100 % open source" },
  { label: "Déploiement", value: "Docker · Kubernetes · OpenShift" },
];

export default function MadeInEuropePageFr() {
  const siteUrl = siteOrigin();
  const getHref = `${withLocalePrefix("fr", routes.get)}/`;
  const supportHref = `${withLocalePrefix("fr", routes.support)}/`;

  return (
    <>
      <JsonLdScripts
        schemas={[
          generateBreadcrumbSchema(siteUrl, [
            { name: "Classifyre", path: "/fr/" },
            { name: "À propos", path: "/fr/made-in-europe/" },
          ]),
          generateAboutPageSchema(siteUrl, "/fr/made-in-europe/", "fr"),
        ]}
      />
      <main className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 sm:px-6 lg:px-8">
        <PageHero
          eyebrow="À propos de Classifyre"
          title={
            <>
              Conçu en Autriche.
              <br />
              <span className="inline-block bg-accent px-[0.12em] text-black">
                Déployé partout.
              </span>
            </>
          }
          lede={
            <>
              Classifyre est une plateforme souveraine de gouvernance des
              données, conçue en Autriche selon les normes européennes de
              protection des données et de sécurité, pour des organisations en
              Europe, en Amérique du Nord et ailleurs. Pour nous, une
              infrastructure aussi critique doit être transparente,
              auto-hébergée et libre de toute dépendance à un éditeur
              propriétaire.
            </>
          }
          actions={
            <>
              <Button
                asChild
                size="lg"
                className="border-2 border-accent bg-accent text-black hover:bg-accent/90"
              >
                <a href={supportHref}>Nous contacter</a>
              </Button>
              <Button
                asChild
                size="lg"
                variant="ghost"
                className="border-2 border-white/35 bg-white/10 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-white hover:border-accent hover:bg-white/15 hover:text-accent"
              >
                <a href={repoUrl} target="_blank" rel="noreferrer">
                  Voir le code sur GitHub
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

        {/* ── Fonctionnalités de bout en bout ───────────────────────────────────────── */}
        <AboutPillars locale="fr" />

        {/* ── Principes de conception ────────────────────────────────────────── */}
        <section aria-labelledby="principles-title">
          <SectionShell tone="plain">
            <div className="space-y-8">
              <SectionHead
                id="principles-title"
                marker="Notre façon de faire"
                title="Du concret et des limites claires"
                lede="Pour les organisations qui ont besoin d’une gouvernance des données rigoureuse sans céder la maîtrise de leur patrimoine de données à un éditeur propriétaire."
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
                  <Marker label="Conformité : à savoir" />
                  <p className="pt-1 text-sm leading-6 text-muted-foreground">
                    Aucun logiciel ne rend à lui seul une organisation conforme.
                    Classifyre donne à vos équipes sécurité, données et
                    juridiques les moyens techniques d’appliquer les règles :
                    droits par groupe, filtres de lignes, masquage de colonnes
                    et journaux de lecture vérifiables. De quoi étayer vos
                    démarches RGPD, NIS2 et DORA, ainsi que votre gouvernance
                    interne.
                  </p>
                </div>
                <DocsLink href={docs.deployment}>
                  Documentation de l’architecture
                </DocsLink>
              </div>
            </div>
          </SectionShell>
        </section>

        {/* ── Engagement open source ───────────────────────────────────────── */}
        <section aria-labelledby="open-source-title">
          <SectionShell tone="signal" fullWidth className="bg-black">
            <div className="mx-auto max-w-7xl space-y-8 text-white">
              <div className="max-w-2xl space-y-3">
                <Marker label="Open source" />
                <h2
                  id="open-source-title"
                  className="font-hero text-[clamp(2.2rem,5vw,3.8rem)] uppercase leading-[0.9] tracking-[0.01em] text-white"
                >
                  Jugez vous-même de la qualité.
                </h2>
                <p className="text-base leading-7 text-white/70">
                  Évaluez Classifyre en lisant son code, en le testant sur vos
                  propres bases de données et en le déployant dans votre
                  environnement, sans aucune fonctionnalité bloquée.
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
                  <a href={getHref}>Déployer Classifyre</a>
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
                  href={showcaseUrlFor("fr")}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono text-[11px] uppercase tracking-[0.14em] text-white/75 underline-offset-4 hover:text-accent hover:underline"
                >
                  Voir la démo en ligne →
                </a>
              </div>
            </div>
          </SectionShell>
        </section>
      </main>
    </>
  );
}
