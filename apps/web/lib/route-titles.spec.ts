import en from "../i18n/en.json";
import { routeTitleKey } from "./route-titles";
import { sampleAddress, workspaceRoutes } from "./workspace-routes.test-util";

describe("routeTitleKey", () => {
  it.each(
    workspaceRoutes()
      .filter((r) => !r.redirects)
      .map((r) => r.route),
  )("%s has a title", (route) => {
    const key = routeTitleKey(sampleAddress(route));
    const text = key
      ?.split(".")
      .reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], en);
    expect(typeof text).toBe("string");
  });

  it("tells new, edit and detail pages apart", () => {
    expect(routeTitleKey("/sources")).toBe("sources.title");
    expect(routeTitleKey("/sources/new")).toBe("sources.new.title");
    expect(routeTitleKey("/sources/abc/edit")).toBe("sources.editSource");
    expect(routeTitleKey("/sources/abc")).toBe("sources.detail.title");
  });

  it("has nothing to say about an address it does not know", () => {
    expect(routeTitleKey("/nowhere")).toBeNull();
  });
});
