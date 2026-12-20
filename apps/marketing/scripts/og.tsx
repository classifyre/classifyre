/**
 * Generates 1200x630 OpenGraph PNG social cards into `static/og/` using Satori + Resvg
 * (zero Next.js / next/og dependency).
 *
 * Run: bun scripts/og.tsx (also executed automatically in `prebuild`).
 */
import fs from "node:fs";
import path from "node:path";

import { TOPIC_IDS, getTopic } from "../src/content/topics";
import { renderOgPng } from "../src/lib/og";
import { ogImageName } from "../src/lib/og-image";

const KICKER = {
  en: "Sovereign Data Governance Platform",
  de: "Souveräne Data-Governance-Plattform",
};

const cards: { name: string; title: string; kicker: string }[] = [
  {
    name: ogImageName("en", "home"),
    title: "Control who sees what.\nEnforced on every query.",
    kicker: KICKER.en,
  },
  {
    name: ogImageName("de", "home"),
    title: "Klare Datenregeln.\nDurchgesetzt bei jeder Abfrage.",
    kicker: KICKER.de,
  },
  {
    name: ogImageName("en", "data-products"),
    title: "Data Products That\nEnforce Themselves.",
    kicker: "Bitol ODPS v1.1 · ODCS v3.2 · Apache-2.0",
  },
  {
    name: ogImageName("de", "data-products"),
    title: "Data Products,\ndie sich selbst\ndurchsetzen.",
    kicker: "Bitol ODPS v1.1 · ODCS v3.2 · Apache-2.0",
  },
  {
    name: ogImageName("en", "incident-response"),
    title: "When sensitive data leaks,\ntrace it fast.",
    kicker: KICKER.en,
  },
  {
    name: ogImageName("de", "incident-response"),
    title: "Wenn sensible Daten abfließen,\nschnell aufklären.",
    kicker: KICKER.de,
  },
];

for (const locale of ["en", "de"] as const) {
  for (const id of TOPIC_IDS) {
    cards.push({
      name: ogImageName(locale, id),
      title: getTopic(locale, id).name,
      kicker: KICKER[locale],
    });
  }
}

const outDir = path.join(process.cwd(), "static", "og");
fs.mkdirSync(outDir, { recursive: true });

for (const card of cards) {
  const bytes = await renderOgPng(card);
  fs.writeFileSync(path.join(outDir, card.name), bytes);
  console.log(`og: ${card.name} (${Math.round(bytes.length / 1024)} KB)`);
}
