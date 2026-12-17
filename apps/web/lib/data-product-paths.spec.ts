import {
  pathForPortAsset,
  portNamed,
  portPath,
  productPath,
  readProductPage,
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
    expect(portPath(product, main)).toBe("/data-products/dp-1?tab=ports&port=main");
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
      "/data-products/dp-1?tab=activity",
    );
  });

  it("reads and writes the page, and ignores what it does not know", () => {
    expect(readProductPage("tab=inputs&view=nope")).toEqual({
      tab: "overview",
      port: null,
      view: "data",
    });
    const state = { tab: "ports", port: "main", view: "definition" } as const;
    const query = writeProductPage("keep=1", state);
    expect(query).toBe("keep=1&tab=ports&port=main&view=definition");
    expect(readProductPage(query)).toEqual(state);
    expect(writeProductPage(query, { ...state, tab: "overview" })).toBe("keep=1");
  });

  it("falls back to the first port when the named one is gone", () => {
    const other = { portName: "other" };
    expect(portNamed([main, other], "other")).toBe(other);
    expect(portNamed([main, other], "renamed")).toBe(main);
    expect(portNamed([], "main")).toBeNull();
  });
});
