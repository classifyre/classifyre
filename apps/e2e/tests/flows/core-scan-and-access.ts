import { expect, request as playwrightRequest, test } from "@playwright/test";
import {
  AFTER_RESTART,
  BASE_URL,
  BEFORE_UPGRADE,
  EXPECT_PGVECTOR,
  FOLDER,
  SLUG,
  SOURCE_NAME,
  VIEWER,
  VIEWERS_GROUP,
  WORKSPACE_NAME,
} from "../../helpers/env";
import {
  Api,
  assertSemanticSearchFindsDeployNotes,
  createWorkspace,
  runButton,
  signedIn,
  waitForScan,
  type P0State,
} from "../../helpers/api";

/**
 * Upgrade and restart durability probes.
 *
 * Used by:
 * - `docker/scripts/smoke.sh` (`@after-restart`)
 * - `docker/scripts/upgrade-smoke.sh` (`@before-upgrade`, `@after-restart`)
 * - `scripts/chart-upgrade-smoke.sh` (`@before-upgrade`, `@after-restart`)
 * - `.github/workflows/preview.yml` (`@after-restart`)
 */
export function registerUpgradeAndRestartFlows(state: P0State): void {
  test("prepare a workspace with scan findings and embeddings @before-upgrade", async () => {
    test.skip(
      !BEFORE_UPGRADE,
      "runs before an upgrade test (SMOKE_BEFORE_UPGRADE=1)",
    );
    const { api } = state.admin;
    const groups = await api.ok<Array<{ id: string; path: string }>>(
      "GET",
      "/namespaces/owning-groups",
    );
    const admins = groups.find((g) => g.path === "/admins") ?? groups[0];
    expect(admins, "at least one owning group for smoke admin").toBeTruthy();
    const created = await api.ok<{ id: string }>("POST", "/namespaces", {
      name: WORKSPACE_NAME,
      slug: SLUG,
      ownerGroupId: admins!.id,
    });
    state.workspaceId = created.id;

    const source = await api.ok<{ id: string }>("POST", `/${SLUG}/sources`, {
      type: "LOCAL_FOLDER",
      name: SOURCE_NAME,
      config: {
        type: "LOCAL_FOLDER",
        required: { path: FOLDER },
        optional: { traversal: { follow_symlinks: true } },
        sampling: { strategy: "ALL" },
        detectors: [{ type: "SECRETS", enabled: true }],
      },
    });
    state.sourceId = source.id;
    await api.ok("POST", `/${SLUG}/sources/${state.sourceId}/runs`);
    await waitForScan(api, state.sourceId);

    await expect
      .poll(
        async () =>
          (
            await api.ok<{ total: number }>(
              "GET",
              `/${SLUG}/findings/stats?sourceId=${state.sourceId}`,
            )
          ).total,
        { timeout: 2 * 60_000, intervals: [5_000] },
      )
      .toBeGreaterThanOrEqual(1);

    await assertSemanticSearchFindsDeployNotes(api);
  });

  test("after a restart the workspace and its findings are still there @after-restart", async () => {
    test.skip(
      !AFTER_RESTART,
      "runs once the deployment restarted (SMOKE_AFTER_RESTART=1)",
    );
    const { api, page } = state.admin;
    const workspaces = await api.ok<Array<{ id: string; slug: string }>>(
      "GET",
      "/namespaces",
    );
    const kept = workspaces.find((ws) => ws.slug === SLUG);
    expect(kept, `workspace ${SLUG} after the restart`).toBeTruthy();
    state.workspaceId = kept!.id;

    await expect
      .poll(
        async () =>
          (await api.ok<{ total: number }>("GET", `/${SLUG}/findings/stats`))
            .total,
        { timeout: 2 * 60_000, intervals: [5_000] },
      )
      .toBeGreaterThanOrEqual(1);

    await assertSemanticSearchFindsDeployNotes(api);

    if (EXPECT_PGVECTOR) {
      const embStatus = await api.ok<{
        pgvector?: boolean;
        pgvectorVersion?: string | null;
      }>("GET", `/${SLUG}/embeddings/status`);
      expect(embStatus.pgvector).toBe(true);
      expect(embStatus.pgvectorVersion).toBe(EXPECT_PGVECTOR);
    }

    const sources = await api.ok<{
      items?: Array<{ id: string; name: string }>;
    }>("GET", `/${SLUG}/sources`);
    const list = Array.isArray(sources) ? sources : (sources.items ?? []);
    const keptSource = list.find((s) => s.name === SOURCE_NAME);
    expect(keptSource, `source ${SOURCE_NAME} after restart`).toBeTruthy();

    await page.goto(`/${SLUG}/sources`);
    await expect(page.getByTestId(`source-row-${keptSource!.id}`)).toBeVisible({
      timeout: 60_000,
    });
  });
}

