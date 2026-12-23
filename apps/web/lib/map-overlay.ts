import type { ExploreOverlayResponseDto, ExploreOverlayTermDto } from "@workspace/api-client";

/** What Discover Assets lays over the map, one at a time (`?by=`). */
export const MAP_OVERLAYS = ["glossary", "products", "duplicates"] as const;
export type MapOverlay = (typeof MAP_OVERLAYS)[number];

export const readOverlay = (value: string | null): MapOverlay | null =>
  (MAP_OVERLAYS as readonly string[]).includes(value ?? "") ? (value as MapOverlay) : null;

/** The map's own part of the address besides the place. */
export const OVERLAY_URL_KEYS = ["by", "term", "scheme", "narrower", "product"] as const;

export const DUPLICATE_COLOR = "#8b5cf6";
/** A scheme without a colour of its own, as on the glossary's map. */
const NO_COLOR = "#94a3b8";
const ENTITY_COLORS: Record<string, string> = {
  PERSON: "#db2777",
  ORGANIZATION: "#0f766e",
  LOCATION: "#ca8a04",
  REFERENCE: "#4f46e5",
  TERM: "#0891b2",
  OTHER: "#78716c",
};
/** Readable on both themes; for terms that would share a colour. */
const PALETTE = [
  "#2563eb", "#ea580c", "#16a34a", "#9333ea", "#0891b2", "#db2777",
  "#ca8a04", "#4f46e5", "#65a30d", "#dc2626", "#0d9488", "#92400e",
];

const channels = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
/** Two colours a small swatch cannot tell apart: the greys of a glossary. */
const alike = (a: string, b: string) => {
  const other = channels(b);
  return Math.hypot(...channels(a).map((v, i) => v - other[i]!)) < 90;
};

const hash = (text: string) => [...text].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) >>> 0, 7);

/**
 * A colour for each legend entry. A scheme always has the one chosen for it in
 * the glossary. Terms of one scheme would all look the same, so only the first
 * keeps the scheme's; the others, and terms whose schemes look alike, get one
 * each, by key so that it stays theirs from level to level. So do Data Products,
 * which have no colour of their own.
 */
export function legendColors(legend: ExploreOverlayTermDto[], legendOf: ExploreOverlayResponseDto["legendOf"]): Map<string, string> {
  const colors = new Map<string, string>();
  const used = new Set<string>();
  for (const entry of legend) {
    let color = (entry.entityType && ENTITY_COLORS[entry.entityType]) || entry.color?.toLowerCase() || NO_COLOR;
    if (legendOf === "product" || (legendOf === "term" && [...used].some((other) => alike(color, other)))) {
      const start = hash(entry.key);
      for (let i = 0; i < PALETTE.length; i++) {
        const next = PALETTE[(start + i) % PALETTE.length]!;
        if (used.has(next)) continue;
        color = next;
        break;
      }
    }
    used.add(color);
    colors.set(entry.node, color);
  }
  return colors;
}

/** The strip along a card's foot, and what it says in words. */
export interface CardStrip {
  /** `share` of the card's width, 0 to 1. */
  bands: Array<{ color: string; share: number }>;
  /** Legend entries on the card, most assets first. */
  terms: string[];
  /** Assets of the card with a duplicate; 0 outside that overlay. */
  duplicates: number;
}

/**
 * What each card shows. Everything on it, side by side, by how many of its
 * assets carry each; or with one entry `lit`, that entry's part of the card.
 */
export function cardStrips(
  overlay: ExploreOverlayResponseDto,
  colors: Map<string, string>,
  totals: Map<string, number>,
  lit: string | null,
): Map<string, CardStrip> {
  const strips = new Map<string, CardStrip>();
  const partOf = (card: string, count: number) => Math.min(1, count / Math.max(1, totals.get(card) ?? count));
  for (const { card, count } of overlay.duplicates) {
    strips.set(card, { bands: [{ color: DUPLICATE_COLOR, share: partOf(card, count) }], terms: [], duplicates: count });
  }
  const byCard = new Map<string, Array<{ term: string; count: number }>>();
  for (const mark of overlay.marks) byCard.set(mark.card, [...(byCard.get(mark.card) ?? []), mark]);
  const order = new Map(overlay.legend.map((entry, i) => [entry.node, i]));
  for (const [card, marks] of byCard) {
    marks.sort((a, b) => b.count - a.count || order.get(a.term)! - order.get(b.term)!);
    const sum = marks.reduce((total, m) => total + m.count, 0);
    strips.set(card, {
      bands: lit
        ? marks.filter((m) => m.term === lit).map((m) => ({ color: colors.get(m.term)!, share: partOf(card, m.count) }))
        : marks.map((m) => ({ color: colors.get(m.term)!, share: m.count / sum })),
      terms: marks.map((m) => m.term),
      duplicates: 0,
    });
  }
  return strips;
}

/**
 * The cards to light instead of the selected card's lineage: those with the
 * legend entry clicked, or those holding a duplicate of the selected card.
 * Null leaves the lineage lit.
 */
export function overlayHighlight(
  overlay: ExploreOverlayResponseDto | null,
  lit: string | null,
  selected: string | null,
): Set<string> | null {
  if (!overlay) return null;
  if (lit) return new Set(overlay.marks.filter((m) => m.term === lit).map((m) => m.card));
  if (overlay.by !== "duplicates" || !selected) return null;
  const twins = overlay.pairs.flatMap((p) => (p.from === selected ? [p.to] : p.to === selected ? [p.from] : []));
  return twins.length ? new Set([selected, ...twins]) : null;
}

/** The map narrowed to a term (and what is narrower) or a scheme, in its colours. */
export function mapHref(filter: { term: string } | { scheme: string }): string {
  const params = new URLSearchParams({ by: "glossary", ...filter, ...("term" in filter ? { narrower: "1" } : {}) });
  return `/assets?${params.toString()}`;
}
