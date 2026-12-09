import { safeReturnPath, withReturnPath, workspaceSlugOf } from "./return-path";

describe("return path", () => {
  it("keeps same-site paths with their query", () => {
    expect(safeReturnPath("/acme/settings/?tab=mcp")).toBe("/acme/settings/?tab=mcp");
    expect(withReturnPath("/account/mcp/", "/acme/settings/?tab=mcp")).toBe(
      "/account/mcp/?from=%2Facme%2Fsettings%2F%3Ftab%3Dmcp",
    );
  });

  it("refuses anything that could leave the site, and the page itself", () => {
    for (const value of [
      null,
      "",
      "acme/settings",
      "//evil.example/x",
      "https://evil.example/",
      "/\\evil.example",
      "/account/mcp/",
      "/de/account/mcp/",
    ]) {
      expect(safeReturnPath(value)).toBeNull();
    }
    expect(withReturnPath("/account/mcp/", "//evil.example")).toBe("/account/mcp/");
  });

  it("names the workspace a path points into", () => {
    expect(workspaceSlugOf("/acme/settings/?tab=mcp")).toBe("acme");
    expect(workspaceSlugOf("/de/acme/findings/")).toBe("acme");
    expect(workspaceSlugOf("/")).toBeNull();
    expect(workspaceSlugOf("/tenant/")).toBeNull();
    expect(workspaceSlugOf("/account/mcp/")).toBeNull();
    expect(workspaceSlugOf("/favicon.ico")).toBeNull();
    expect(workspaceSlugOf("/%E0%A4%A/")).toBeNull();
  });
});
