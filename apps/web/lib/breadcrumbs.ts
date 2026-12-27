/**
 * The trail in the app header, worked out from the address alone. A crumb may
 * only link to a page that exists: `breadcrumbs.spec.ts` checks every route.
 */

/**
 * A route segment that names a record rather than a page: a UUID, or an id
 * with digits in it. Plain words ("investigations", "inquiries") are pages,
 * however long — treating every 8+ letter segment as an id is what cut
 * "investigations" down to "investig".
 */
export function isIdSegment(segment: string): boolean {
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(segment)) return true;
  return segment.length >= 8 && /^[a-zA-Z0-9_-]+$/.test(segment) && /\d/.test(segment);
}

/** Whether the segment names a record. A glossary term's key does, though it looks like no id. */
export function isRecordSegment(segments: string[], index: number): boolean {
  return (
    isIdSegment(segments[index] ?? "") ||
    segments[index - 1] === "terms" ||
    (segments[index - 1] === "metrics" && segments[index] !== "new")
  );
}

/** Segments that are only part of an address: no page, and no name a person would look for. */
function isSilent(segments: string[], index: number): boolean {
  const segment = segments[index];
  const previous = segments[index - 1];
  return (
    (segment === "terms" && previous === "glossary") ||
    (segment === "providers" && previous === "ai") ||
    (segment === "investigation" && previous === "new")
  );
}

/**
 * Where a crumb links to. Some segments have no page of their own: a list that
 * is a tab, a case's evidence, a provider that is only ever edited. They point
 * at the page that shows them.
 */
function crumbPath(segments: string[], index: number): string {
  const path = `/${segments.slice(0, index + 1).join("/")}`;
  if (path === "/scans") return "/sources?tab=scans";
  if (index === 2 && segments[2] === "scans") return `/${segments[0]}/${segments[1]}?tab=scans`;
  if (segments[0] === "data-products" && segments[2] === "metrics") {
    const tab = `/data-products/${segments[1]}?tab=metrics`;
    if (index === 2) return tab;
    if (index === 3 && segments[3] !== "new")
      return `${tab}&metric=${segments[3]}`;
  }
  if (path === "/cases/inquiries") return "/cases?tab=inquiries";
  if (path === "/settings/agents") return "/settings?tab=agents";
  if (path === "/settings/ai") return "/settings?tab=ai";
  if (segments[0] === "cases" && index === 2 && segments[2] === "evidence") return `/cases/${segments[1]}`;
  if (segments[2] === "providers" && index === 3 && segments[3] !== "new") return `${path}/edit`;
  return path;
}

/** The crumbs of an address: which segment each one names, and the workspace path it opens. */
export function crumbTrail(segments: string[]): { index: number; path: string }[] {
  return segments.flatMap((_, index) =>
    isSilent(segments, index) ? [] : [{ index, path: crumbPath(segments, index) }],
  );
}