/**
 * Core P0: authentication wall, workspace creation, local folder scan
 * (secrets + vector embeddings + source notification), and group RBAC.
 */
export function registerCoreScanAndAccessFlows(state: P0State): void {
  test("without signing in: only public workspaces, nothing to change", async () => {
    const anonymous = await playwrightRequest.newContext();
    try {
      const listed = await anonymous.get(`${BASE_URL}/api/namespaces`);
      expect(listed.status()).toBe(200);
      expect(Array.isArray(await listed.json())).toBe(true);
      const tenant = await anonymous.get(`${BASE_URL}/api/tenant/grants`);
      expect(tenant.status()).toBe(401);
    } finally {
      await anonymous.dispose();
    }
  });

  test("the admin creates a workspace", async () => {
    state.workspaceId = await createWorkspace(
      state.admin,
      WORKSPACE_NAME,
      SLUG,
    );
  });

  test("a local folder scan finds the files, secret finding, and semantic embedding", async () => {
    const { page, api } = state.admin;
    const source = await api.ok<{ id: string }>("POST", `/${SLUG}/sources`, {
      type: "LOCAL_FOLDER",
      name: SOURCE_NAME,
      config: {
        type: "LOCAL_FOLDER",
        required: { path: FOLDER },
        // A ConfigMap mount is symlinks into its `..data` folder.
        optional: { traversal: { follow_symlinks: true } },
        sampling: { strategy: "ALL" },
        detectors: [{ type: "SECRETS", enabled: true }],
      },
    });
    state.sourceId = source.id;
    await api.ok("POST", `/${SLUG}/sources/${state.sourceId}/runs`);
    await waitForScan(api, state.sourceId);

    const assets = await api.ok<{ total: number }>(
      "GET",
      `/${SLUG}/sources/${state.sourceId}/assets`,
    );
    expect(assets.total).toBeGreaterThanOrEqual(3);

    await expect
      .poll(
        async () =>
          (
            await api.ok<{ total: number }>(
              "GET",
              `/${SLUG}/findings/stats?sourceId=${state.sourceId}`,
            )
          ).total,
        { timeout: 2 * 60_000, intervals: [5_000] },
      )
      .toBeGreaterThanOrEqual(1);

    await page.goto(`/${SLUG}/sources`);
    await expect(
      page.getByTestId(`source-row-${state.sourceId}`),
    ).toBeVisible();

    await assertSemanticSearchFindsDeployNotes(api);

    // "First scan complete" notification reaches whoever started it.
    await expect
      .poll(
        async () =>
          (
            await api.ok<{
              notifications: Array<{ type: string; sourceId?: string | null }>;
            }>("GET", `/${SLUG}/notifications`)
          ).notifications.some(
            (n) => n.type === "SOURCE" && n.sourceId === state.sourceId,
          ),
        { timeout: 60_000, intervals: [5_000] },
      )
      .toBe(true);
  });

  test("a viewer sees the workspace only once given access, and only reads", async ({
    browser,
  }) => {
    const viewer = await signedIn(browser, VIEWER);
    state.viewer = viewer;

    const before = await viewer.api.ok<Array<{ slug: string }>>(
      "GET",
      "/namespaces",
    );
    expect(before.map((ws) => ws.slug)).not.toContain(SLUG);
    expect((await viewer.api.call("GET", `/${SLUG}/sources`)).status).toBe(404);

    const groups = await state.admin.api.ok<
      Array<{ id: string; path: string }>
    >("GET", `/${SLUG}/access/groups`);
    const group = groups.find((g) => g.path === VIEWERS_GROUP);
    expect(
      group,
      `group ${VIEWERS_GROUP} in ${JSON.stringify(groups.map((g) => g.path))}`,
    ).toBeTruthy();

    await state.admin.api.ok("POST", `/${SLUG}/access/grants`, {
      subjectType: "group",
      subjectId: group!.id,
      roleKey: "viewer",
    });

    await expect
      .poll(
        async () =>
          (
            await viewer.api.ok<Array<{ slug: string }>>("GET", "/namespaces")
          ).map((ws) => ws.slug),
        { timeout: 90_000, intervals: [5_000] },
      )
      .toContain(SLUG);

    await viewer.page.goto("/");
    await expect(
      viewer.page.getByTestId(`workspace-card-${SLUG}`),
    ).toBeVisible();
    expect(
      (await viewer.api.call("GET", `/${SLUG}/sources/${state.sourceId}`))
        .status,
    ).toBe(200);

    const write = await viewer.api.call("POST", `/${SLUG}/sources`, {
      type: "LOCAL_FOLDER",
      name: "Not allowed",
      config: { type: "LOCAL_FOLDER", required: { path: FOLDER } },
    });
    expect(write.status).toBe(403);
  });
}

