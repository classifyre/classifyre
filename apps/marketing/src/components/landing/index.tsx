import type { Locale } from "@site/src/lib/locale";

import { Faq } from "@site/src/components/landing/faq";
import { Hero } from "@site/src/components/landing/hero";
import { AgentsPoster } from "@site/src/components/poster/agents-poster";
import { CasesPoster } from "@site/src/components/poster/cases-poster";
import { ChainPoster } from "@site/src/components/poster/chain-poster";
import { LayerPoster } from "@site/src/components/poster/layer-poster";
import { RunPoster } from "@site/src/components/poster/run-poster";
import { TinPoster } from "@site/src/components/poster/tin-poster";

/**
 * The marketing landing page, shared by both locales.
 *
 * What it is (hero), where it sits (layer), what happens to one table from
 * source to use (chain), what comes out (tin), what AI may do on its own
 * (agents), three hard cases, how to run it, and the questions. Each tells
 * something the others do not; masks, for one, are shown once, on the line.
 *
 * The case file (investigation) lives on its own use-case page,
 * `/use-cases/incident-response`: governed access is the homepage's story.
 */
export function LandingPage({ locale }: { locale: Locale }) {
  return (
    <>
      {/* Without JS nothing can be chosen: show every answer. */}
      <noscript>
        <style>
          {
            ".cl-reveal,.cl-stage{opacity:1 !important;transform:none !important}.po-side-say[data-off]{display:block !important}.ch-talk{display:block !important}.ch-say[data-off]{visibility:visible !important;margin-top:2rem}.cs-items>li>*{display:block!important}.ch-scene,.ch-play,.ag-scene,.cs-scene{display:none !important}.ly-say,.ag-say{grid-template-rows:1fr !important}.ly-say>div,.ag-say>div{visibility:visible !important}"
          }
        </style>
      </noscript>
      <main className="flex w-full flex-col">
        <Hero locale={locale} />
        <LayerPoster locale={locale} />
        <ChainPoster locale={locale} />
        <TinPoster locale={locale} />
        <AgentsPoster locale={locale} />
        <CasesPoster locale={locale} />
        <RunPoster locale={locale} />
        <Faq locale={locale} />
      </main>
    </>
  );
}
