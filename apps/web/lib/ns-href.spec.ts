import { withLocaleAndSlug } from "./ns-href";

describe("withLocaleAndSlug", () => {
  it("puts the workspace, and any non-default locale, in front of the path", () => {
    expect(withLocaleAndSlug("/assets", "acme", "en")).toBe("/acme/assets");
    expect(withLocaleAndSlug("/assets", "acme", "de")).toBe("/de/acme/assets");
    expect(withLocaleAndSlug("/", "acme", "en")).toBe("/acme");
  });

  it("keeps a workspace reachable whose name has become a language", () => {
    expect(withLocaleAndSlug("/assets", "it", "en")).toBe("/en/it/assets");
    expect(withLocaleAndSlug("/", "it", "en")).toBe("/en/it");
    expect(withLocaleAndSlug("/assets", "it", "de")).toBe("/de/it/assets");
  });

  it("leaves a path alone outside a workspace, and one that is not absolute", () => {
    expect(withLocaleAndSlug("/assets", undefined, "en")).toBe("/assets");
    expect(withLocaleAndSlug("https://example.com", "acme", "en")).toBe(
      "https://example.com",
    );
  });

  // A workspace may be called "Data Products": its page of that name is not
  // the workspace root, which would redirect to the dashboard.
  it.each([
    ["/data-products", "/data-products/data-products"],
    ["/data-products/dp-1", "/data-products/data-products/dp-1"],
    ["/data-products?mine=true", "/data-products/data-products?mine=true"],
    ["/dashboard", "/data-products/dashboard"],
  ])("prefixes %s in a workspace named like a page", (path, expected) => {
    expect(withLocaleAndSlug(path, "data-products", "en")).toBe(expected);
  });
});
