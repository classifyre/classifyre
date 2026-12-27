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
  country: "Austria, Unión Europea",
  email: contactEmail,
};

const lastUpdated = "4 de agosto de 2026";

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
  category: "Esencial" | "Análisis";
}[] = [
  {
    name: "classifyre-cookie-consent",
    purpose:
      "Guarda tu respuesta al aviso de cookies para no preguntarte en cada página.",
    provider: "Classifyre (propia)",
    retention: "6 meses",
    category: "Esencial",
  },
  {
    name: "classifyre-blog-theme-v2",
    purpose:
      "Recuerda si usas el modo claro u oscuro. Se guarda en el almacenamiento local de tu navegador y no se envía a ningún sitio.",
    provider: "Classifyre (propia)",
    retention: "Hasta que borres los datos del sitio",
    category: "Esencial",
  },
  {
    name: "_ga, _ga_*",
    purpose:
      "Google Analytics: distingue un navegador de otro para no contar dos veces la misma visita.",
    provider: "Google Ireland Ltd.",
    retention: "Hasta 24 meses",
    category: "Análisis",
  },
  {
    name: "ph_*",
    purpose:
      "PostHog: reconoce un navegador que vuelve, para que una serie de páginas vistas cuente como una sola visita.",
    provider: "PostHog (región de la UE)",
    retention: "Hasta 12 meses",
    category: "Análisis",
  },
];

