import type { Locale } from "@site/src/lib/locale";
import { withLocalePrefix } from "@site/src/lib/locale";
import { contactEmail, routes } from "@site/src/lib/site";
import { TextLink } from "@site/src/components/poster/band";

const words = {
  en: {
    title: "Legal notice",
    lede: "Who is behind the Classifyre websites. Disclosure pursuant to § 25(5) of the Austrian Media Act (MedienG).",
    rows: [
      ["Media owner", "Michael Bender"],
      [
        "Business purpose",
        "Development and support of open-source software for data governance",
      ],
      ["Country", "Austria"],
    ],
    contact: "Contact",
    license: "Classifyre is licensed under Apache-2.0.",
    privacy: "Privacy policy",
  },
  de: {
    title: "Impressum",
    lede: "Wer hinter den Classifyre-Websites steht. Offenlegung gemäß § 25 Abs. 5 Mediengesetz.",
    rows: [
      ["Medieninhaber", "Michael Bender"],
      [
        "Unternehmensgegenstand",
        "Entwicklung und Betreuung von Open-Source-Software für Data Governance",
      ],
      ["Land", "Österreich"],
    ],
    contact: "Kontakt",
    license: "Classifyre steht unter der Apache-2.0-Lizenz.",
    privacy: "Datenschutzerklärung",
  },
} as const;

/** /impressum/: short, and as plain as the law wants it. */
export function ImprintPage({ locale }: { locale: Locale }) {
  const copy = words[locale];
  return (
    <main className="flex w-full flex-col">
      <section aria-labelledby="imprint-title" className="cl-bleed pb tp-hero">
        <div className="pb-in">
          <h1 id="imprint-title" className="hp-imprint">
            {copy.title}
          </h1>
          <p className="po-lede">{copy.lede}</p>
          <dl className="hp-facts">
            {copy.rows.map(([name, value]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{value}</dd>
              </div>
            ))}
            <div>
              <dt>{copy.contact}</dt>
              <dd>
                <a href={`mailto:${contactEmail}`}>{contactEmail}</a>
              </dd>
            </div>
          </dl>
          <p>{copy.license}</p>
          <TextLink href={`${withLocalePrefix(locale, routes.privacy)}/`}>
            {copy.privacy}
          </TextLink>
        </div>
      </section>
    </main>
  );
}
