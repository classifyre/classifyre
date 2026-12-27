import {
  metricPath,
  pathForPortAsset,
  portNamed,
  portPath,
  portsInOrder,
  productPath,
  readProductPage,
  versionPath,
  writeProductPage,
} from "./data-product-paths";

const product = { id: "dp-1" };
const main = { id: "p-1", portName: "main", isPublished: true };

describe("data product paths", () => {
  it("opens a draft in the builder and a live port on the product", () => {
    expect(productPath(product, { ...main, isPublished: false })).toBe(
      "/data-products/dp-1/edit?port=p-1",
    );
    expect(productPath(product, main)).toBe("/data-products/dp-1");
  });

  it("keeps the view of the asset page where the product has it", () => {
    expect(portPath(product, main)).toBe(
      "/data-products/dp-1?tab=ports&port=main",
    );
    expect(pathForPortAsset(product, main, "governance")).toBe(
      "/data-products/dp-1?tab=ports&port=main&view=governance",
    );
    expect(pathForPortAsset(product, main, "findings")).toBe(
      "/data-products/dp-1?tab=ports&port=main",
    );
    expect(pathForPortAsset(product, main, null)).toBe(
      "/data-products/dp-1?tab=ports&port=main",
    );
    expect(pathForPortAsset(product, main, "activity")).toBe(
      "/data-products/dp-1?tab=ports&port=main&view=activity",
    );
  });

  it("reads and writes the page, and ignores what it does not know", () => {
    expect(readProductPage("tab=inputs&view=nope")).toEqual({
      tab: "overview",
      port: null,
      view: "overview",
      version: null,
      metric: null,
      metricsView: "list",
      ask: null,
    });
    const state = {
      tab: "ports",
      port: "main",
      view: "definition",
      version: null,
      metric: null,
      metricsView: "list",
      ask: null,
    } as const;
    const query = writeProductPage("keep=1", state);
    expect(query).toBe("keep=1&tab=ports&port=main&view=definition");
    expect(readProductPage(query)).toEqual(state);
    // Also what opens by itself is named, and the rest goes.
    expect(writeProductPage(query, { ...state, tab: "overview" })).toBe(
      "keep=1&tab=overview",
    );
    expect(
      writeProductPage(query, { ...state, tab: "versions", version: "1.0.0" }),
    ).toBe("keep=1&tab=versions&version=1.0.0");
    expect(versionPath(product, "1.0.0")).toBe(
      "/data-products/dp-1?tab=versions&version=1.0.0",
    );
  });

  it("links to the metrics, one of them, and their tables", () => {
    expect(metricPath(product)).toBe("/data-products/dp-1?tab=metrics");
    const query = metricPath(product, "net_revenue").split("?")[1]!;
    const state = readProductPage(query);
    expect(state).toMatchObject({ tab: "metrics", metric: "net_revenue" });
    expect(writeProductPage(query, state)).toBe(query);
    const tables = { ...state, metric: null, metricsView: "tables" as const };
    expect(writeProductPage(query, tables)).toBe("tab=metrics&view=tables");
    expect(readProductPage("tab=metrics&view=tables").metricsView).toBe(
      "tables",
    );
    // A port's view is not the metrics' view.
    expect(readProductPage("tab=ports&view=tables").metricsView).toBe("list");
    expect(writeProductPage(query, { ...tables, tab: "overview" })).toBe(
      "tab=overview",
    );
  });

  it("puts live ports before drafts, in their own order", () => {
    const draft = { portName: "a", isPublished: false };
    const last = { portName: "z", isPublished: true };
    expect(portsInOrder([draft, main, last])).toEqual([main, last, draft]);
  });

  it("falls back to the first port when the named one is gone", () => {
    const other = { portName: "other" };
    expect(portNamed([main, other], "other")).toBe(other);
    expect(portNamed([main, other], "renamed")).toBe(main);
    expect(portNamed([], "main")).toBeNull();
  });
});
