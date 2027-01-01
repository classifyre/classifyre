/**
 * Public Classifyre URLs that more than one app has to know.
 *
 * The privacy policy is published once, on the marketing site, and linked to
 * from the docs site and from app deployments — so the origin cannot live in a
 * per-app env var without the three drifting apart.
 */

export const marketingSiteUrl = "https://www.classifyre.com";
export const docsSiteUrl = "https://docs.classifyre.com";
export const showcaseSiteUrl = "https://showcase.classifyre.com";

/** Absolute URL of the privacy & cookie policy (apps/marketing/src/pages/privacy.tsx). */
export const privacyPolicyUrl = `${marketingSiteUrl}/privacy/`;

/**
 * The two ways to get an own instance. Linked from the app itself (a demo-mode
 * deployment turns every blocked action into a pointer at these) as well as
 * from the marketing site, so they belong here rather than in either app.
 */
export const getStartedUrl = `${marketingSiteUrl}/get/`;
export const helmDeploymentUrl = `${docsSiteUrl}/deployment/kubernetes/`;

export const repositoryUrl = "https://github.com/classifyre/classifyre";
export const youtubeUrl = "https://youtube.com/@classifyre";
export const xUrl = "https://x.com/Classifyre";
export const substackUrl = "https://classifyre.substack.com";
export const slackUrl =
  "https://join.slack.com/t/classifyre/shared_invite/zt-4mdqv0ead-9vUOjJWC1T2B7ClhS9~Gnw";
export const contactEmail = "contact@classifyre.com";

/** The latest GitHub release, for release notes and source tarballs. */
export const releasesLatestUrl = `${repositoryUrl}/releases/latest`;

/**
 * The release notes page on the marketing site, optionally deep-linked to one
 * version (`#0.8.0`; a leading `v`, as in a git tag, is accepted).
 */
export function releaseNotesUrl(version?: string): string {
  const base = `${marketingSiteUrl}/release-notes/`;
  const clean = version?.replace(/^v/, "");
  return clean ? `${base}#${clean}` : base;
}

/**
 * The all-in-one image, quoted verbatim in `docker run` lines. One image with
 * the whole product inside it — see docker/README.md.
 */
export const dockerImageRef = "classifyre/all-in-one";

/** The OCI reference of the Helm chart, quoted verbatim in install commands. */
export const helmChartRef =
  "oci://registry-1.docker.io/classifyre/classifyre-core";

/**
 * Marketing-site routes as *paths*, not URLs.
 *
 * The shared footer renders the same set of links on the marketing site (where
 * they resolve same-origin) and on the docs site (where they have to be
 * prefixed with the marketing origin), so the paths are written once here and
 * the origin is applied by the caller. `trailingSlash` is on for both sites.
 */
export const marketingPaths = {
  home: "/",
  get: "/get/",
  sources: "/sources/",
  support: "/support/",
  madeInEurope: "/made-in-europe/",
  blog: "/blog/",
  security: "/security/",
  privacy: "/privacy/",
  imprint: "/impressum/",
  releaseNotes: "/release-notes/",
} as const;
