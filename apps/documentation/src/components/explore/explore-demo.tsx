import "@xyflow/react/dist/base.css";
import "@workspace/case-board/board.css";

import BrowserOnly from "@docusaurus/BrowserOnly";
import * as React from "react";
import { EXPLORE_SCENES, type ExploreSceneName } from "./scenes";

const LazyExploreDemo = React.lazy(() =>
  import("@workspace/case-board/explore").then((m) => ({
    default: m.ExploreDemo,
  })),
);

/**
 * A live Explore canvas inside a docs page, drawn by the app's own components.
 */
export function ExploreDemo({
  scene,
  height = 460,
  caption,
}: {
  scene: ExploreSceneName;
  height?: number;
  caption?: string;
}) {
  const { label, ...definition } = EXPLORE_SCENES[scene];
  const fallback = (
    <div className="h-[520px] w-full animate-pulse bg-muted/40" />
  );

  return (
    <figure className="my-6">
      <BrowserOnly fallback={fallback}>
        {() => (
          <React.Suspense fallback={fallback}>
            <LazyExploreDemo scene={definition} height={height} label={label} />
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
