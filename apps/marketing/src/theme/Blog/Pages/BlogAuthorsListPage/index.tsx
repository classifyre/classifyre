import Original from "@theme-original/Blog/Pages/BlogAuthorsListPage";
import type { ComponentProps } from "react";

import { NoIndex } from "@site/src/components/no-index";

/** There is one author, so the page has nothing to rank for. */
export default function BlogAuthorsListPageWrapper(
  props: ComponentProps<typeof Original>,
) {
  return (
    <>
      <Original {...props} />
      <NoIndex />
    </>
  );
}
