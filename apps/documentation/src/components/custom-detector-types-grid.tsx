import useBaseUrl from "@docusaurus/useBaseUrl";
import { CustomDetectorTypesGrid as Grid } from "@workspace/ui/components/custom-detector-types-grid";
import type { ComponentProps } from "react";

/**
 * The shared grid links its cards with plain `<a href>`, which knows nothing of
 * the base path: inside the web app the docs live under /docs/.
 */
export function CustomDetectorTypesGrid({
  hrefBase,
  ...props
}: ComponentProps<typeof Grid>) {
  const base = useBaseUrl(hrefBase ?? "/");
  return <Grid {...props} hrefBase={hrefBase ? base : undefined} />;
}
