"use client";

import * as React from "react";
import { ESCALATION_SEVERITY, FINDING_SEVERITY_COLOR_BY_LEVEL } from "@workspace/ui/lib/finding-severity";
import type { BoardColor } from "@workspace/schemas/case-board";
import { ASSET_NODE, FINDING_NODE, type FindingVisualState, type SeverityKey } from "../lib/geometry";

/** The severity palette the old graph canvas used. */
export const SEVERITY_COLOR: Record<SeverityKey, string> = FINDING_SEVERITY_COLOR_BY_LEVEL;

/** Escalation marks are drawn in HIGH's colour, with its code ink on top. */
export const ESCALATION_COLOR = SEVERITY_COLOR[ESCALATION_SEVERITY];

/** Ink for the code inside a filled finding circle: amber is too light for white. */
export const CODE_INK: Record<SeverityKey, string> = {
  critical: "#ffffff",
  high: "#ffffff",
  medium: "#1c1917",
  low: "#ffffff",
  info: "#ffffff",
};

export const ESCALATION_INK = CODE_INK[ESCALATION_SEVERITY];

/** A finding circle's look: its state, or `ghost` for one not in the case. */
export type FindingLook = FindingVisualState | "ghost";

/**
 * A node's square: half side `r` around (cx, cy), drawn where the old graph
 * drew a circle. Edges meet it on its sides (lib/anchor.ts).
 */
function Sq({
  cx,
  cy,
  r,
  ...rest
}: { cx: number; cy: number; r: number } & Omit<React.SVGProps<SVGRectElement>, "x" | "y" | "width" | "height" | "r">) {
  return <rect x={cx - r} y={cy - r} width={2 * r} height={2 * r} rx={Math.min(2, r * 0.12)} {...rest} />;
}

/**
 * Runs along a square's border, one per severity, sized by share, from the
 * top's middle, clockwise: a dash each on the same square, offset in turn.
 */
function DonutArcs({
  cx,
  cy,
  r,
  mix,
}: {
  cx: number;
  cy: number;
  r: number;
  mix: ReadonlyArray<{ severity: SeverityKey; count: number }>;
}) {
  const total = mix.reduce((sum, m) => sum + m.count, 0);
  if (total === 0) return null;
  if (mix.length === 1) {
    return <Sq cx={cx} cy={cy} r={r} fill="none" stroke={SEVERITY_COLOR[mix[0]!.severity]} strokeWidth={3.5} />;
  }
  const gap = 1;
  // A rect's outline starts at its top-left corner: the top's middle is an eighth on.
  let start = 12.5;
  return (
    <>
      {mix.map((m) => {
        const share = (m.count / total) * 100;
        const dash = Math.max(0, share - gap);
        const offset = -(start + gap / 2);
        start += share;
        return (
          <rect
            key={m.severity}
            x={cx - r}
            y={cy - r}
            width={2 * r}
            height={2 * r}
            pathLength={100}
            fill="none"
            stroke={SEVERITY_COLOR[m.severity]}
            strokeWidth={3.5}
            strokeDasharray={`${dash} ${100 - dash}`}
            strokeDashoffset={offset}
          />
        );
      })}
    </>
  );
}

/**
 * An asset: an outlined square (the icon goes on top in HTML), a lime frame
 * when it is in the case, its findings' severity mix along its border while
 * they are folded away.
 */
