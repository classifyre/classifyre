"use client";

import * as React from "react";
import type { Node, NodeChangeset } from "@xyflow/react";

type NodeSizes = Record<string, { width: number; height: number }>;

/**
 * Measured node sizes, for a canvas that rebuilds its nodes from its own state.
 * React Flow can neither fit, drag nor wire an unmeasured node, so hand each
 * size back as the node's `measured`.
 */
export function useNodeSizes() {
  const [sizes, setSizes] = React.useState<NodeSizes>({});
  const keepSizes = React.useCallback((changes: NodeChangeset<Node>) => {
    const resized: NodeSizes = {};
    for (const change of changes) {
      if (change.type === "dimensions" && change.dimensions) resized[change.id] = change.dimensions;
    }
    if (Object.keys(resized).length > 0) setSizes((prev) => ({ ...prev, ...resized }));
  }, []);
  return { sizes, keepSizes };
}
