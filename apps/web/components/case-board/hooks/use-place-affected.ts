"use client";

import * as React from "react";
import { SUBJECT_CARD_SIZE } from "@workspace/schemas/case-board";
import type { AffectedOption } from "@/components/incidents/affected-picker";
import { affectedKey } from "@/lib/incidents";
import { useBoard, useBoardStore } from "../store/board-context";
import { addSubject } from "../store/commands";
import { freeSpotNear, takenRects } from "../store/geometry";
import { useVisibleCentre } from "./use-visible-centre";

/** What the incident affects, by object: the SUBJECT item standing for each. */
export function useAffectedItems(): ReadonlyMap<string, string> {
  const affected = useBoard((s) => s.affected);
  const items = useBoard((s) => s.items);
  return React.useMemo(
    () =>
      new Map(
        [...affected].filter(([itemId]) => items.has(itemId)).map(([itemId, object]) => [affectedKey(object), itemId]),
      ),
    [affected, items],
  );
}

/** Add an object to the incident near the middle of the view, or fly to it when it is there. */
export function usePlaceAffected(onFlyTo?: (nodeId: string) => void) {
  const store = useBoardStore();
  const centre = useVisibleCentre();
  const placed = useAffectedItems();
  return React.useCallback(
    (option: AffectedOption) => {
      const there = placed.get(affectedKey(option));
      if (there) {
        onFlyTo?.(there);
        return;
      }
      const s = store.getState();
      const at = centre();
      const size = { ...SUBJECT_CARD_SIZE };
      const spot = freeSpotNear({ x: at.x - size.width / 2, y: at.y - size.height / 2 }, size, takenRects(s));
      const cmd = addSubject(option, spot, { label: option.name, sourceType: option.sourceType });
      s.run(cmd);
      // Its node appears on the next render.
      requestAnimationFrame(() => requestAnimationFrame(() => onFlyTo?.(cmd.itemId)));
    },
    [store, centre, placed, onFlyTo],
  );
}
