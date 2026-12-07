import { squareRun } from "@/lib/square-perimeter";
import { SEVERITY_COLORS } from "./graph-types";
import type { AssetFindingStats, SeverityArc } from "./explorer-types";

/** Fixed severity ordering so donut segments always read worst-first. */
const SEVERITY_ORDER = ["CRITICAL", "HIGH", "MEDIUM", "LOW", "INFO"];

/** Convert per-severity counts into proportional donut arcs. */
export function severityArcsOf(stats: AssetFindingStats): SeverityArc[] {
  if (stats.total === 0) return [];
  const keys = [
    ...SEVERITY_ORDER.filter((k) => stats.severityCounts[k]),
    ...Object.keys(stats.severityCounts).filter((k) => !SEVERITY_ORDER.includes(k)),
  ];
  return keys.map((k) => ({
    color: SEVERITY_COLORS[k] ?? SEVERITY_COLORS.INFO!,
    fraction: stats.severityCounts[k]! / stats.total,
  }));
}

/**
 * A node's square, as a path to fill or stroke: half side `r` around (x, y),
 * a little smaller than the circle it replaces so it weighs the same.
 */
export function squarePath(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  const h = r * SQUARE_SCALE;
  ctx.rect(x - h, y - h, 2 * h, 2 * h);
}

/** A square of half side 0.89 r has the area of a circle of radius r. */
export const SQUARE_SCALE = 0.89;

/**
 * Severity mix around a square node: one run along its border per severity,
 * proportional to its share of the findings, from the top's middle,
 * clockwise. Gives a collapsed asset its "how bad is it" signal at a glance.
 */
export function drawSeverityDonut(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  arcs: SeverityArc[],
) {
  if (arcs.length === 0) return;
  ctx.save();
  ctx.lineWidth = 3.5;
  ctx.lineCap = "butt";
  ctx.lineJoin = "miter";
  const h = radius * SQUARE_SCALE;
  let start = 0;
  const gap = arcs.length > 1 ? 0.01 : 0;
  for (const arc of arcs) {
    const run = squareRun(x, y, h, start + gap / 2, start + arc.fraction - gap / 2);
    ctx.beginPath();
    run.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.strokeStyle = arc.color;
    ctx.stroke();
    start += arc.fraction;
  }
  ctx.restore();
}
