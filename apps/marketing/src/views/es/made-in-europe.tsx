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
    marker: "Integración ante todo",
    title: "Funciona con los sistemas que ya tienes",
    body: "Conserva tus pipelines ETL, tus bases de datos, tus lakehouses Iceberg y Delta, tu proveedor de identidad y tus herramientas de BI. Classifyre se integra por encima, sin obligarte a una costosa migración de plataforma.",
    href: "/es/sources/",
    hrefLabel: "Ver fuentes compatibles",
  },
  {
    marker: "Soberanía de los datos",
    title: "Todo se queda en tu infraestructura",
    body: "Classifyre se ejecuta en tus propios servidores: nunca subes tus datos a un SaaS multi-tenant. Úsalo en local con Docker, o en Kubernetes y OpenShift, on-premise o en tu propia nube, gestionado por tu equipo o por tu integrador.",
    href: docs.deployment,
    hrefLabel: "Arquitectura de despliegue",
  },
  {
    marker: "Estándares europeos",
    title: "Privacidad y seguridad desde el primer momento",
    body: "Desarrollado en Austria teniendo en cuenta lo que exigen el RGPD, NIS2, DORA y el Reglamento de IA de la UE. Las columnas con datos personales se enmascaran de forma predeterminada, los administradores no ven automáticamente los valores sin enmascarar, cada lectura de una tabla con SQL queda registrada y los modelos de IA los eliges tú.",
    href: docs.aiProviders,
    hrefLabel: "Configuración de IA y modelos",
  },
  {
    marker: "Abierto por diseño",
    title: "100 % Apache-2.0, sin funciones de pago",
    body: "Examina cada línea de código, audita cómo funcionan el enmascaramiento y el control de acceso, e instala la plataforma completa por tu cuenta, sin licencias por usuario. Si tienes preguntas sobre tu instalación, escríbenos cuando quieras.",
    href: "/es/support/",
    hrefLabel: "Soporte y contacto",
  },
];

const openSourceFacts: readonly {
  label: string;
  value: string;
  detail: string;
}[] = [
  {
    label: "Licencia",
    value: "Apache-2.0",
    detail:
      "Licencia de código abierto permisiva, con concesión expresa de patentes. Puedes auditar Classifyre, ampliarlo y usarlo con fines comerciales sin depender de un proveedor.",
  },
  {
    label: "Núcleo completo",
    value: "Todas las funciones incluidas",
    detail:
      "SSO, roles, filtros de filas, enmascaramiento dinámico, gateway SQL y de BI, productos de datos de consulta en vivo y externos, Bitol ODPS v1.1 y ODCS v3.2, servidor MCP, registro de auditoría, imagen de Docker y chart de Helm para Kubernetes y OpenShift.",
  },
  {
    label: "Transparencia técnica",
    value: "Desarrollo en abierto",
    detail:
      "La arquitectura, los conectores, las versiones y las correcciones de seguridad están a la vista en GitHub, para que tu equipo pueda comprobar la calidad antes de adoptarlo.",
  },
];

const coordinates: readonly {
  label: string;
  value: string;
  accent?: boolean;
}[] = [
  {
    label: "Desarrollo",
    value: "Austria, Unión Europea",
    accent: true,
  },
  { label: "Alcance", value: "Europa, Norteamérica y todo el mundo" },
  { label: "Licencia", value: "Apache-2.0 · 100 % código abierto" },
  { label: "Instalación", value: "Docker · Kubernetes · OpenShift" },
];

