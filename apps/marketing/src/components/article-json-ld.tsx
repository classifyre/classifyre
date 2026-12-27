import { LOCALE_INFO, stripLocalePrefix } from "@site/src/lib/locale";
import Head from "@docusaurus/Head";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";
import { useBlogPost } from "@docusaurus/plugin-content-blog/client";
import { normalizeSiteUrl, safeJsonLdStringify } from "@site/src/lib/seo";

type ArticleMention = {
  "@type": string;
  name: string;
  url?: string;
  [key: string]: unknown;
};

// The film embedded in the post, described so search can show it as a video.
type ArticleVideo = {
  name: string;
  description: string;
  youtubeId: string;
  uploadDate: string;
  // ISO 8601, e.g. "PT8M12S".
  duration: string;
};

type ArticleJsonLdProps = {
  headline: string;
  description: string;
  path: string;
  datePublished: string;
  dateModified?: string;
  authorName: string;
  articleSection?: string;
  about?: string[];
  mentions?: ArticleMention[];
  liveCaseUrl?: string;
  liveCaseName?: string;
  image?: string;
  video?: ArticleVideo;
};

export function ArticleJsonLd({
  headline,
  description,
  path,
  datePublished,
  dateModified,
  authorName,
  articleSection,
  about,
  mentions,
  liveCaseUrl,
  liveCaseName,
  image,
  video,
}: ArticleJsonLdProps) {
  const { siteConfig } = useDocusaurusContext();
  const siteUrl = normalizeSiteUrl(
    siteConfig.url || "https://www.classifyre.com",
  );
  const { frontMatter } = useBlogPost();
  // The canonical URL ends in a slash; structured data has to name the same page.
  const articleUrl = `${siteUrl}${path.replace(/\/?$/, "/")}`;
  const articleImage = image ?? frontMatter.image;
  const modified = dateModified ?? datePublished;
  const inLanguage = LOCALE_INFO[stripLocalePrefix(path).locale].tag;

  const schema = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    "@id": `${articleUrl}#article`,
    headline,
    description,
    url: articleUrl,
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": articleUrl,
    },
    datePublished,
    dateModified: modified,
    ...(articleSection ? { articleSection } : {}),
    inLanguage,
    ...(articleImage
      ? {
          image: articleImage.startsWith("http")
            ? articleImage
            : `${siteUrl}${articleImage}`,
        }
      : {}),
    // The byline is the team, so the author is the organisation, not a person.
    author: {
      "@type": "Organization",
      "@id": `${siteUrl}/#organization`,
      name: authorName,
      url: `${siteUrl}/`,
    },
    publisher: {
      "@type": "Organization",
      "@id": `${siteUrl}/#organization`,
      name: "Classifyre",
      url: siteUrl,
    },
    ...(frontMatter.keywords ? { keywords: frontMatter.keywords } : {}),
    ...(about ? { about } : {}),
    ...(mentions ? { mentions } : {}),
    ...(video
      ? {
          video: {
            "@type": "VideoObject",
            name: video.name,
            description: video.description,
            thumbnailUrl: [
              `https://i.ytimg.com/vi/${video.youtubeId}/maxresdefault.jpg`,
            ],
            uploadDate: video.uploadDate,
            duration: video.duration,
            embedUrl: `https://www.youtube.com/embed/${video.youtubeId}`,
            url: `https://www.youtube.com/watch?v=${video.youtubeId}`,
            inLanguage: "en",
          },
        }
      : {}),
    ...(liveCaseUrl
      ? {
          potentialAction: {
            "@type": "ViewAction",
            name: liveCaseName
              ? `Open the ${liveCaseName} case file`
              : "Open live case",
            target: [liveCaseUrl],
          },
        }
      : {}),
  };

  return (
    <>
      <Head>
        <meta property="article:modified_time" content={modified} />
        {articleSection ? (
          <meta property="article:section" content={articleSection} />
        ) : null}
      </Head>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLdStringify(schema) }}
      />
    </>
  );
}
