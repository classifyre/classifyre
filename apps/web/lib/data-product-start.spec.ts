import { dataProductStartPath, readDataProductStart } from "./data-product-start";

describe("what a Data Product starts from", () => {
  it("hands SQL over by name, never in the path", () => {
    const { path, query } = dataProductStartPath({
      sql: "SELECT * FROM people WHERE email = 'a@example.com'",
    });
    expect(path).toBe(`/data-products/new?${query}`);
    expect(path).not.toContain("SELECT");
    expect(readDataProductStart(new URLSearchParams(query).get("from"))).toEqual(
      { sql: "SELECT * FROM people WHERE email = 'a@example.com'" },
    );
  });

  it("starts empty for a missing or unknown name", () => {
    expect(readDataProductStart(null)).toBeNull();
    expect(readDataProductStart("gone")).toBeNull();
  });
});
