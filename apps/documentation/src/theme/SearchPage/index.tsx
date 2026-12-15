import Original from "@theme-original/SearchPage";
import type { ComponentProps } from "react";

import { NoIndex } from "@site/src/components/no-index";

/** Search results are not search results. */
export default function SearchPageWrapper(
  props: ComponentProps<typeof Original>,
) {
  return (
    <>
      <Original {...props} />
      <NoIndex />
    </>
  );
}
