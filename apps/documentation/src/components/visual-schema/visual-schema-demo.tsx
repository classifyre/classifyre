import BrowserOnly from "@docusaurus/BrowserOnly";
import * as React from "react";
import type { VisualSchemaSceneName } from "./visual-schema-demo-inner";

const LazyVisualSchemaDemoInner = React.lazy(() =>
  import("./visual-schema-demo-inner").then((m) => ({
    default: m.VisualSchemaDemoInner,
  })),
);

/**
 * Interactive mocked Visual Schema canvas embedded directly in docs pages.
 */
export function VisualSchemaDemo({
  scene = "overview",
  height = 460,
  caption,
}: {
  scene?: VisualSchemaSceneName;
  height?: number;
  caption?: string;
}) {
  const fallback = (
    <div className="h-[460px] w-full animate-pulse rounded-[4px] border border-border bg-muted/40" />
  );

  return (
    <figure className="my-6">
      <BrowserOnly fallback={fallback}>
        {() => (
          <React.Suspense fallback={fallback}>
            <LazyVisualSchemaDemoInner scene={scene} height={height} />
          </React.Suspense>
        )}
      </BrowserOnly>
      {caption && (
        <figcaption className="mt-2 text-sm text-muted-foreground">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}
