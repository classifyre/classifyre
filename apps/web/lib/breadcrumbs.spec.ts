import { crumbTrail, isIdSegment, isRecordSegment } from "./breadcrumbs";
import { sampleAddress, workspaceRoutes } from "./workspace-routes.test-util";

const segmentsOf = (address: string) => address.split("/").filter(Boolean);
const trail = (address: string) =>
  crumbTrail(segmentsOf(address)).map((crumb) => crumb.path);

describe("crumbTrail", () => {
  const routes = workspaceRoutes().filter((r) => r.route !== "/");
  const addresses = new Set(routes.map((r) => sampleAddress(r.route)));

  it.each(routes.map((r) => r.route))("%s links only to pages", (route) => {
    for (const path of trail(sampleAddress(route))) {
      expect(addresses).toContain(path.split("?")[0]);
    }
  });

  it("leads settings subpages back to their tab", () => {
    expect(trail("/settings/ai/providers/new")).toEqual([
      "/settings",
      "/settings?tab=ai",
      "/settings/ai/providers/new",
    ]);
    expect(trail("/settings/agents/new")).toEqual([
      "/settings",
      "/settings?tab=agents",
      "/settings/agents/new",
    ]);
  });

  it("goes from a term straight to the glossary", () => {
    expect(trail("/glossary/terms/customer-email")).toEqual([
      "/glossary",
      "/glossary/terms/customer-email",
    ]);
  });

  it("leads a metric back to its row in the product", () => {
    expect(trail("/data-products/p1234567/metrics/net_revenue/edit")).toEqual([
      "/data-products",
      "/data-products/p1234567",
      "/data-products/p1234567?tab=metrics",
      "/data-products/p1234567?tab=metrics&metric=net_revenue",
      "/data-products/p1234567/metrics/net_revenue/edit",
    ]);
    expect(trail("/data-products/p1234567/metrics/new")[2]).toBe(
      "/data-products/p1234567?tab=metrics",
    );
  });

  it("leads a scan back to the scans tab of the sources", () => {
    expect(trail("/scans/0b9c7a52-6f0e-4a41-9d5b-3c1f0a7e2d11")[0]).toBe("/sources?tab=scans");
  });

  it("leads a scan back to its source, and to the scans there", () => {
    const [source, scan] = [
      "0b9c7a52-6f0e-4a41-9d5b-3c1f0a7e2d11",
      "5d1c7a52-6f0e-4a41-9d5b-3c1f0a7e2d22",
    ];
    for (const list of ["sources", "workflows"])
      expect(trail(`/${list}/${source}/scans/${scan}`)).toEqual([
        `/${list}`,
        `/${list}/${source}`,
        `/${list}/${source}?tab=scans`,
        `/${list}/${source}/scans/${scan}`,
      ]);
  });

  it("names the new case page once", () => {
    expect(trail("/cases/new/investigation")).toEqual(["/cases", "/cases/new"]);
  });

  it("keeps a case's evidence and the inquiry list where they live", () => {
    expect(trail("/cases/inquiries/new")[1]).toBe("/cases?tab=inquiries");
    expect(trail("/cases/c1234567/evidence/add")[2]).toBe("/cases/c1234567");
  });
});

describe("records", () => {
  it("tells a record from a page", () => {
    expect(isIdSegment("investigations")).toBe(false);
    expect(isIdSegment("0b9c7a52-6f0e-4a41-9d5b-3c1f0a7e2d11")).toBe(true);
  });

  it("knows a term key as a record though it looks like no id", () => {
    expect(isRecordSegment(["glossary", "terms", "email"], 2)).toBe(true);
    expect(isRecordSegment(["glossary", "terms", "email"], 1)).toBe(false);
  });

  it("knows a metric by its name, and the page for a new one as a page", () => {
    const at = ["data-products", "p1234567", "metrics"];
    expect(isRecordSegment([...at, "net_revenue", "edit"], 3)).toBe(true);
    expect(isRecordSegment([...at, "new"], 3)).toBe(false);
  });
});