export default function PrivacyPageEs() {
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 sm:px-6 lg:px-8">
      <PageHero
        eyebrow="Privacidad"
        title={
          <>
            Política de privacidad
            <br />
            <span className="inline-block bg-accent px-[0.12em] text-black">
              y cookies
            </span>
          </>
        }
        lede={
          <>
            En resumen: esta web cuenta las páginas vistas, y solo después de
            que digas que sí. El software lo ejecutas tú en tus propias
            máquinas: no nos envía nada, nunca, y jamás vemos lo que escaneas
            con él.
          </>
        }
        aside={
          <div className="flex flex-col gap-3">
            <div className="border-2 border-white/20 bg-white/[0.04] p-5">
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-white/50">
                Se aplica a
              </p>
              <p className="mt-2 text-white/78">
                www.classifyre.com y docs.classifyre.com
              </p>
            </div>
            <div className="border-2 border-white/20 bg-white/[0.04] p-5">
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-white/50">
                Última actualización
              </p>
              <p className="mt-2 text-white/78">{lastUpdated}</p>
            </div>
          </div>
        }
      />

      <SectionShell>
        <div className="mx-auto max-w-3xl space-y-10">
          <p className="text-lg leading-8 text-muted-foreground">
            Esta política explica qué recogen las webs de Classifyre, por qué y
            qué puedes hacer al respecto. Está escrita para leerse, no para
            sufrirla, y describe lo que hace de verdad el código de estos
            sitios. Ese código es{" "}
            <ExternalLink href={repoUrl}>público</ExternalLink>, así que puedes
            comprobarlo.
          </p>

          <Clause id="who-we-are" number="01" title="Quiénes somos">
            <p>
              {operator.tradingName} es un proyecto de código abierto gestionado
              desde {operator.country}. En las webs que se describen a
              continuación, somos responsables del tratamiento en el sentido del
              Reglamento General de Protección de Datos (RGPD).
            </p>
            <div className="border-2 border-border bg-muted/30 p-5 text-sm leading-6">
              <p>
                <strong className="text-foreground">Titular:</strong>{" "}
                {operator.legalName ?? operator.tradingName}
              </p>
              {operator.postalAddress ? (
                <p>
                  <strong className="text-foreground">Dirección:</strong>{" "}
                  {operator.postalAddress}
                </p>
              ) : null}
              <p>
                <strong className="text-foreground">Correo electrónico:</strong>{" "}
                <a
                  href={`mailto:${operator.email}`}
                  className="text-foreground underline decoration-accent decoration-2 underline-offset-2 hover:text-accent"
                >
                  {operator.email}
                </a>
              </p>
              <p>
                <strong className="text-foreground">Web:</strong>{" "}
                {marketingSiteUrl.replace("https://", "")}
              </p>
            </div>
            <p>
              No hemos designado un delegado de protección de datos; no estamos
              obligados a hacerlo. Para cualquier asunto relacionado con esta
              política, escribe a la dirección anterior.
            </p>
          </Clause>

          <Clause id="scope" number="02" title="Qué cubre y qué no cubre">
            <p>Esta política cubre las webs que gestionamos:</p>
            <Bullets
              items={[
                <>
                  <strong className="text-foreground">
                    {marketingSiteUrl.replace("https://", "")}
                  </strong>
                  : este sitio, incluido el blog.
                </>,
                <>
                  <strong className="text-foreground">
                    docs.classifyre.com
                  </strong>
                  : el sitio de documentación.
                </>,
                <>
                  <strong className="text-foreground">
                    showcase.classifyre.com
                  </strong>
                  : la demo pública de solo lectura, descrita en la sección 08.
                </>,
              ]}
            />
            <p>
              <strong className="text-foreground">No</strong> cubre el software
              Classifyre en sí. Classifyre es software con licencia Apache-2.0
              que instalas y ejecutas en tus propias máquinas o en tu propio
              clúster. En ese caso, la instalación se comunica con tu
              infraestructura y no con nosotros: no recibimos de ella
              telemetría, resultados de escaneos, documentos ni cuentas de
              usuario. En tu propia instalación, el responsable del tratamiento
              eres tú, y nosotros no intervenimos en él de ninguna manera.
            </p>
          </Clause>

          <Clause id="what-we-collect" number="03" title="Qué recogemos">
            <p>
              <strong className="text-foreground">
                Registros del servidor.
              </strong>{" "}
              Como cualquier servidor web, nuestro proveedor de alojamiento
              registra las solicitudes: dirección IP, hora, página solicitada,
              página de procedencia y agente de usuario del navegador. Estos
              registros sirven para mantener el sitio en funcionamiento y
              detectar abusos, y no se combinan con los datos de análisis que se
              describen a continuación.
            </p>
            <p>
              <strong className="text-foreground">
                Análisis, si lo aceptas.
              </strong>{" "}
              Si aceptas las cookies de análisis, registramos qué páginas se
              leen, en qué orden, durante cuánto tiempo, desde dónde
              aproximadamente (a nivel de país) y en qué tipo de dispositivo. Lo
              usamos para decidir qué escribir y qué documentar. No elaboramos
              perfiles publicitarios, no gestionamos redes de publicidad y no
              vendemos ni alquilamos ninguno de estos datos.
            </p>
            <p>
              No te pedimos que crees una cuenta y en estos sitios no hay inicio
              de sesión. Si nos escribes un correo, naturalmente tenemos tu
              correo: conservamos la correspondencia y nada más.
            </p>
          </Clause>

          <Clause id="cookies" number="04" title="Qué cookies usamos">
            <p>
              Los elementos esenciales se guardan sin preguntar, porque son los
              que permiten recordar lo que eliges: es la excepción limitada que
              permite la Directiva sobre la privacidad y las comunicaciones
              electrónicas. Las cookies de análisis solo se guardan después de
              que pulses «Aceptar».
            </p>

            <div className="overflow-x-auto border-2 border-border">
              <table className="w-full min-w-[38rem] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b-2 border-border bg-muted/40">
                    {[
                      "Nombre",
                      "Categoría",
                      "Finalidad",
                      "Proveedor",
                      "Conservación",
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
                            cookie.category === "Esencial"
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

            <p>
              Puedes cambiar de opinión en cualquier momento, con un solo clic:
            </p>
            <div className="flex flex-wrap items-center gap-3 border-2 border-border bg-muted/30 p-5">
              <CookieSettingsButton
                label={translate("es", "footer.cookieSettings")}
                className="h-9 cursor-pointer border-2 border-accent bg-accent px-4 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-black transition-colors hover:bg-transparent hover:text-foreground hover:no-underline"
              />
              <span className="text-sm leading-6">
                Vuelve a abrir el aviso de cookies para que puedas aceptarlas o
                rechazarlas de nuevo.
              </span>
            </div>
            <p>
              Tu navegador también puede bloquear o eliminar todas las cookies,
              y Google ofrece un{" "}
              <ExternalLink href="https://tools.google.com/dlpage/gaoptout">
                complemento para inhabilitar Google Analytics
              </ExternalLink>
              . Rechazarlas no te cuesta nada: todas las páginas funcionan
              exactamente igual en ambos casos.
            </p>
          </Clause>

          <Clause id="legal-basis" number="05" title="Base jurídica">
            <Bullets
              items={[
                <>
                  <strong className="text-foreground">
                    Consentimiento (art. 6, apartado 1, letra a), del RGPD)
                  </strong>{" "}
                  para las cookies de análisis y todo lo que recogen.
                  Preguntamos antes de que se cargue nada, «Rechazar» es un solo
                  clic y está al lado de «Aceptar», y negarte no tiene ninguna
                  consecuencia para ti.
                </>,
                <>
                  <strong className="text-foreground">
                    Interés legítimo (art. 6, apartado 1, letra f), del RGPD)
                  </strong>{" "}
                  para los registros del servidor y la prevención de abusos; ese
                  interés es mantener una web pública disponible y a salvo de
                  ataques.
                </>,
                <>
                  <strong className="text-foreground">
                    Obligación legal (art. 6, apartado 1, letra c), del RGPD)
                  </strong>{" "}
                  cuando la ley nos exige conservar o aportar algo.
                </>,
              ]}
            />
          </Clause>

          <Clause id="processors" number="06" title="Quién más ve los datos">
            <p>
              Mantenemos esta lista corta a propósito. Todos los que figuran en
              ella son encargados del tratamiento que actúan siguiendo nuestras
              instrucciones conforme al art. 28 del RGPD.
            </p>
            <Bullets
              items={[
                <>
                  <strong className="text-foreground">PostHog</strong>: análisis
                  de uso, configurado en su{" "}
                  <strong className="text-foreground">región de la UE</strong>,
                  de modo que esos eventos permanecen en la Unión Europea.
                  Consulta la{" "}
                  <ExternalLink href="https://posthog.com/privacy">
                    política de privacidad de PostHog
                  </ExternalLink>
                  .
                </>,
                <>
                  <strong className="text-foreground">
                    Google Analytics 4
                  </strong>{" "}
                  (Google Ireland Ltd.): estadísticas de páginas vistas. Google
                  puede transferir datos a Estados Unidos en virtud del Marco de
                  Privacidad de Datos UE-EE. UU. y de cláusulas contractuales
                  tipo. Consulta{" "}
                  <ExternalLink href="https://policies.google.com/technologies/partner-sites">
                    cómo utiliza Google los datos de los sitios que usan sus
                    servicios
                  </ExternalLink>
                  .
                </>,
                <>
                  <strong className="text-foreground">
                    Nuestro proveedor de alojamiento
                  </strong>
                  : sirve las páginas y conserva los registros de solicitudes
                  descritos en la sección 03.
                </>,
              ]}
            />
            <p>
              Nadie más. No vendemos datos personales, nunca hemos vendido datos
              personales y en estos sitios no hay integraciones con redes de
              publicidad ni con intermediarios de datos.
            </p>
          </Clause>

          <Clause
            id="retention"
            number="07"
            title="Cuánto tiempo los conservamos"
          >
            <Bullets
              items={[
                <>
                  <strong className="text-foreground">
                    Datos de análisis:
                  </strong>{" "}
                  hasta 14 meses en Google Analytics y hasta 12 meses en
                  PostHog; después solo quedan recuentos agregados.
                </>,
                <>
                  <strong className="text-foreground">
                    Registros del servidor:
                  </strong>{" "}
                  normalmente 30 días, y más tiempo solo mientras se investiga
                  un incidente concreto.
                </>,
                <>
                  <strong className="text-foreground">
                    Correos que nos envías:
                  </strong>{" "}
                  mientras la conversación siga abierta y, después, solo cuando
                  tengamos un motivo para conservarlos.
                </>,
              ]}
            />
          </Clause>

          <Clause
            id="self-hosted"
            number="08"
            title="Instalaciones propias y demo pública"
          >
            <p>
              <strong className="text-foreground">
                Tu propia instalación.
              </strong>{" "}
              Una instancia de Classifyre que ejecutas tú, ya sea con Docker,
              con Kubernetes o de otra forma, no se comunica con nosotros. No
              hay comprobación de licencia, ni señales de uso, ni envío de
              informes de errores. Lo que escanea se queda en tu base de datos,
              y el responsable del tratamiento eres tú. El software se ofrece
              con la licencia Apache-2.0, que incluye sus condiciones de
              garantía y responsabilidad; nada de lo que dice esta página añade
              nada a ellas.
            </p>
            <p>
              <strong className="text-foreground">La demo pública.</strong>{" "}
              <ExternalLink href={showcaseUrlFor("es")}>
                showcase.classifyre.com
              </ExternalLink>{" "}
              es una instancia de solo lectura, pública a propósito, que
              gestionamos para que cualquiera pueda echar un vistazo antes de
              instalar nada. Es un escaparate, no una caja fuerte: considera
              público todo lo que contiene y no subas datos personales reales,
              credenciales ni nada confidencial. Podemos restablecerla sin
              previo aviso.
            </p>
          </Clause>

          <Clause id="your-rights" number="09" title="Tus derechos">
            <p>
              De acuerdo con el RGPD, puedes pedirnos una copia de tus datos
              personales, que los rectifiquemos o los suprimamos, que limitemos
              su tratamiento o que te los entreguemos en un formato portable, y
              también puedes oponerte a que los tratemos. Cuando nos basamos en
              el consentimiento, puedes retirarlo en cualquier momento con el
              botón de la sección 04, sin que ello afecte a la licitud del
              tratamiento anterior a su retirada.
            </p>
            <p>
              Escribe a{" "}
              <a
                href={`mailto:${operator.email}`}
                className="text-foreground underline decoration-accent decoration-2 underline-offset-2 hover:text-accent"
              >
                {operator.email}
              </a>
              . Respondemos en el plazo de un mes. Las solicitudes son
              gratuitas, salvo que sean manifiestamente excesivas.
            </p>
            <p>
              También tienes derecho a presentar una reclamación ante una
              autoridad de control. En Austria es la{" "}
              <ExternalLink href="https://www.dsb.gv.at/">
                Datenschutzbehörde
              </ExternalLink>
              ; en el resto del EEE, encontrarás la autoridad de tu país en la
              lista del{" "}
              <ExternalLink href="https://edpb.europa.eu/about-edpb/about-edpb/members_en">
                Comité Europeo de Protección de Datos
              </ExternalLink>
              .
            </p>
          </Clause>

          <Clause id="children" number="10" title="Menores">
            <p>
              Estos sitios contienen documentación y marketing de software de
              infraestructura; no se dirigen a menores y no recogemos a
              sabiendas datos de nadie menor de 16 años. Si crees que un menor
              nos ha enviado datos personales, avísanos y los eliminaremos.
            </p>
          </Clause>

          <Clause id="changes" number="11" title="Cambios en esta política">
            <p>
              Cuando cambia de forma sustancial lo que recogemos, actualizamos
              esta página, cambiamos la fecha del principio y restablecemos el
              consentimiento guardado para que el aviso vuelva a preguntar, en
              lugar de basarnos en una respuesta que diste sobre otra cosa. Las
              correcciones de redacción no lo provocan.
            </p>
            <p className="text-sm">Última actualización: {lastUpdated}.</p>
          </Clause>
        </div>
      </SectionShell>
    </main>
  );
}