/**
 * Core P0: public workspace read-only isolation and closing back to private.
 * Placed last in the serial suite so visitor checks run cleanly at the end.
 */
export function registerPublicWorkspaceFlow(state: P0State): void {
  test("a public workspace is read-only for visitors, and closes again when made private", async ({
    browser,
  }) => {
    const visitorContext = await browser.newContext();
    const visitor = new Api(visitorContext.request);
    try {
      expect(
        (await visitor.call("GET", `/${SLUG}/sources`)).status,
        "private: sign in",
      ).toBe(401);

      const { page } = state.admin;
      await page.goto(`/${SLUG}/settings/?tab=access`);
      await page.getByTestId("public-workspace-switch").click();
      await page.getByTestId("public-workspace-confirm").click();
      await expect(page.getByTestId("public-workspace-switch")).toHaveAttribute(
        "data-state",
        "checked",
      );

      const visitorPage = await visitorContext.newPage();
      await visitorPage.goto("/");
      await expect(visitorPage.getByTestId("sign-in")).toBeVisible();
      await expect(
        visitorPage.getByTestId(`workspace-card-${SLUG}`),
      ).toBeVisible();

      const listed = (
        await visitor.ok<Array<{ slug: string }>>("GET", "/namespaces")
      ).map((ws) => ws.slug);
      expect(listed).toContain(SLUG);
      expect((await visitor.call("GET", `/${SLUG}/sources`)).status).toBe(200);
      expect(
        (await visitor.call("GET", `/${SLUG}/findings/stats`)).status,
      ).toBe(200);

      // Read-only: writes, access, notifications, activity, settings, SQL refused.
      expect(
        (
          await visitor.call("POST", `/${SLUG}/sources`, {
            type: "LOCAL_FOLDER",
            name: "Not allowed",
            config: { type: "LOCAL_FOLDER", required: { path: FOLDER } },
          })
        ).status,
      ).toBe(401);
      expect((await visitor.call("GET", `/${SLUG}/access/grants`)).status).toBe(
        401,
      );
      expect((await visitor.call("GET", `/${SLUG}/notifications`)).status).toBe(
        401,
      );
      expect((await visitor.call("GET", `/${SLUG}/audit-events`)).status).toBe(
        401,
      );
      expect(
        (await visitor.call("GET", `/${SLUG}/instance-settings`)).status,
      ).toBe(401);
      expect(
        (await visitor.call("GET", `/${SLUG}/instance-settings/display`))
          .status,
      ).toBe(200);
      expect(
        (await visitor.call("GET", `/${SLUG}/data-query/catalog`)).status,
      ).toBe(401);

      const read = await visitor.ok<{ config: Record<string, unknown> }>(
        "GET",
        `/${SLUG}/sources/${state.sourceId}`,
      );
      expect(read.config).toEqual({ type: "LOCAL_FOLDER" });

      // Public workspace never redirects a visitor to sign-in on dashboard.
      await visitorPage.goto(`/${SLUG}/dashboard/`);
      await expect(visitorPage.getByTestId("sign-in")).toBeVisible({
        timeout: 60_000,
      });
      await visitorPage.waitForTimeout(3_000);
      expect(new URL(visitorPage.url()).pathname).toContain(
        `/${SLUG}/dashboard`,
      );

      // SQL shows teaser and disables Run.
      await visitorPage.goto(`/${SLUG}/query/`);
      await expect(visitorPage.getByTestId("query-teaser")).toBeVisible({
        timeout: 60_000,
      });
      await expect(runButton(visitorPage)).toBeDisabled();
      await expect(
        visitorPage.getByTestId("query-teaser-sign-in"),
      ).toBeVisible();
      await visitorPage.goto(`/${SLUG}/settings/`);
      await expect(visitorPage.getByTestId("settings-no-access")).toBeVisible();

      expect(
        (
          await visitor.call("POST", `/${SLUG}/saved-queries`, {
            name: "Shared pool",
            sql: "SELECT 1",
          })
        ).status,
      ).toBe(401);

      // Close workspace back to private.
      await state.admin.api.ok("PATCH", `/namespaces/${state.workspaceId}`, {
        public: false,
      });
      expect((await visitor.call("GET", `/${SLUG}/sources`)).status).toBe(401);
      expect(
        (await visitor.ok<Array<{ slug: string }>>("GET", "/namespaces")).map(
          (ws) => ws.slug,
        ),
      ).not.toContain(SLUG);
    } finally {
      await visitorContext.close();
    }
  });
}
