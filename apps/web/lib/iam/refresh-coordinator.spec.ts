import {
  createRefreshCoordinator,
  isDirectoryPath,
  resolveUnauthorizedAction,
  type RefreshCoordinatorDeps,
} from "./refresh-coordinator";

function createSharedLock() {
  let tail: Promise<unknown> = Promise.resolve();
  return <T,>(_name: string, fn: () => Promise<T>): Promise<T> => {
    const run = tail.then(fn, fn);
    tail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };
}

function makeDeps(overrides: Partial<RefreshCoordinatorDeps> = {}) {
  let hidden = false;
  let nowValue = 10_000;
  let refreshedAt: number | null = null;
  const postRefresh = jest
    .fn<Promise<{ status: number; clearedSession: boolean }>, []>()
    .mockResolvedValue({ status: 204, clearedSession: false });
  const requestLock = createSharedLock();

  const deps: RefreshCoordinatorDeps = {
    isHidden: () => hidden,
    now: () => nowValue,
    requestLock,
    readRefreshedAt: () => refreshedAt,
    writeRefreshedAt: (ts) => {
      refreshedAt = ts;
    },
    postRefresh,
    ...overrides,
  };

  return {
    deps,
    postRefresh,
    setHidden: (value: boolean) => {
      hidden = value;
    },
    setNow: (value: number) => {
      nowValue = value;
    },
    getRefreshedAt: () => refreshedAt,
  };
}