export function AssetCircle({
  cx = ASSET_NODE.cx,
  cy = ASSET_NODE.cy,
  inCase,
  selected = false,
  pulse = false,
  missing = false,
  highlight = null,
  donut = null,
  ghost = false,
}: {
  cx?: number;
  cy?: number;
  inCase: boolean;
  selected?: boolean;
  pulse?: boolean;
  missing?: boolean;
  highlight?: BoardColor | null;
  donut?: ReadonlyArray<{ severity: SeverityKey; count: number }> | null;
  /** Found by a trace, not on the board: a dashed outline. */
  ghost?: boolean;
}) {
  const ring = ASSET_NODE.ring;
  return (
    <g>
      {highlight && (
        <Sq cx={cx} cy={cy} r={ring + 7} fill="none" stroke={`var(--cb-${highlight})`} strokeWidth={5} opacity={0.8} />
      )}
      {selected && <Sq className="cb-glow" cx={cx} cy={cy} r={ring + 4} fill="none" stroke="var(--cb-select)" strokeWidth={3} />}
      {pulse && <Sq className="cb-pulse-ring" cx={cx} cy={cy} r={ring + 4} fill="none" stroke="var(--cb-select)" />}
      {inCase && <Sq cx={cx} cy={cy} r={ring} fill="none" stroke="var(--cb-evidence)" strokeWidth={2.5} />}
      {/* A wider transparent square: the whole node is the place to grab. */}
      <Sq cx={cx} cy={cy} r={ASSET_NODE.r + 3} fill="var(--background)" opacity={0.01} />
      {donut && <DonutArcs cx={cx} cy={cy} r={ASSET_NODE.r + 2.25} mix={donut} />}
      <Sq
        cx={cx}
        cy={cy}
        r={ASSET_NODE.r - 2}
        fill="var(--background)"
        stroke={missing ? "var(--cb-contradicts)" : ghost ? "var(--muted-foreground)" : "var(--foreground)"}
        strokeWidth={1.75}
        strokeDasharray={missing ? "3 2" : ghost ? "4 3" : undefined}
      />
    </g>
  );
}

/**
 * A finding: a small square filled with its severity's colour. Settled findings go hollow (resolved keeps its colour,
 * dismissed and deleted turn grey and dashed); one gone from its source gets
 * the dashed red ring; one not in the case is a dashed grey ghost. An
 * escalated one wears a ring in HIGH's colour, static like every other state
 * (no motion on nodes).
 */
export function FindingCircle({
  cx = FINDING_NODE.cx,
  cy = FINDING_NODE.cy,
  severity,
  look,
  selected = false,
  highlight = null,
  escalated = false,
}: {
  cx?: number;
  cy?: number;
  severity: SeverityKey;
  look: FindingLook;
  selected?: boolean;
  highlight?: BoardColor | null;
  escalated?: boolean;
}) {
  const r = FINDING_NODE.r;
  // Outside a marker highlight, so both read when a finding has both.
  const escalation = r + (highlight ? 10 : 6);
  const color = SEVERITY_COLOR[severity];
  const hollow = look === "resolved" || look === "dismissed" || look === "deleted" || look === "ghost";
  const stroke =
    look === "resolved" ? color : hollow ? "var(--muted-foreground)" : "var(--foreground)";
  const dash =
    look === "dismissed" ? "3 2" : look === "deleted" ? "1 2" : look === "ghost" ? "2.5 2" : undefined;
  return (
    <g opacity={look === "deleted" ? 0.5 : look === "gone" ? 0.75 : 1}>
      {escalated && (
        <Sq
          data-escalated="true"
          cx={cx}
          cy={cy}
          r={escalation}
          fill="none"
          stroke={ESCALATION_COLOR}
          strokeWidth={2.5}
        />
      )}
      {highlight && (
        <Sq cx={cx} cy={cy} r={r + 6} fill="none" stroke={`var(--cb-${highlight})`} strokeWidth={4} opacity={0.8} />
      )}
      {selected && <Sq className="cb-glow" cx={cx} cy={cy} r={r + 4} fill="none" stroke="var(--cb-select)" strokeWidth={2.5} />}
      {look === "gone" && (
        <Sq cx={cx} cy={cy} r={r + 4} fill="none" stroke="var(--cb-contradicts)" strokeWidth={2} strokeDasharray="4 3" />
      )}
      <Sq
        cx={cx}
        cy={cy}
        r={r}
        fill={hollow ? "var(--background)" : color}
        stroke={stroke}
        strokeWidth={look === "resolved" ? 2.5 : hollow ? 1.5 : 2}
        strokeDasharray={dash}
      />
    </g>
  );
}

/** Text colour of a finding's code for a given look. */
export function codeInk(severity: SeverityKey, look: FindingLook): string {
  if (look === "resolved") return SEVERITY_COLOR[severity];
  if (look === "dismissed" || look === "deleted" || look === "ghost") return "var(--muted-foreground)";
  return CODE_INK[severity];
}
