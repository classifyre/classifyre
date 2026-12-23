import { getSite } from "@site/src/content/site";
import * as React from "react";

import {
  DockerLogo,
  HelmLogo,
  KubernetesLogo,
  OpenShiftLogo,
} from "@workspace/ui/components/brand-logos";

import { getGetCopy } from "@site/src/content/get";
import { commands } from "@site/src/lib/deploy-commands";
import type { Locale } from "@site/src/lib/locale";
import { pagePath, withLocalePrefix } from "@site/src/lib/locale";
import {
  JsonLdScripts,
  generateBreadcrumbSchema,
  generateHowToSchema,
  siteOrigin,
} from "@site/src/lib/seo";
import { docs, repoUrl, routes, showcaseUrlFor } from "@site/src/lib/site";
import { CodeSlab, CodeSteps } from "@site/src/components/get/code-slab";
import {
  Band,
  BandHead,
  Choices,
  TextLink,
} from "@site/src/components/poster/band";
import { DemoPanel } from "@site/src/components/poster/demo-panel";
import { logoOf } from "@site/src/components/poster/logo-image";
import { PaperFyre } from "@site/src/components/poster/paper-fyre";
import { SlabButton } from "@site/src/components/poster/slab-button";

/**
 * /get: how to run it. Three sizes of the same thing, each with a picture of
 * what happens and the commands to copy next to it: one container on a
 * laptop, a cluster that grows with the work, and OpenShift under its own
 * strict rules. Words are in `content/get`, commands in `lib/deploy-commands`.
 */
