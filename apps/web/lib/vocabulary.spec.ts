import de from "../i18n/de.json";
import en from "../i18n/en.json";

/** Words `ia/vocabulary.md` replaced. A label that brings one back fails here. */

type Labels = { [key: string]: string | Labels };

function flatten(labels: Labels, prefix = ""): [string, string][] {
  return Object.entries(labels).flatMap(([key, value]) =>
    typeof value === "string"
      ? [[prefix + key, value] as [string, string]]
      : flatten(value, `${prefix}${key}.`),
  );
}

/** Names that are not ours: another tool's field, a JSON key, a placeholder. */
const NOT_A_LABEL = new Set([
  "findings.metadata.banditSeverity",
  "detectors.code.testsExpectedHint",
  "caseBoard.bubble.tally",
]);

/** Texts about scans of a source. "Run" stays for workflows, tests and training. */
const ABOUT_SCANS =
  /^(sources|scans|runners|runnerLimits|cohorts|seo\.(sources|sourceDetail|scans|scanDetail))\./;

const REPLACED: { say: string; en: RegExp; de: RegExp; only?: RegExp }[] = [
  { say: "Assets", en: /Discover assets/i, de: /Assets entdecken/i },
  { say: "Watch / Beobachtung", en: /\binquir(y|ies)\b/i, de: /Anfrage-Beobachtung|\bWatch(es)?\b/ },
  { say: "Priority / Priorität", en: /severit(y|ies)/i, de: /Schweregrad/i },
  {
    say: "Scan",
    en: /\brunners?\b|\b(last|next|recent|this|scan) runs?\b/i,
    de: /\b(Runner|Lauf|Laufs|Läufe|Läufen|Ausführung|Ausführungen)\b/,
    only: ABOUT_SCANS,
  },
];

describe.each([
  ["en", en as Labels],
  ["de", de as Labels],
] as const)("i18n/%s.json", (language, labels) => {
  const texts = flatten(labels).filter(([key]) => !NOT_A_LABEL.has(key));

  it.each(REPLACED)("says $say", (word) => {
    const old = texts
      .filter(([key, text]) => (word.only?.test(key) ?? true) && word[language].test(text))
      .map(([key, text]) => `${key}: ${text}`);
    expect(old).toEqual([]);
  });
});
