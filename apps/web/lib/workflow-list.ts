import type { WorkflowDto } from "@workspace/api-client";
import type { SortOrder } from "@/lib/sort-data-products";

/** The columns of the list, in the order of `ia/objects.md`. */
export const WORKFLOW_SORTS = [
  "name",
  "builds",
  "lastRun",
  "schedule",
  "owner",
  "updated",
] as const;
export type WorkflowSort = (typeof WORKFLOW_SORTS)[number];

/** What the last run came to; NEVER for a workflow that has not run. */
export const LAST_RUN_FILTERS = [
  "SUCCESS",
  "ERROR",
  "CANCELLED",
  "PENDING",
  "RUNNING",
  "CHECKING",
  "NEVER",
] as const;
export type LastRunFilter = (typeof LAST_RUN_FILTERS)[number];

export const WORKFLOW_PAGE_SIZES = [20, 50, 100];

export type ScheduleFilter = "scheduled" | "manual";

export interface WorkflowListQuery {
  search: string;
  lastRun: LastRunFilter[];
  schedule: ScheduleFilter | null;
  /** Refs of owners; empty: everyone. */
  owners: string[];
  sort: WorkflowSort;
  order: SortOrder;
  /** From 1; it may be past the end when the list got shorter. */
  page: number;
  pageSize: number;
}

type Listed = Pick<
  WorkflowDto,
  | "name"
  | "description"
  | "owner"
  | "outputs"
  | "scheduleEnabled"
  | "scheduleCron"
  | "lastRun"
  | "updatedAt"
>;

/** Dates start with the latest; words start at A. */
export function defaultWorkflowOrder(sort: WorkflowSort): SortOrder {
  return sort === "lastRun" || sort === "updated" ? "desc" : "asc";
}

/** The list as its address describes it; what it does not know is left out. */
export function readWorkflowQuery(
  params: Pick<URLSearchParams, "get" | "getAll">,
): WorkflowListQuery {
  const sort =
    WORKFLOW_SORTS.find((one) => one === params.get("sort")) ?? "updated";
  const order = params.get("order");
  const schedule = params.get("schedule");
  const wanted = params.getAll("status");
  const page = Number(params.get("page"));
  const pageSize = Number(params.get("pageSize"));
  return {
    search: params.get("q") ?? "",
    lastRun: LAST_RUN_FILTERS.filter((one) => wanted.includes(one)),
    schedule:
      schedule === "scheduled" || schedule === "manual" ? schedule : null,
    owners: params.getAll("owner"),
    sort,
    order:
      order === "asc" || order === "desc" ? order : defaultWorkflowOrder(sort),
    page: Number.isInteger(page) && page > 0 ? page : 1,
    pageSize: WORKFLOW_PAGE_SIZES.includes(pageSize)
      ? pageSize
      : WORKFLOW_PAGE_SIZES[0]!,
  };
}

export const isWorkflowQueryNarrowed = (query: WorkflowListQuery): boolean =>
  query.search.trim() !== "" ||
  query.lastRun.length > 0 ||
  query.schedule !== null ||
  query.owners.length > 0;

export const isScheduled = (
  workflow: Pick<WorkflowDto, "scheduleEnabled" | "scheduleCron">,
): boolean => workflow.scheduleEnabled && Boolean(workflow.scheduleCron);

/** The rows an address asks for, in its order; what ties is in order of its name. */
export function listWorkflows<T extends Listed>(
  workflows: readonly T[],
  query: WorkflowListQuery,
): T[] {
  const wanted = query.search.trim().toLowerCase();
  const time = (value: Date | string | null | undefined) =>
    value ? new Date(value).getTime() : 0;
  const byName = (a: T, b: T) => a.name.localeCompare(b.name);
  const ascending: Record<WorkflowSort, (a: T, b: T) => number> = {
    name: byName,
    builds: (a, b) =>
      (a.outputs[0]?.name ?? "").localeCompare(b.outputs[0]?.name ?? ""),
    lastRun: (a, b) => time(a.lastRun?.createdAt) - time(b.lastRun?.createdAt),
    // Those that run by themselves first.
    schedule: (a, b) => Number(isScheduled(b)) - Number(isScheduled(a)),
    owner: (a, b) => a.owner.displayName.localeCompare(b.owner.displayName),
    updated: (a, b) => time(a.updatedAt) - time(b.updatedAt),
  };
  const sign = query.order === "asc" ? 1 : -1;
  return workflows
    .filter((workflow) => {
      const text = [
        workflow.name,
        workflow.description ?? "",
        workflow.owner.displayName,
        ...workflow.outputs.map((output) => output.name),
      ]
        .join("\n")
        .toLowerCase();
      return (
        text.includes(wanted) &&
        (!query.lastRun.length ||
          query.lastRun.includes(
            (workflow.lastRun?.status ?? "NEVER") as LastRunFilter,
          )) &&
        (!query.schedule ||
          (query.schedule === "scheduled") === isScheduled(workflow)) &&
        (!query.owners.length || query.owners.includes(workflow.owner.ref))
      );
    })
    .sort((a, b) => sign * ascending[query.sort](a, b) || byName(a, b));
}
