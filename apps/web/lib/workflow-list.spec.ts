import {
  isWorkflowQueryNarrowed,
  listWorkflows,
  readWorkflowQuery,
} from "./workflow-list";

const workflow = (
  name: string,
  over: {
    owner?: string;
    output?: string;
    status?: string;
    ranAt?: string;
    cron?: string;
    enabled?: boolean;
    updatedAt?: string;
  } = {},
) => ({
  name,
  description: null,
  owner: {
    ref: `user:${over.owner ?? "ann"}`,
    displayName: over.owner ?? "ann",
  },
  outputs: over.output ? [{ name: over.output }] : [],
  scheduleEnabled: over.enabled ?? Boolean(over.cron),
  scheduleCron: over.cron ?? null,
  lastRun: over.status
    ? { status: over.status, createdAt: new Date(over.ranAt ?? 0) }
    : null,
  updatedAt: new Date(over.updatedAt ?? "2026-12-01"),
});

const list = [
  workflow("Orders", {
    output: "orders_by_country",
    status: "SUCCESS",
    ranAt: "2026-12-03",
    cron: "0 6 * * *",
    updatedAt: "2026-12-02",
  }),
  workflow("Churn", {
    owner: "ben",
    status: "ERROR",
    ranAt: "2026-12-05",
    updatedAt: "2026-12-04",
  }),
  // Switched off, but its time is remembered.
  workflow("Alerts", { cron: "0 7 * * *", enabled: false }),
] as unknown as Parameters<typeof listWorkflows>[0];

const names = (address: string) =>
  listWorkflows(list, readWorkflowQuery(new URLSearchParams(address))).map(
    (one) => one.name,
  );

describe("the list of workflows", () => {
  it("starts with the last updated, and narrows nothing", () => {
    expect(names("")).toEqual(["Churn", "Orders", "Alerts"]);
    expect(
      isWorkflowQueryNarrowed(readWorkflowQuery(new URLSearchParams())),
    ).toBe(false);
  });

  it.each([
    ["q=COUNTRY", ["Orders"]],
    ["q=ben", ["Churn"]],
    ["status=ERROR&status=NEVER", ["Churn", "Alerts"]],
    ["schedule=scheduled", ["Orders"]],
    ["schedule=manual", ["Churn", "Alerts"]],
    ["owner=user%3Aben", ["Churn"]],
    ["owner=user%3Aben&status=SUCCESS", []],
  ])("filters by %s", (address, expected) => {
    expect(names(address)).toEqual(expected);
    expect(
      isWorkflowQueryNarrowed(readWorkflowQuery(new URLSearchParams(address))),
    ).toBe(true);
  });

  it.each([
    ["sort=name", ["Alerts", "Churn", "Orders"]],
    ["sort=name&order=desc", ["Orders", "Churn", "Alerts"]],
    ["sort=lastRun", ["Churn", "Orders", "Alerts"]],
    ["sort=schedule", ["Orders", "Alerts", "Churn"]],
    ["sort=owner&order=desc", ["Churn", "Alerts", "Orders"]],
  ])("sorts by %s", (address, expected) => {
    expect(names(address)).toEqual(expected);
  });

  it("opens the page an address names, and the first for nonsense", () => {
    const paging = (address: string) => {
      const { page, pageSize } = readWorkflowQuery(
        new URLSearchParams(address),
      );
      return [page, pageSize];
    };
    expect(paging("")).toEqual([1, 20]);
    expect(paging("page=3&pageSize=50")).toEqual([3, 50]);
    expect(paging("page=0&pageSize=7")).toEqual([1, 20]);
    expect(paging("page=1.5&pageSize=x")).toEqual([1, 20]);
    // Another page is no filter to clear.
    expect(
      isWorkflowQueryNarrowed(readWorkflowQuery(new URLSearchParams("page=2"))),
    ).toBe(false);
  });

  it("ignores what an address makes up", () => {
    expect(names("sort=price&order=up&status=LATE&schedule=x")).toEqual(
      names(""),
    );
  });
});
