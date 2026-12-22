import {
  HelmLogo,
  KubernetesLogo,
  OpenShiftLogo,
} from "@workspace/ui/components/brand-logos";
import { DockerRunBlock } from "@workspace/ui/components/docker-run";

import { getPosters } from "@site/src/content/posters";
import type { Locale } from "@site/src/lib/locale";
import { withLocalePrefix } from "@site/src/lib/locale";
import {
  docs,
  helmInstallCommand,
  repoUrl,
  routes,
  softwareVersion,
} from "@site/src/lib/site";
import { Band, BandHead, TextLink } from "@site/src/components/poster/band";
import { PaperFyre } from "@site/src/components/poster/paper-fyre";
import { SlabButton } from "@site/src/components/poster/slab-button";

/**
 * How to run it, on every page that asks for it. Deliberately not an offer:
 * no plans, prices or services.
 */
export function RunPoster({ locale }: { locale: Locale }) {
  const copy = getPosters(locale).run;

  return (
    <Band id="run-it" titleId="run-title" tone="ink" className="rn">
      <div className="pb-split rn-split">
        <div>
          <BandHead id="run-title" title={copy.title} lede={copy.lede} />
          <ol className="pb-steps">
            {copy.steps.map((step, index) => (
              <li key={step}>
                <span>
                  {step}
                  {index === 0 ? (
                    <DockerRunBlock
                      tone="dark"
                      tag={softwareVersion}
                      showNotes={false}
                      className="rn-docker"
                    />
                  ) : null}
                </span>
              </li>
            ))}
          </ol>
          <div className="po-actions">
            <SlabButton
              href={`${withLocalePrefix(locale, routes.get)}/`}
              tone="accent"
            >
              {copy.guide}
            </SlabButton>
            <SlabButton href={repoUrl} tone="line" external>
              {copy.github}
            </SlabButton>
          </div>
        </div>

        <div className="rn-side">
          <div>
            <h3 className="pb-h3">{copy.clusterTitle}</h3>
            <p>{copy.clusterSay}</p>
            <pre tabIndex={0}>
              <code>{helmInstallCommand.join("\n")}</code>
            </pre>
            <p className="rn-links">
              <a href={docs.kubernetes} target="_blank" rel="noreferrer">
                <KubernetesLogo aria-hidden="true" /> Kubernetes
              </a>
              <a href={docs.openshift} target="_blank" rel="noreferrer">
                <OpenShiftLogo aria-hidden="true" /> OpenShift
              </a>
              <a
                href={`${repoUrl}/blob/main/helm/classifyre/README.md`}
                target="_blank"
                rel="noreferrer"
              >
                <HelmLogo aria-hidden="true" /> Helm
              </a>
            </p>
          </div>
          <div className="rn-ask">
            <PaperFyre
              pose="wave"
              alt={copy.fyreAlt}
              glance={-0.7}
              className="rn-fyre"
            />
            <div>
              <h3 className="pb-h3">{copy.askTitle}</h3>
              <p>{copy.askSay}</p>
              <TextLink href={`${withLocalePrefix(locale, routes.support)}/`}>
                {copy.ask}
              </TextLink>
            </div>
          </div>
        </div>
      </div>
    </Band>
  );
}
