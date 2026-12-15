// Written by `src/plugins/marketing-data-plugin.ts` during the build.
declare module "@generated/classifyre-marketing-data-plugin/default/releases.json" {
  import type { Release } from "@site/src/lib/changelog";
  const releases: Release[];
  export default releases;
}

declare module "@generated/classifyre-marketing-data-plugin/default/posts.json" {
  import type { BlogPostSummary } from "@site/src/lib/posts";
  const posts: BlogPostSummary[];
  export default posts;
}
