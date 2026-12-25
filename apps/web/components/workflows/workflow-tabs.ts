import { useCan } from "@/hooks/use-me";

const TABS = [
  "notebook",
  "tables",
  "runs",
  "scans",
  "versions",
  "activity",
  "settings",
] as const;
export type WorkflowTab = (typeof TABS)[number];

/** The tabs of a workflow that the person may open, in order. */
export function useWorkflowTabs(): readonly WorkflowTab[] {
  const canViewActivity = useCan("activity.view");
  return TABS.filter((tab) => tab !== "activity" || canViewActivity);
}
