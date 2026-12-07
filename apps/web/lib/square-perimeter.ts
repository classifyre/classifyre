/**
 * Runs along a square's border, for the severity mix drawn around a square
 * node (the square's answer to a donut). Positions run from 0 at the middle
 * of the top side, clockwise, to 1 back there.
 */

interface XY {
  x: number;
  y: number;
}

/** The corners, by how far along the border (in half sides) each one sits. */
const CORNERS: ReadonlyArray<[number, number, number]> = [
  [1, 1, -1],
  [3, 1, 1],
  [5, -1, 1],
  [7, -1, -1],
];

function at(x: number, y: number, r: number, d: number): XY {
  const u = ((d % 8) + 8) % 8;
  if (u <= 1) return { x: x + u * r, y: y - r };
  if (u <= 3) return { x: x + r, y: y - r + (u - 1) * r };
  if (u <= 5) return { x: x + r - (u - 3) * r, y: y + r };
  if (u <= 7) return { x: x - r, y: y + r - (u - 5) * r };
  return { x: x - r + (u - 7) * r, y: y - r };
}

/** The points of the border from `t0` to `t1` (0–1) of a square around (x, y), half side `r`. */
export function squareRun(x: number, y: number, r: number, t0: number, t1: number): XY[] {
  const d0 = t0 * 8;
  const d1 = t1 * 8;
  const out = [at(x, y, r, d0)];
  for (const [d, sx, sy] of CORNERS) if (d > d0 && d < d1) out.push({ x: x + sx * r, y: y + sy * r });
  // A full run ends where it began, not at the start's own point taken modulo.
  out.push(d1 >= 8 ? { x, y: y - r } : at(x, y, r, d1));
  return out;
}

/** How far from its centre a square of half side `h` reaches along the unit direction (ux, uy). */
export function squareReach(ux: number, uy: number, h: number): number {
  const m = Math.max(Math.abs(ux), Math.abs(uy));
  return m > 0 ? h / m : h;
}
