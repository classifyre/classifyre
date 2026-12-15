import Head from "@docusaurus/Head";

/**
 * Keeps a page out of search results while its links are still followed. The
 * sitemap plugin leaves such pages out by itself.
 */
export function NoIndex() {
  return (
    <Head>
      <meta name="robots" content="noindex, follow" />
    </Head>
  );
}
