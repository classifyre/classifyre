import {
  filterAvailableWorkspaces,
  isWorkspaceAvailable,
} from "./available-workspaces";

const available = [
  { id: "id-a", slug: "alpha" },
  { id: "id-b", slug: "beta" },
];

describe("available workspaces", () => {
  it("matches a record by id", () => {
    expect(isWorkspaceAvailable({ id: "id-a" }, available)).toBe(true);
    expect(isWorkspaceAvailable({ id: "id-gone" }, available)).toBe(false);
  });

  it("matches a record by slug when it has one (a rename changed the id's slug)", () => {
    expect(isWorkspaceAvailable({ id: "old-id", slug: "beta" }, available)).toBe(true);
    expect(isWorkspaceAvailable({ id: "old-id", slug: "gamma" }, available)).toBe(false);
  });

  it("an id-only record is never matched by slug", () => {
    expect(isWorkspaceAvailable({ id: "alpha" }, available)).toBe(false);
  });

  it("keeps what is available, in order, and drops the rest", () => {
    const items = [
      { id: "id-b" },
      { id: "id-gone" },
      { id: "id-a" },
    ];
    expect(filterAvailableWorkspaces(items, available)).toEqual([
      { id: "id-b" },
      { id: "id-a" },
    ]);
  });

  it("drops everything when nothing is available", () => {
    expect(filterAvailableWorkspaces([{ id: "id-a" }], [])).toEqual([]);
  });
});