describe("refresh coordinator", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("pauses refresh while hidden (zero network calls) and completes once the tab becomes visible", async () => {
    const harness = makeDeps();
    harness.setHidden(true);
    const coordinator = createRefreshCoordinator(harness.deps);

    const pending = coordinator.refreshOnUnauthorized();
    await Promise.resolve();
    expect(harness.postRefresh).not.toHaveBeenCalled();

    harness.setHidden(false);
    coordinator.onVisibilityChange();

    await expect(pending).resolves.toBe("refreshed");
    expect(harness.postRefresh).toHaveBeenCalledTimes(1);
  });

  it("resolves pending hidden refresh as deferred when disposed before becoming visible", async () => {
    const harness = makeDeps();
    harness.setHidden(true);
    const coordinator = createRefreshCoordinator(harness.deps);

    const pending = coordinator.refreshOnUnauthorized();
    coordinator.dispose();

    await expect(pending).resolves.toBe("deferred");
    expect(harness.postRefresh).not.toHaveBeenCalled();
  });

  it("is a no-op on visibilitychange when no 401 happened while hidden", async () => {
    const harness = makeDeps();
    const coordinator = createRefreshCoordinator(harness.deps);

    expect(await coordinator.onVisibilityChange()).toBeNull();
    expect(harness.postRefresh).not.toHaveBeenCalled();
  });

  it("coalesces concurrent 401 refreshes across two tabs into a single POST /auth/refresh/", async () => {
    let nowValue = 10_000;
    let refreshedAt: number | null = null;
    const sharedLock = createSharedLock();
    let resolvePost!: (res: { status: number; clearedSession: boolean }) => void;
    const postRefresh = jest
      .fn<Promise<{ status: number; clearedSession: boolean }>, []>()
      .mockImplementation(
        () =>
          new Promise((resolve) => {
            resolvePost = resolve;
          }),
      );

    const shared: RefreshCoordinatorDeps = {
      isHidden: () => false,
      now: () => nowValue,
      requestLock: sharedLock,
      readRefreshedAt: () => refreshedAt,
      writeRefreshedAt: (ts) => {
        refreshedAt = ts;
      },
      postRefresh,
    };

    const tabA = createRefreshCoordinator(shared);
    const tabB = createRefreshCoordinator(shared);

    const pA = tabA.refreshOnUnauthorized();
    nowValue = 10_010;
    const pB = tabB.refreshOnUnauthorized();

    // Let Tab A acquire the shared lock and enter postRefresh().
    await Promise.resolve();
    await Promise.resolve();

    nowValue = 10_080;
    resolvePost({ status: 204, clearedSession: false });

    await expect(Promise.all([pA, pB])).resolves.toEqual([
      "refreshed",
      "refreshed",
    ]);
    expect(postRefresh).toHaveBeenCalledTimes(1);
  });

  it("skips redundant refresh for a slow in-flight 401 arriving within 3s of another tab refreshing", async () => {
    const harness = makeDeps();
    harness.setNow(1_000);
    const tabA = createRefreshCoordinator(harness.deps);
    const tabB = createRefreshCoordinator(harness.deps);

    expect(await tabA.refreshOnUnauthorized()).toBe("refreshed");
    expect(harness.postRefresh).toHaveBeenCalledTimes(1);

    harness.setNow(2_500);
    expect(await tabB.refreshOnUnauthorized()).toBe("refreshed");
    expect(harness.postRefresh).toHaveBeenCalledTimes(1);

    harness.setNow(5_000);
    expect(await tabB.refreshOnUnauthorized()).toBe("refreshed");
    expect(harness.postRefresh).toHaveBeenCalledTimes(2);
  });

  it("distinguishes cleared stale session (expired) from anonymous visitor (unauthenticated) on 401", async () => {
    const harness = makeDeps();
    harness.postRefresh
      .mockResolvedValueOnce({ status: 503, clearedSession: false })
      .mockResolvedValueOnce({ status: 401, clearedSession: true })
      .mockResolvedValueOnce({ status: 401, clearedSession: false });
    const coordinator = createRefreshCoordinator(harness.deps);

    expect(await coordinator.refreshOnUnauthorized()).toBe("unavailable");
    expect(harness.getRefreshedAt()).toBeNull();

    expect(await coordinator.refreshOnUnauthorized()).toBe("expired");
    expect(harness.getRefreshedAt()).toBeNull();

    expect(await coordinator.refreshOnUnauthorized()).toBe("unauthenticated");
    expect(harness.getRefreshedAt()).toBeNull();
  });

  it("degrades safely when localStorage throws SecurityError and navigator.locks is unavailable", async () => {
    const fetchMock = jest
      .spyOn(global, "fetch")
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const originalWindow = (globalThis as { window?: unknown }).window;
    const originalDocument = (globalThis as { document?: unknown }).document;
    const originalNavigator = Object.getOwnPropertyDescriptor(
      globalThis,
      "navigator",
    );

    Object.defineProperty(globalThis, "document", {
      value: { visibilityState: "visible" },
      configurable: true,
    });
    Object.defineProperty(globalThis, "window", {
      value: {
        localStorage: {
          getItem: () => {
            throw new Error("SecurityError");
          },
          setItem: () => {
            throw new Error("SecurityError");
          },
        },
      },
      configurable: true,
    });
    Object.defineProperty(globalThis, "navigator", {
      value: {},
      configurable: true,
    });

    try {
      const coordinator = createRefreshCoordinator();
      await expect(coordinator.refreshOnUnauthorized()).resolves.toBe(
        "refreshed",
      );
      expect(fetchMock).toHaveBeenCalledWith(
        "/auth/refresh/",
        expect.objectContaining({
          method: "POST",
          credentials: "same-origin",
        }),
      );
    } finally {
      if (originalWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        Object.defineProperty(globalThis, "window", {
          value: originalWindow,
          configurable: true,
        });
      }
      if (originalDocument === undefined) {
        delete (globalThis as { document?: unknown }).document;
      } else {
        Object.defineProperty(globalThis, "document", {
          value: originalDocument,
          configurable: true,
        });
      }
      if (originalNavigator) {
        Object.defineProperty(globalThis, "navigator", originalNavigator);
      }
    }
  });

  describe("isDirectoryPath", () => {
    it("matches only the root or locale directory, never authenticated routes like /tenant or /platform", () => {
      expect(isDirectoryPath("/")).toBe(true);
      expect(isDirectoryPath("/en")).toBe(true);
      expect(isDirectoryPath("/en/")).toBe(true);
      expect(isDirectoryPath("/de/")).toBe(true);
      expect(isDirectoryPath("/tenant/")).toBe(false);
      expect(isDirectoryPath("/en/tenant/")).toBe(false);
      expect(isDirectoryPath("/platform/")).toBe(false);
      expect(isDirectoryPath("/namespaces/categories")).toBe(false);
    });
  });

  describe("resolveUnauthorizedAction (public workspace vs expired session)", () => {
    it("retries when SIGN_IN_REQUIRED on a public workspace or directory refreshes successfully", async () => {
      const harness = makeDeps();
      const coordinator = createRefreshCoordinator(harness.deps);
      const isPublic = jest.fn().mockResolvedValue(true);

      const action = await resolveUnauthorizedAction({
        code: "SIGN_IN_REQUIRED",
        coordinator,
        isPublicWorkspace: isPublic,
      });

      expect(action).toBe("retry");
      expect(harness.postRefresh).toHaveBeenCalledTimes(1);
      expect(isPublic).not.toHaveBeenCalled();
    });

    it("retries once as visitor when a stale session is cleared on a public workspace or directory", async () => {
      const harness = makeDeps();
      harness.postRefresh.mockResolvedValueOnce({ status: 401, clearedSession: true });
      const coordinator = createRefreshCoordinator(harness.deps);

      const action = await resolveUnauthorizedAction({
        code: "SIGN_IN_REQUIRED",
        coordinator,
        isPublicWorkspace: async () => true,
      });

      expect(action).toBe("retry");
    });

    it("ignores without redirecting when an anonymous visitor hits SIGN_IN_REQUIRED on a public workspace", async () => {
      const harness = makeDeps();
      harness.postRefresh.mockResolvedValueOnce({ status: 401, clearedSession: false });
      const coordinator = createRefreshCoordinator(harness.deps);

      const action = await resolveUnauthorizedAction({
        code: "SIGN_IN_REQUIRED",
        coordinator,
        isPublicWorkspace: async () => true,
      });

      expect(action).toBe("ignore");
    });

    it("redirects to login when refresh fails on a private workspace or authenticated route", async () => {
      const harness = makeDeps();
      harness.postRefresh.mockResolvedValueOnce({ status: 401, clearedSession: true });
      const coordinator = createRefreshCoordinator(harness.deps);

      const action = await resolveUnauthorizedAction({
        code: "SIGN_IN_REQUIRED",
        coordinator,
        isPublicWorkspace: async () => false,
      });

      expect(action).toBe("login");
    });
  });
});
