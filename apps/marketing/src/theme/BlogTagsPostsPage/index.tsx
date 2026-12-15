import Original from "@theme-original/BlogTagsPostsPage";
import type { ComponentProps } from "react";

import { NoIndex } from "@site/src/components/no-index";

/** Useful to readers, thin for search: most tags hold a single post. */
export default function BlogTagsPostsPageWrapper(
  props: ComponentProps<typeof Original>,
) {
  return (
    <>
      <Original {...props} />
      <NoIndex />
    </>
  );
}