export default function MadeInEuropePageEs() {
  const siteUrl = siteOrigin();
  const getHref = `${withLocalePrefix("es", routes.get)}/`;
  const supportHref = `${withLocalePrefix("es", routes.support)}/`;

  return (
    <>
      <JsonLdScripts
        schemas={[
          generateBreadcrumbSchema(siteUrl, [
            { name: "Classifyre", path: "/es/" },
            { name: "Quiénes somos", path: "/es/made-in-europe/" },
          ]),
          generateAboutPageSchema(siteUrl, "/es/made-in-europe/", "es"),
        ]}
      />
      <main className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 sm:px-6 lg:px-8">
        <PageHero
          eyebrow="Sobre Classifyre"
          title={
            <>
              Creado en Austria.
              <br />
              <span className="inline-block bg-accent px-[0.12em] text-black">
                En uso en todo el mundo.
              </span>
            </>
          }
          lede={
            <>
              Classifyre es una plataforma soberana de gobierno del dato,
              desarrollada en Austria según los estándares europeos de
              privacidad y seguridad para organizaciones de Europa, Norteamérica
              y el resto del mundo. Creemos que una infraestructura tan crítica
              como la del gobierno del dato debe ser transparente, funcionar en
              tus propios servidores y no atarte a un proveedor.
            </>
          }
          actions={
            <>
              <Button
                asChild
                size="lg"
                className="border-2 border-accent bg-accent text-black hover:bg-accent/90"
              >
                <a href={supportHref}>Contactar</a>
              </Button>
              <Button
                asChild
                size="lg"
                variant="ghost"
                className="border-2 border-white/35 bg-white/10 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-white hover:border-accent hover:bg-white/15 hover:text-accent"
              >
                <a href={repoUrl} target="_blank" rel="noreferrer">
                  Ver el código en GitHub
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

        {/* ── Funciones de principio a fin ───────────────────────────────────────── */}
        <AboutPillars locale="es" />

        {/* ── Principios de ingeniería ────────────────────────────────────────── */}
        <section aria-labelledby="principles-title">
          <SectionShell tone="plain">
            <div className="space-y-8">
              <SectionHead
                id="principles-title"
                marker="Cómo trabajamos"
                title="Ingeniería práctica, límites claros"
                lede="Para organizaciones que necesitan un gobierno del dato riguroso sin ceder el control de sus datos a un proveedor de software propietario."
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
                  <Marker label="Nota sobre cumplimiento" />
                  <p className="pt-1 text-sm leading-6 text-muted-foreground">
                    Ninguna herramienta de software hace por sí sola que una
                    organización cumpla la normativa. Classifyre da a tus
                    equipos de seguridad, datos y asesoría jurídica los
                    controles técnicos (permisos por grupo, filtros de filas,
                    enmascaramiento de columnas y registros de lectura
                    verificables) que ayudan a cumplir el RGPD, NIS2, DORA y los
                    marcos internos de gobierno.
                  </p>
                </div>
                <DocsLink href={docs.deployment}>
                  Documentación de arquitectura
                </DocsLink>
              </div>
            </div>
          </SectionShell>
        </section>

        {/* ── Compromiso con el código abierto ───────────────────────────────────────── */}
        <section aria-labelledby="open-source-title">
          <SectionShell tone="signal" fullWidth className="bg-black">
            <div className="mx-auto max-w-7xl space-y-8 text-white">
              <div className="max-w-2xl space-y-3">
                <Marker label="Código abierto" />
                <h2
                  id="open-source-title"
                  className="font-hero text-[clamp(2.2rem,5vw,3.8rem)] uppercase leading-[0.9] tracking-[0.01em] text-white"
                >
                  Comprueba la calidad en el código.
                </h2>
                <p className="text-base leading-7 text-white/70">
                  Evalúa Classifyre leyendo el código, probándolo con tus
                  propias bases de datos e instalándolo en tu entorno, sin
                  funciones bloqueadas.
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
                  <a href={getHref}>Instalar Classifyre</a>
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
                  href={showcaseUrlFor("es")}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono text-[11px] uppercase tracking-[0.14em] text-white/75 underline-offset-4 hover:text-accent hover:underline"
                >
                  Explorar la demo en vivo →
                </a>
              </div>
            </div>
          </SectionShell>
        </section>
      </main>
    </>
  );
}