export function GetPage({ locale }: { locale: Locale }) {
  const copy = getGetCopy(locale);
  const { docker, kubernetes, openshift, which, first } = copy;
  const [way, setWay] = React.useState(0);
  const logos = React.useRef<HTMLDivElement | null>(null);
  const logo = (index: number, ink: string) => {
    const holder = logos.current?.children[index];
    if (!holder) throw new Error("no logos");
    return logoOf(holder, ink);
  };
  const siteUrl = siteOrigin();
  const path = pagePath(locale, "/get/");
  const production = kubernetes.ways[1];

  return (
    <>
      <JsonLdScripts
        schemas={[
          generateBreadcrumbSchema(siteUrl, [
            { name: "Classifyre", path: pagePath(locale, "/") },
            {
              name: getSite(locale).crumbs.get,
              path,
            },
          ]),
          generateHowToSchema({
            name: `Docker: ${docker.title}`,
            url: `${siteUrl}${path}#docker`,
            steps: docker.steps.map((step, index) => ({
              name: step.name,
              title: index === 0 ? `${commands.docker.run}\n` : "",
              say: step.say,
            })),
          }),
          generateHowToSchema({
            name: `Kubernetes: ${kubernetes.installTitle}`,
            url: `${siteUrl}${path}#kubernetes`,
            steps: (production?.snippets ?? []).map((step) => ({
              name: step.name,
              title: step.say,
              say: commands.kubernetes[step.code],
            })),
          }),
          generateHowToSchema({
            name: `OpenShift: ${openshift.installTitle}`,
            url: `${siteUrl}${path}#openshift`,
            steps: openshift.snippets.map((step) => ({
              name: step.name,
              title: step.say,
              say: commands.openshift[step.code],
            })),
          }),
        ]}
      />
      <div ref={logos} hidden>
        <span>
          <DockerLogo />
        </span>
        <span>
          <OpenShiftLogo />
        </span>
      </div>

      <main className="flex w-full flex-col">
        <section
          id="docker"
          aria-labelledby="docker-title"
          className="cl-bleed pb gt-hero"
          data-tone="accent"
        >
          <div className="pb-in gt-first">
            <div className="gt-words">
              <h1 id="docker-title">{docker.title}</h1>
              <p className="po-lede">{docker.lede}</p>
            </div>
            <div className="gt-code">
              <CodeSlab
                code={commands.docker.run}
                file="Terminal"
                words={copy.code}
                className="sl-large"
              />
              <p className="gt-needs">
                <DockerLogo aria-hidden="true" />
                <span>
                  {docker.needs}{" "}
                  <a href={docs.docker} target="_blank" rel="noreferrer">
                    {docker.guide}
                  </a>
                </span>
              </p>
              <nav className="gt-jump" aria-label={which.title}>
                <a href="#kubernetes">
                  <KubernetesLogo aria-hidden="true" />
                  Kubernetes
                </a>
                <a href="#openshift">
                  <OpenShiftLogo aria-hidden="true" />
                  OpenShift
                </a>
              </nav>
            </div>
            <DemoPanel
              className="gt-demo"
              label={docker.title}
              sceneLabel={docker.sceneLabel}
              holdMs={5000}
              items={docker.steps.map(({ name, say }) => ({
                name,
                say: <p>{say}</p>,
              }))}
              create={async (canvas, options) => {
                const [{ createLaptop }, whale] = await Promise.all([
                  import("@site/src/components/poster/laptop-scene"),
                  logo(0, "#ffffff"),
                ]);
                return createLaptop(
                  canvas,
                  { ...docker.scene, logo: whale },
                  options,
                );
              }}
            />
          </div>
        </section>

        <Band titleId="docker-more-title">
          <BandHead
            id="docker-more-title"
            title={docker.moreTitle}
            lede={docker.moreLede}
          />
          <CodeSteps
            words={copy.code}
            steps={docker.more.map((item) => ({
              ...item,
              code: commands.docker[item.code],
            }))}
          />
        </Band>

        <Band id="kubernetes" titleId="kubernetes-title" tone="ink">
          <div className="gt-head">
            <BandHead
              id="kubernetes-title"
              title={kubernetes.title}
              lede={kubernetes.lede}
            />
            <p className="gt-logos">
              <KubernetesLogo aria-label="Kubernetes" />
              <HelmLogo aria-label="Helm" />
            </p>
          </div>
          <DemoPanel
            wide
            label={kubernetes.demoLabel}
            sceneLabel={kubernetes.sceneLabel}
            holdMs={5600}
            items={kubernetes.loads.map(({ name, say }) => ({
              name,
              say: <p>{say}</p>,
            }))}
            create={(canvas, options) =>
              import("@site/src/components/poster/yard-scene").then(
                ({ createYard }) => createYard(canvas, kubernetes, options),
              )
            }
          />
          <div className="gt-install">
            <h3 className="pb-h3">{kubernetes.installTitle}</h3>
            <Choices
              label={kubernetes.installTitle}
              items={kubernetes.ways.map(({ name }, id) => ({ id, name }))}
              value={way}
              onChange={setWay}
            />
            {kubernetes.ways.map((item, index) => (
              <div key={item.name} className="cx-panel" hidden={index !== way}>
                <p className="gt-way">{item.say}</p>
                <CodeSteps
                  numbered
                  words={copy.code}
                  steps={item.snippets.map((snippet) => ({
                    ...snippet,
                    code: commands.kubernetes[snippet.code],
                  }))}
                />
              </div>
            ))}
          </div>
          <h3 className="pb-h3 gt-sub">{kubernetes.needsTitle}</h3>
          <dl className="gt-facts">
            {kubernetes.needs.map((fact) => (
              <div key={fact.name}>
                <dt>{fact.name}</dt>
                <dd>{fact.value}</dd>
              </div>
            ))}
          </dl>
          <p className="gt-links">
            {kubernetes.links.map((link) => (
              <TextLink key={link.href} href={link.href}>
                {link.label}
              </TextLink>
            ))}
            <TextLink href={`${repoUrl}/blob/main/helm/classifyre/README.md`}>
              Helm chart
            </TextLink>
          </p>
        </Band>

        <Band id="openshift" titleId="openshift-title">
          <div className="gt-head">
            <BandHead
              id="openshift-title"
              title={openshift.title}
              lede={openshift.lede}
            />
            <p className="gt-logos">
              <OpenShiftLogo aria-label="OpenShift" />
            </p>
          </div>
          <DemoPanel
            wide
            label={openshift.demoLabel}
            sceneLabel={openshift.sceneLabel}
            holdMs={4800}
            items={openshift.stamps.map(({ name, say }) => ({
              name,
              say: <p>{say}</p>,
            }))}
            create={async (canvas, options) => {
              const [{ createPress }, mark] = await Promise.all([
                import("@site/src/components/poster/press-scene"),
                logo(1, "#0a0a0a"),
              ]);
              return createPress(
                canvas,
                {
                  logo: mark,
                  plates: openshift.stamps.map(({ plate }) => plate),
                },
                options,
              );
            }}
          />
          <div className="gt-install">
            <h3 className="pb-h3">{openshift.installTitle}</h3>
            <CodeSteps
              numbered
              words={copy.code}
              steps={openshift.snippets.map((snippet) => ({
                ...snippet,
                code: commands.openshift[snippet.code],
              }))}
            />
          </div>
          <p className="gt-links">
            <span>{openshift.needs}</span>
            <TextLink href={docs.openshift}>{openshift.guide}</TextLink>
          </p>
        </Band>

        <Band titleId="which-title" tone="accent">
          <h2 id="which-title" className="pb-h2">
            {which.title}
          </h2>
          <div className="wo">
            {[which.docker, which.cluster].map((side) => (
              <div key={side.heading}>
                <h3>{side.heading}</h3>
                <ul>
                  {side.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <p className="gt-same">{which.note}</p>
        </Band>

        <Band titleId="first-title" tone="ink">
          <div className="pb-split gt-now">
            <div>
              <BandHead id="first-title" title={first.title} />
              <ol className="pb-steps">
                {first.steps.map((step) => (
                  <li key={step.title}>
                    <span>
                      <a href={step.href} target="_blank" rel="noreferrer">
                        {step.title}
                      </a>
                      <small>{step.say}</small>
                    </span>
                  </li>
                ))}
              </ol>
            </div>
            <figure>
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${first.video.youtubeId}`}
                title={first.video.title}
                loading="lazy"
                allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
              <figcaption>
                {first.video.caption}{" "}
                <a href={first.guideHref}>{first.guide}</a>
              </figcaption>
            </figure>
          </div>
          <div className="rn-ask gt-ask">
            <PaperFyre pose="wave" alt="" glance={-0.7} className="rn-fyre" />
            <div>
              <h3 className="pb-h3">{first.helpTitle}</h3>
              <p>{first.help}</p>
              <div className="po-actions">
                <SlabButton
                  href={`${withLocalePrefix(locale, routes.support)}/`}
                  tone="ink"
                >
                  {first.helpCta}
                </SlabButton>
                <SlabButton href={showcaseUrlFor(locale)} tone="line" external>
                  {first.showcase}
                </SlabButton>
              </div>
            </div>
          </div>
        </Band>
      </main>
    </>
  );
}
