"use client";

import * as React from "react";
import type { NodeProps } from "@xyflow/react";
import { Ports } from "@workspace/case-board/components/ports";
import { SubjectCardView } from "@workspace/case-board/components/subject-card";
import { affectedIcon, useAffectedText } from "@/components/incidents/affected";
import { leadSignal } from "@/lib/incidents";
import { useBoard, useUi } from "../store/board-context";
import type { BoardNode } from "../store/projection";

/**
 * A source, workflow or Data Product the incident affects, and what is wrong
 * with it. The server puts it here with the incident and keeps its state;
 * a double click opens everything that was seen.
 */
export const SubjectNode = React.memo(function SubjectNode({ id, selected }: NodeProps<BoardNode>) {
  const text = useAffectedText();
  const item = useBoard((s) => s.items.get(id));
  const affected = useBoard((s) => s.affected.get(id));
  const readOnly = useBoard((s) => s.readOnly);
  const pulse = useUi((s) => s.pulse === id);
  if (!item || !affected) return null;
  const signal = leadSignal(affected);

  return (
    <div className="relative">
      <SubjectCardView
        icon={affectedIcon(affected)}
        kind={text.kind(affected.type)}
        name={affected.name}
        state={affected.state}
        stateLabel={text.state(affected.state)}
        detail={signal ? text.line(signal) : null}
        selected={selected}
        pending={item.pending}
        highlight={item.style.highlight ?? null}
        pulse={pulse}
      />
      <Ports connectable={!readOnly} />
    </div>
  );
});
