/**
 * Generates 1200x630 OpenGraph PNG social cards into `static/og/` using Satori + Resvg
 * (zero Next.js / next/og dependency).
 *
 * Run: bun scripts/og.tsx (also executed automatically in `prebuild`).
 */
import fs from "node:fs";
import path from "node:path";

import { getSemanticLayerCopy } from "../src/content/semantic-layer";
import { getWebhooksCopy } from "../src/content/webhooks";
import { getSite } from "../src/content/site";
import { LOCALES } from "../src/lib/locale";
import { TOPIC_IDS, getTopic } from "../src/content/topics";
import { renderOgPng } from "../src/lib/og";
import { ogImageName } from "../src/lib/og-image";

const cards = LOCALES.flatMap((locale) => {
  const words = getSite(locale).og;
  const standards = "Bitol ODPS v1.1 · ODCS v3.2 · Apache-2.0";
  return [
    { page: "home", title: words.home, kicker: words.kicker },
    { page: "data-products", title: words.dataProducts, kicker: standards },
    {
      page: "semantic-layer",
      title: getSemanticLayerCopy(locale).meta.ogTitle,
      kicker: "Apache Ossie 0.3 · ODPS v1.1 · Apache-2.0",
    },
    {
      page: "webhooks",
      title: getWebhooksCopy(locale).meta.ogTitle,
      kicker: "Standard Webhooks · Slack · Teams · Apache-2.0",
    },
    { page: "incident-response", title: words.incident, kicker: words.kicker },
    ...TOPIC_IDS.map((id) => ({
      page: id,
      title: getTopic(locale, id).name,
      kicker: words.kicker,
    })),
  ].map(({ page, ...card }) => ({ ...card, name: ogImageName(locale, page) }));
});

const outDir = path.join(process.cwd(), "static", "og");
fs.mkdirSync(outDir, { recursive: true });

for (const card of cards) {
  const bytes = await renderOgPng(card);
  fs.writeFileSync(path.join(outDir, card.name), bytes);
  console.log(`og: ${card.name} (${Math.round(bytes.length / 1024)} KB)`);
}
