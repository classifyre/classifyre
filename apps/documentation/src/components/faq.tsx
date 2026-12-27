import Head from "@docusaurus/Head";

import { safeJsonLdStringify } from "@site/src/lib/seo";

export interface Question {
  q: string;
  /** Plain text: the same words go to search engines. */
  a: string;
}

/**
 * Questions people ask, with their answers in full on the page, and the same
 * as FAQPage data for search engines and AI assistants.
 */
export function Faq({ items }: { items: Question[] }) {
  return (
    <>
      <Head>
        <script type="application/ld+json">
          {safeJsonLdStringify({
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: items.map(({ q, a }) => ({
              "@type": "Question",
              name: q,
              acceptedAnswer: { "@type": "Answer", text: a },
            })),
          })}
        </script>
      </Head>
      {items.map(({ q, a }) => (
        <section key={q}>
          <h3>{q}</h3>
          <p>{a}</p>
        </section>
      ))}
    </>
  );
}
