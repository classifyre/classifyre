import type { Namespace } from "@workspace/api-client";
import { filterWorkspaces } from "./workspace-search";

function ns(partial: Partial<Namespace> & { id: string; name: string }): Namespace {
  return {
    slug: partial.name.toLowerCase().replace(/\s+/g, "-"),
    schemaName: "s",
    description: null,
    thumbnail: null,
    paused: false,
    pausedAt: null,
    pausedReason: null,
    public: false,
    settings: {},
    externalLinks: [],
    categoryIds: [],
    createdAt: "",
    updatedAt: "",
    lastOpenedAt: null,
    ...partial,
  } as Namespace;
}

const all = [
  ns({ id: "1", name: "Acme Fraud", description: "Invoices and payments", categoryIds: ["c1"] }),
  ns({ id: "2", name: "Café Müller", categoryIds: ["c2"] }),
  ns({ id: "3", name: "Globex", slug: "globex-prod" }),
];
const categories = [
  { id: "c1", title: "Finance" },
  { id: "c2", title: "Retail" },
];

describe("filterWorkspaces", () => {
  it("returns everything for an empty or blank query", () => {
    expect(filterWorkspaces(all, "")).toEqual(all);
    expect(filterWorkspaces(all, "   ")).toEqual(all);
  });

  it("matches the name, case-insensitively", () => {
    expect(filterWorkspaces(all, "acme").map((n) => n.id)).toEqual(["1"]);
  });

  it("matches the slug and the description", () => {
    expect(filterWorkspaces(all, "prod").map((n) => n.id)).toEqual(["3"]);
    expect(filterWorkspaces(all, "invoices").map((n) => n.id)).toEqual(["1"]);
  });

  it("matches the title of a category the workspace is filed under", () => {
    expect(filterWorkspaces(all, "retail", categories).map((n) => n.id)).toEqual(["2"]);
    expect(filterWorkspaces(all, "retail")).toEqual([]);
  });

  it("ignores diacritics", () => {
    expect(filterWorkspaces(all, "cafe muller").map((n) => n.id)).toEqual(["2"]);
  });

  it("needs every word, in any order", () => {
    expect(filterWorkspaces(all, "fraud acme").map((n) => n.id)).toEqual(["1"]);
    expect(filterWorkspaces(all, "acme globex")).toEqual([]);
  });
});
