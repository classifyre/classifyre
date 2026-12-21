import * as React from "react";
import { FloatingPanel, type FloatingRect } from "@/components/floating-panel";

/** A floating panel that shows the rect it last handed back. */
export function FloatingPanelHarness({ start }: { start: FloatingRect }) {
  const [rect, setRect] = React.useState(start);
  return (
    <div>
      <output data-testid="saved-rect">{JSON.stringify(rect)}</output>
      <FloatingPanel
        rect={rect}
        onRectChange={setRect}
        title="Move the panel"
        data-testid="panel"
      >
        <p>Inside</p>
      </FloatingPanel>
    </div>
  );
}
