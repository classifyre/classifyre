import Original from "@theme-original/BlogTagsListPage";
import type { ComponentProps } from "react";

import { NoIndex } from "@site/src/components/no-index";

/** A bare list of tags is not a search result. */
export default function BlogTagsListPageWrapper(
  props: ComponentProps<typeof Original>,
) {
  return (
    <>
      <Original {...props} />
      <NoIndex />
    </>
  );
}
