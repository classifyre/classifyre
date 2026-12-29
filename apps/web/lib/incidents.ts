import type { CaseSubjectDto } from "@workspace/api-client";
import type { BoardSubjectType } from "@workspace/schemas/case-board";
import type { SubjectState } from "@workspace/case-board/components/subject-card";

/** What an incident can affect: its three kinds of object. */
export type AffectedType = BoardSubjectType;

export interface AffectedRef {
  type: AffectedType;
  id: string;
}

export interface AffectedSignal {
  id: string;
  kind: "scan_failed" | "findings_spike" | "workflow_failed" | "data_product_health";
  severity: string;
  details: { failures?: number; reason?: string; findings?: number; usual?: number; status?: string };
  /** The page that explains it: the scan, the workflow, the Data Product. */
  path: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  recoveredAt: string | null;
}

/** An affected object as an incident shows it. */
export interface AffectedObject {
  /** Its entry on the incident; empty until the server has made one. */
  entryId: string;
  type: AffectedType;
  id: string;
  name: string;
  sourceType: string | null;
  state: SubjectState;
  signals: AffectedSignal[];
}

const iso = (value: Date | string): string => new Date(value).toISOString();

export function toAffected(dto: CaseSubjectDto): AffectedObject {
  return {
    entryId: dto.id,
    type: dto.subjectType as AffectedType,
    id: dto.subjectId,
    name: dto.name,
    sourceType: dto.sourceType ?? null,
    state: dto.missing ? "missing" : (dto.state as SubjectState),
    signals: dto.signals.map((s) => ({
      id: s.id,
      kind: s.kind as AffectedSignal["kind"],
      severity: s.severity,
      details: (s.details ?? {}) as AffectedSignal["details"],
      path: s.path ?? null,
      firstSeenAt: iso(s.firstSeenAt),
      lastSeenAt: iso(s.lastSeenAt),
      recoveredAt: s.recoveredAt ? iso(s.recoveredAt) : null,
    })),
  };
}

const PAGES: Record<AffectedType, string> = {
  source: "/sources",
  workflow: "/workflows",
  data_product: "/data-products",
};

export const affectedKey = (ref: AffectedRef): string => `${ref.type}:${ref.id}`;
export const affectedPath = (ref: AffectedRef): string => `${PAGES[ref.type]}/${encodeURIComponent(ref.id)}`;

/** What is wrong now, or was last: the one line a card has room for. */
export function leadSignal(affected: Pick<AffectedObject, "signals">): AffectedSignal | null {
  return affected.signals.find((s) => !s.recoveredAt) ?? affected.signals[0] ?? null;
}
