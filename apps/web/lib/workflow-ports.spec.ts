import type { WorkflowDto } from "@workspace/api-client";
import { portNamesOf, sharePath, workflowChoices } from "./workflow-ports";

const tables = (...outputs: string[]) => outputs.map((output) => ({ output }));

describe("portNamesOf", () => {
  it("keeps the given name for one table", () => {
    expect(portNamesOf(tables("orders"), "main")).toEqual(["main"]);
    expect(portNamesOf(tables("orders"), "")).toEqual(["main"]);
  });

  it("calls several like their tables, each name once", () => {
    expect(
      portNamesOf(tables("orders", "totals", "orders"), "main", ["totals"]),
    ).toEqual(["orders", "totals_2", "orders_2"]);
  });
});

describe("workflowChoices", () => {
  const workflow = (
    id: string,
    more: Partial<Pick<WorkflowDto, "builds" | "engineSourceId">> = {},
  ) =>
    ({
      id,
      outputs: [{ name: "orders" }],
      engineSourceId: null,
      builds: null,
      ...more,
    }) as WorkflowDto;
  const all = [
    workflow("taken", { builds: { id: "p-1", name: "Sales" } }),
    workflow("here"),
    workflow("spark", { engineSourceId: "s-1" }),
    { ...workflow("empty"), outputs: [] },
  ];
  const ids = (options: Parameters<typeof workflowChoices>[1]) =>
    workflowChoices(all, options).map(
      ({ workflow: { id }, taken }) => id + (taken ? "!" : ""),
    );

  it("puts those of another product last, and marks them", () => {
    expect(ids({ spark: null, productId: null })).toEqual([
      "here",
      "spark",
      "taken!",
    ]);
  });

  it("offers a product the workflow that builds it already", () => {
    expect(ids({ spark: false, productId: "p-1" })).toEqual(["taken", "here"]);
  });

  it("keeps to the asked kind, but never drops the given one", () => {
    expect(ids({ spark: true, productId: null })).toEqual(["spark"]);
    expect(ids({ spark: true, productId: null, keep: "here" })).toEqual([
      "here",
      "spark",
    ]);
  });
});

describe("sharePath", () => {
  it("starts a product of the right kind, or goes on with the one there is", () => {
    expect(sharePath({ workflowId: "w", spark: true })).toBe(
      "/data-products/new?kind=workflow_spark&workflow=w",
    );
    expect(sharePath({ workflowId: "w", output: "t", productId: "p" })).toBe(
      "/data-products/new?product=p&workflow=w&output=t",
    );
  });
});
