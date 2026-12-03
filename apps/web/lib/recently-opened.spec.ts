/**
 * The recently opened list belongs to the person: signing out (the page is
 * then a visitor's, and prunes what the public directory does not show) must
 * leave a signed-in person's list as it was.
 */
class MemoryStorage {
  private data = new Map<string, string>();
  get length() {
    return this.data.size;
  }
  key(index: number) {
    return [...this.data.keys()][index] ?? null;
  }
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.data.set(key, value);
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
}

type RecentModule = typeof import("./recently-opened");
type ScopeModule = typeof import("./user-scope");

let storage: MemoryStorage;
let recent: RecentModule;
let scope: ScopeModule;

function list(): string[] {
  const raw = storage.getItem(`classifyre:u:${scope.getUserScope()}:recent:workspaces`);
  return raw ? (JSON.parse(raw) as Array<{ id: string }>).map((r) => r.id) : [];
}

beforeEach(() => {
  storage = new MemoryStorage();
  (globalThis as unknown as { window: unknown }).window = {
    localStorage: storage,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  };
  jest.resetModules();
  scope = require("./user-scope") as ScopeModule;
  recent = require("./recently-opened") as RecentModule;
});

afterEach(() => {
  delete (globalThis as unknown as { window?: unknown }).window;
});

describe("recently opened workspaces, per person", () => {
  it("survives signing out and back in", () => {
    scope.setUserScope("user-1");
    recent.recordOpened(recent.RECENT_WORKSPACES, "ws-1");
    recent.recordOpened(recent.RECENT_WORKSPACES, "ws-2");

    // Signed out: the directory is the public one and prunes against it.
    scope.setUserScope(scope.VISITOR_SCOPE);
    recent.forgetUnavailableWorkspaces([{ id: "public-1", slug: "public-1" }]);
    expect(list()).toEqual([]);

    // Signed in again: the person's own list is untouched.
    scope.setUserScope("user-1");
    expect(list()).toEqual(["ws-2", "ws-1"]);
  });

  it("drops a workspace the person can no longer reach", () => {
    scope.setUserScope("user-1");
    recent.recordOpened(recent.RECENT_WORKSPACES, "ws-1");
    recent.recordOpened(recent.RECENT_WORKSPACES, "ws-2");
    recent.forgetUnavailableWorkspaces([{ id: "ws-1", slug: "one" }]);
    expect(list()).toEqual(["ws-1"]);
  });

  it("keeps two people on one browser apart", () => {
    scope.setUserScope("user-1");
    recent.recordOpened(recent.RECENT_WORKSPACES, "ws-1");
    scope.setUserScope("user-2");
    expect(list()).toEqual([]);
    recent.recordOpened(recent.RECENT_WORKSPACES, "ws-2");
    scope.setUserScope("user-1");
    expect(list()).toEqual(["ws-1"]);
  });

  it("records what was opened before the person was known", () => {
    recent.recordOpened(recent.RECENT_WORKSPACES, "ws-early");
    scope.setUserScope("user-1");
    expect(list()).toEqual(["ws-early"]);
  });

  it("hands lists from before they were per person to the first person in", () => {
    storage.setItem(
      "classifyre:recent:workspaces",
      JSON.stringify([{ id: "ws-old", at: 1 }]),
    );
    scope.setUserScope(scope.VISITOR_SCOPE);
    expect(storage.getItem("classifyre:recent:workspaces")).not.toBeNull();
    scope.setUserScope("user-1");
    expect(list()).toEqual(["ws-old"]);
    expect(storage.getItem("classifyre:recent:workspaces")).toBeNull();
  });
});
