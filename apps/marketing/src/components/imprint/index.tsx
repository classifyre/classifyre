import { getImprint } from "@site/src/content/imprint";
import type { Locale } from "@site/src/lib/locale";
import { withLocalePrefix } from "@site/src/lib/locale";
import { contactEmail, routes } from "@site/src/lib/site";
import { TextLink } from "@site/src/components/poster/band";

/** /impressum/: short, and as plain as the law wants it. */
export function ImprintPage({ locale }: { locale: Locale }) {
  const copy = getImprint(locale);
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
