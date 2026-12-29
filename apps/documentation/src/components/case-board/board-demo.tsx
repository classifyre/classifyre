import "@xyflow/react/dist/base.css";
import "@workspace/case-board/board.css";

import BrowserOnly from "@docusaurus/BrowserOnly";
import * as React from "react";
import { SCENES, type SceneName } from "./scenes";

const LazyBoardDemo = React.lazy(() =>
  import("@workspace/case-board/demo").then((m) => ({ default: m.BoardDemo })),
);

/**
 * A live incident board inside a docs page, drawn by the board's own components.
 * Readers can drag things, select, focus a hypothesis and pull links; Reset
 * puts the scene back. Nothing is saved anywhere.
 */
export function CaseBoardDemo({
  scene,
  height = 420,
  zoom,
  caption,
}: {
  scene: SceneName;
  height?: number;
  zoom?: number;
  caption?: string;
}) {
  const { label, ...definition } = SCENES[scene];
  const fallback = <div className="h-full w-full animate-pulse bg-muted/40" />;

  return (
    <figure className="my-6">
      <div style={{ height }} className="rounded-[4px] border border-border">
        <BrowserOnly fallback={fallback}>
          {() => (
            <React.Suspense fallback={fallback}>
              <LazyBoardDemo
                scene={definition}
                height={height - 2}
                zoom={zoom}
                label={label}
                className="border-0"
              />
            </React.Suspense>
          )}
        </BrowserOnly>
      </div>
      {caption && (
        <figcaption className="mt-2 text-sm text-muted-foreground">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}
