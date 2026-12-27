import { execFileSync } from "node:child_process";

import {
  expect,
  request as playwrightRequest,
  test,
  type APIRequestContext,
  type Browser,
  type Locator,
  type Page,
} from "@playwright/test";

/**
 * The smoke test, one spec for every way Classifyre ships: the Helm release
 * (.github/workflows/preview.yml, or the k3d dev stack locally) and the
 * all-in-one Docker image (docker/scripts/smoke.sh). Sign-in is always on. The
 * seed (scripts/smoke/seed.sh) made two people in the identity server and put
 * a folder with one file holding a fake secret where scans can read it.
 *
 * Run twice around a restart: first everything, keeping the workspace
 * (SMOKE_KEEP_WORKSPACE=1, SMOKE_RUN fixed), then `--grep @after-restart` with
 * SMOKE_AFTER_RESTART=1, which checks it survived and removes it.
 *
 * Selectors are data-testid or the identity server's own form ids, never
 * visible text, so a translation change cannot break it.
 */

const env = (name: string, fallback?: string): string => {
  const value = process.env[name] ?? fallback;
  if (!value)
    throw new Error(`${name} is not set; run scripts/smoke/seed.sh first`);
  return value;
};

const BASE_URL = env("BASE_URL", "http://localhost:3000").replace(/\/$/, "");
const ADMIN = {
  user: env("SMOKE_ADMIN_USER"),
  password: env("SMOKE_ADMIN_PASSWORD"),
};
const VIEWER = {
  user: env("SMOKE_VIEWER_USER"),
  password: env("SMOKE_VIEWER_PASSWORD"),
};
const VIEWERS_GROUP = env("SMOKE_VIEWERS_GROUP", "/smoke-viewers");
const FOLDER = env("SMOKE_FOLDER", "/mnt/corpora/smoke");

// `docker run …` of an image with psql, where the SQL gateway has a public
// address: the command the app shows for it is then run as it is.
const PSQL = process.env.SMOKE_PSQL;

const RUN = process.env.SMOKE_RUN || Date.now().toString(36);
const AFTER_RESTART = process.env.SMOKE_AFTER_RESTART === "1";
const BEFORE_UPGRADE = process.env.SMOKE_BEFORE_UPGRADE === "1";
const EXPECT_PGVECTOR = process.env.SMOKE_EXPECT_PGVECTOR?.trim() || "";
const WORKSPACE_NAME = `Smoke ${RUN}`;
const SLUG = `smoke-${RUN}`;
const SOURCE_NAME = `Smoke folder ${RUN}`;
const SEMANTIC_QUERY = "staging bucket static credentials migration";

async function assertSemanticSearchFindsDeployNotes(api: Api): Promise<void> {
  await expect
    .poll(
      async () => {
        const res = await api.call<{
          items?: Array<{ asset?: { name?: string } }>;
          ranking?: { mode?: string };
        }>("POST", `/${SLUG}/search/assets`, {
          semantic: { query: SEMANTIC_QUERY, mode: "vector" },
          options: { includeAssetsWithoutFindings: true },
        });
        const names = (res.body?.items ?? []).map(
          (item) => item.asset?.name ?? "",
        );
        return {
          status: res.status,
          mode: res.body?.ranking?.mode ?? null,
          found: names.some((name) => name.includes("deploy-notes")),
          names,
        };
      },
      { timeout: 3 * 60_000, intervals: [5_000] },
    )
    .toMatchObject({ status: 200, mode: "vector", found: true });
}

/** Calls the API through the web app, signed in by the page's cookies. */
class Api {
  constructor(private readonly request: APIRequestContext) {}

  async call<T = unknown>(
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
    path: string,
    body?: unknown,
  ): Promise<{ status: number; body: T }> {
    const send = () =>
      this.request.fetch(`${BASE_URL}/api${path}`, {
        method,
        // Signed-in writes must come from the app's own origin.
        headers: {
          Origin: BASE_URL,
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        data: body === undefined ? undefined : JSON.stringify(body),
      });
    let response = await send();
    // Access lasts five minutes, longer waits outlive it: renew as the app does.
    if (response.status() === 401) {
      const renewed = await this.request.post(`${BASE_URL}/auth/refresh/`, {
        headers: { Origin: BASE_URL },
      });
      if (renewed.ok()) response = await send();
    }
    const text = await response.text();
    let parsed: unknown = text;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      // Not JSON: keep the text for the failure message.
    }
    return { status: response.status(), body: parsed as T };
  }

  async ok<T = unknown>(
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
    path: string,
    body?: unknown,
  ): Promise<T> {
    const result = await this.call<T>(method, path, body);
    expect(
      result.status,
      `${method} ${path}: ${JSON.stringify(result.body)}`,
    ).toBeLessThan(300);
    return result.body;
  }
}

/**
 * The Run button people see. While React streams the page, a second copy sits
 * for a moment in a hidden element and would match too.
 */
function runButton(page: Page): Locator {
  return page.getByTestId("run-query").filter({ visible: true });
}

async function signIn(
  page: Page,
  who: { user: string; password: string },
): Promise<void> {
  // Straight to sign-in: with a public tenant "/" opens for visitors instead.
  await page.goto("/auth/login/?returnTo=%2F");
  // The identity server asks for the username first (organizations), then the password.
  await page.locator("#username").fill(who.user);
  const password = page.locator("#password");
  if (!(await password.isVisible())) await page.locator("#kc-login").click();
  await password.fill(who.password);
  await page.locator("#kc-login").click();
  await expect(
    page
      .locator(
        '[data-testid="workspace-directory"], [data-testid="workspace-empty-state"]',
      )
      .first(),
  ).toBeVisible({ timeout: 60_000 });
}

async function signedIn(
  browser: Browser,
  who: { user: string; password: string },
) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signIn(page, who);
  return { context, page, api: new Api(context.request) };
}

/** Creates a workspace in the UI and returns its id. */
async function createWorkspace(
  { page, api }: { page: Page; api: Api },
  name: string,
  slug: string,
): Promise<string> {
  await page.goto("/");
  // The header button, or the empty state's on an install with no workspaces.
  await page
    .locator(
      '[data-testid="workspace-create"], [data-testid="workspace-create-first"]',
    )
    .first()
    .click();
  const dialog = page.getByTestId("workspace-create-dialog");
  await dialog.getByTestId("workspace-create-name").fill(name);
  // Every workspace is owned by a group; the admin's is /admins.
  await dialog.getByTestId("workspace-create-owner").click();
  await page.getByTestId("workspace-create-owner-/admins").click();
  await dialog.getByTestId("workspace-create-submit").click();
  await expect(dialog).toBeHidden({ timeout: 120_000 });

  const workspaces = await api.ok<Array<{ id: string; slug: string }>>(
    "GET",
    "/namespaces",
  );
  const created = workspaces.find((ws) => ws.slug === slug);
  expect(
    created,
    `workspace ${slug} in ${JSON.stringify(workspaces.map((w) => w.slug))}`,
  ).toBeTruthy();
  return created!.id;
}

test.describe.serial("smoke with sign-in", () => {
  let admin: Awaited<ReturnType<typeof signedIn>>;
  let viewer: Awaited<ReturnType<typeof signedIn>>;
  let workspaceId = "";
  let sourceId = "";

  test.beforeAll(async ({ browser }) => {
    admin = await signedIn(browser, ADMIN);
  });

  test.afterAll(async () => {
    if (
      workspaceId &&
      process.env.SMOKE_KEEP_WORKSPACE !== "1" &&
      !BEFORE_UPGRADE
    ) {
      await admin.api.call("DELETE", `/namespaces/${workspaceId}`);
    }
    await viewer?.context.close();
    await admin?.context.close();
  });

  test("prepare a workspace with scan findings and embeddings @before-upgrade", async () => {
    test.skip(
      !BEFORE_UPGRADE,
      "runs before an upgrade test (SMOKE_BEFORE_UPGRADE=1)",
    );
    const { api } = admin;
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
    workspaceId = created.id;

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
    sourceId = source.id;
    await api.ok("POST", `/${SLUG}/sources/${sourceId}/runs`);

    await expect
      .poll(
        async () =>
          (
            await api.ok<{ runnerStatus?: string }>(
              "GET",
              `/${SLUG}/sources/${sourceId}`,
            )
          ).runnerStatus,
        { timeout: 12 * 60_000, intervals: [5_000] },
      )
      .toMatch(/^(COMPLETED|FAILED|ERROR|CANCELLED)$/);
    const finished = await api.ok<{ runnerStatus?: string }>(
      "GET",
      `/${SLUG}/sources/${sourceId}`,
    );
    expect(finished.runnerStatus).toBe("COMPLETED");

    await expect
      .poll(
        async () =>
          (
            await api.ok<{ total: number }>(
              "GET",
              `/${SLUG}/findings/stats?sourceId=${sourceId}`,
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
    const workspaces = await admin.api.ok<Array<{ id: string; slug: string }>>(
      "GET",
      "/namespaces",
    );
    const kept = workspaces.find((ws) => ws.slug === SLUG);
    expect(kept, `workspace ${SLUG} after the restart`).toBeTruthy();
    workspaceId = kept!.id;
    await expect
      .poll(
        async () =>
          (
            await admin.api.ok<{ total: number }>(
              "GET",
              `/${SLUG}/findings/stats`,
            )
          ).total,
        { timeout: 2 * 60_000, intervals: [5_000] },
      )
      .toBeGreaterThanOrEqual(1);
    await assertSemanticSearchFindsDeployNotes(admin.api);
    if (EXPECT_PGVECTOR) {
      const embStatus = await admin.api.ok<{
        pgvector?: boolean;
        pgvectorVersion?: string | null;
      }>("GET", `/${SLUG}/embeddings/status`);
      expect(embStatus.pgvector).toBe(true);
      expect(embStatus.pgvectorVersion).toBe(EXPECT_PGVECTOR);
    }
    await admin.page.goto(`/${SLUG}/sources`);
    await expect(
      admin.page.getByText(SOURCE_NAME, { exact: true }).first(),
    ).toBeVisible();
  });

  test("without signing in: only public workspaces, nothing to change", async () => {
    const anonymous = await playwrightRequest.newContext();
    const listed = await anonymous.get(`${BASE_URL}/api/namespaces`);
    expect(listed.status()).toBe(200);
    expect(Array.isArray(await listed.json())).toBe(true);
    const tenant = await anonymous.get(`${BASE_URL}/api/tenant/grants`);
    expect(tenant.status()).toBe(401);
    await anonymous.dispose();
  });

  test("the admin creates a workspace", async () => {
    workspaceId = await createWorkspace(admin, WORKSPACE_NAME, SLUG);
  });

  test("a local folder scan finds the file and its secret", async () => {
    const { page, api } = admin;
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
    sourceId = source.id;
    await api.ok("POST", `/${SLUG}/sources/${sourceId}/runs`);

    await expect
      .poll(
        async () =>
          (
            await api.ok<{ runnerStatus?: string }>(
              "GET",
              `/${SLUG}/sources/${sourceId}`,
            )
          ).runnerStatus,
        { timeout: 12 * 60_000, intervals: [5_000] },
      )
      .toMatch(/^(COMPLETED|FAILED|ERROR|CANCELLED)$/);
    const finished = await api.ok<{ runnerStatus?: string }>(
      "GET",
      `/${SLUG}/sources/${sourceId}`,
    );
    expect(finished.runnerStatus).toBe("COMPLETED");

    const assets = await api.ok<{ total: number }>(
      "GET",
      `/${SLUG}/sources/${sourceId}/assets`,
    );
    expect(assets.total).toBeGreaterThanOrEqual(1);
    await expect
      .poll(
        async () =>
          (
            await api.ok<{ total: number }>(
              "GET",
              `/${SLUG}/findings/stats?sourceId=${sourceId}`,
            )
          ).total,
        { timeout: 2 * 60_000, intervals: [5_000] },
      )
      .toBeGreaterThanOrEqual(1);

    await page.goto(`/${SLUG}/sources`);
    await expect(
      page.getByText(SOURCE_NAME, { exact: true }).first(),
    ).toBeVisible();

    await assertSemanticSearchFindsDeployNotes(api);

    // "First scan complete" goes to whoever started it.
    await expect
      .poll(
        async () =>
          (
            await api.ok<{
              notifications: Array<{ type: string; sourceId?: string | null }>;
            }>("GET", `/${SLUG}/notifications`)
          ).notifications.some(
            (n) => n.type === "SOURCE" && n.sourceId === sourceId,
          ),
        { timeout: 60_000, intervals: [5_000] },
      )
      .toBe(true);
  });

  test("column lineage of a scanned database reads column to column on the canvas", async () => {
    const host = process.env.SMOKE_LINEAGE_PG_HOST;
    test.skip(
      !host,
      "needs the dev stack's sales database (SMOKE_LINEAGE_PG_HOST, set by the seed)",
    );
    const { page, api } = admin;
    // orders and customers → the view large_orders → the view vip_customers (development/odbc-smoke/seed.sql).
    const source = await api.ok<{ id: string }>("POST", `/${SLUG}/sources`, {
      type: "POSTGRESQL",
      name: `Sales ${RUN}`,
      config: {
        type: "POSTGRESQL",
        required: { host, port: 5432 },
        masked: { username: "admin", password: "admin" },
        optional: { scope: { database: "warehouse" } },
        sampling: { strategy: "ALL", rows_per_page: 50 },
        detectors: [{ type: "PII", enabled: true }],
      },
    });
    await api.ok("POST", `/${SLUG}/sources/${source.id}/runs`);
    await expect
      .poll(
        async () =>
          (
            await api.ok<{ runnerStatus?: string }>(
              "GET",
              `/${SLUG}/sources/${source.id}`,
            )
          ).runnerStatus,
        { timeout: 12 * 60_000, intervals: [5_000] },
      )
      .toBe("COMPLETED");
    const assets = await api.ok<{ items: Array<{ id: string; name: string }> }>(
      "GET",
      `/${SLUG}/sources/${source.id}/assets`,
    );
    const id = (name: string) =>
      assets.items.find((a) => a.name.endsWith(`.sales.${name}`))?.id ?? "";
    const table = (name: string) =>
      page.locator(
        `[data-testid="explore-table"][data-asset-id="${id(name)}"]`,
      );

    // The view's Connections tab: its tables drawn with their columns.
    await page.goto(`/${SLUG}/assets/${id("large_orders")}`);
    await page.getByTestId("asset-connections-tab").click();
    await expect(table("large_orders")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("explore-columns-auto")).toHaveAttribute(
      "aria-checked",
      "true",
    );

    // total: copied from orders.total, summed into vip_customers.spend.
    await table("large_orders").getByTestId("explore-col-total").click();
    await expect(table("orders").getByTestId("explore-col-total")).toHaveClass(
      /cb-col-path/,
    );
    await expect(
      table("vip_customers").getByTestId("explore-col-spend"),
    ).toHaveClass(/cb-col-path/);
    await expect(page.getByTestId("explore-trace-downstream")).toContainText(
      "SUM",
    );

    // The path alone: customers feeds large_orders, but not its total.
    await page.getByTestId("explore-column-isolate").click();
    await expect(table("customers")).toHaveCount(0);
    await expect(table("orders")).toBeVisible();
  });

  test("a viewer sees the workspace only once given access, and only reads", async ({
    browser,
  }) => {
    viewer = await signedIn(browser, VIEWER);
    const before = await viewer.api.ok<Array<{ slug: string }>>(
      "GET",
      "/namespaces",
    );
    expect(before.map((ws) => ws.slug)).not.toContain(SLUG);
    expect((await viewer.api.call("GET", `/${SLUG}/sources`)).status).toBe(404);

    const groups = await admin.api.ok<Array<{ id: string; path: string }>>(
      "GET",
      `/${SLUG}/access/groups`,
    );
    const group = groups.find((g) => g.path === VIEWERS_GROUP);
    expect(
      group,
      `group ${VIEWERS_GROUP} in ${JSON.stringify(groups.map((g) => g.path))}`,
    ).toBeTruthy();
    await admin.api.ok("POST", `/${SLUG}/access/grants`, {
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
        {
          timeout: 90_000,
          intervals: [5_000],
        },
      )
      .toContain(SLUG);
    await viewer.page.goto("/");
    await expect(
      viewer.page.getByTestId(`workspace-card-${SLUG}`),
    ).toBeVisible();
    expect(
      (await viewer.api.call("GET", `/${SLUG}/sources/${sourceId}`)).status,
    ).toBe(200);
    const write = await viewer.api.call("POST", `/${SLUG}/sources`, {
      type: "LOCAL_FOLDER",
      name: "Not allowed",
      config: { type: "LOCAL_FOLDER", required: { path: FOLDER } },
    });
    expect(write.status).toBe(403);
  });

  // ── SQL over tables (docs/prd/DQ-data-query.md) ─────────────────────────
  // The scan made the fixture's orders.csv a table asset.
  type CatalogTable = {
    assetId: string;
    name: string;
    sqlName: string;
    canQuery: boolean;
  };
  type QueryRun = {
    id: string;
    status: string;
    rowCount: number | null;
    error: { code: string } | null;
  };
  const fileTable = async (api: Api, file: string, schema?: string) => {
    const catalog = await api.ok<{
      sources: Array<{ tables: CatalogTable[] }>;
    }>("GET", `/${SLUG}/data-query/catalog`);
    const table = catalog.sources
      .flatMap((s) => s.tables)
      .find((t) =>
        schema ? t.sqlName.endsWith(`.${schema}.${file}`) : t.name === file,
      );
    expect(table, `${file} in the SQL catalog`).toBeTruthy();
    return table!;
  };
  const ordersTable = (api: Api) => fileTable(api, "orders.csv");
  const finished = async (api: Api, id: string) => {
    await expect
      .poll(
        async () =>
          (await api.ok<QueryRun>("GET", `/${SLUG}/query-runs/${id}`)).status,
        {
          timeout: 5 * 60_000,
          intervals: [2_000],
        },
      )
      .toMatch(/^(SUCCESS|ERROR|TIMEOUT|CANCELLED)$/);
    return api.ok<QueryRun>("GET", `/${SLUG}/query-runs/${id}`);
  };

  test("the admin queries the table straight away and exports it", async () => {
    const { page, api } = admin;
    const table = await ordersTable(api);
    expect(table.canQuery).toBe(true);
    const sql = `SELECT region, sum(amount) AS total FROM ${table.sqlName} GROUP BY region ORDER BY region`;
    await page.goto(`/${SLUG}/query/?sql=${encodeURIComponent(sql)}`);
    await runButton(page).click();
    // north, south, west
    await expect(page.getByTestId("query-row-count")).toContainText("3", {
      timeout: 5 * 60_000,
    });
    await expect(page.getByTestId("query-results")).toContainText("north");

    // "Connect a tool" is there, and stays: SQL connections are on by default,
    // and when no public address is set it says what is missing instead of
    // vanishing. The all-in-one image always has one (localhost).
    await expect(page.getByTestId("connect-tool")).toBeVisible();
    await page.waitForTimeout(1_000); // a button that is taken back after the endpoint loads would be gone by now
    await expect(page.getByTestId("connect-tool")).toBeVisible();
    await page.getByTestId("connect-tool").click();
    await expect(page.getByTestId("connect-tool-dialog")).toBeVisible();
    if (process.env.SMOKE_TARGET === "docker") {
      await expect(page.getByTestId("sql-endpoint-notice")).toHaveCount(0);
    }
    await page.keyboard.press("Escape");

    // The same table as Excel, from the menu, downloaded by the browser.
    const download = page.waitForEvent("download", { timeout: 5 * 60_000 });
    await page.getByTestId("export-query").click();
    await page.getByTestId("export-xlsx").click();
    expect((await download).suggestedFilename()).toMatch(/\.xlsx$/);

    // And as CSV through the API: the whole table, with its header.
    const run = await api.ok<QueryRun>("POST", `/${SLUG}/query-runs`, {
      sql: `SELECT * FROM ${table.sqlName} ORDER BY order_id`,
      format: "csv",
    });
    expect((await finished(api, run.id)).rowCount).toBe(6);
    const file = await page.request.fetch(
      `${BASE_URL}/api/${SLUG}/query-runs/${run.id}/result`,
    );
    expect(file.headers()["content-type"]).toContain("text/csv");
    expect((await file.text()).split("\n")[0]).toBe(
      "order_id,region,amount,placed_on",
    );

    // Nothing but SELECT, and nothing but the tables in the catalog.
    const refused = await api.ok<QueryRun>("POST", `/${SLUG}/query-runs`, {
      sql: "SELECT * FROM read_csv('/etc/passwd')",
    });
    expect(refused.error?.code).toBe("function_not_allowed");
  });

  test("the admin queries an Excel workbook, joined with the other file", async () => {
    const { page, api } = admin;
    const orders = await ordersTable(api);
    const returns = await fileTable(api, "returns.xlsx");
    expect(returns.canQuery).toBe(true);
    // Both sheets are one table; the title above January's header is not a row.
    const run = await api.ok<QueryRun>("POST", `/${SLUG}/query-runs`, {
      sql:
        `SELECT r.sheet, o.region, r.refund FROM ${returns.sqlName} r ` +
        `JOIN ${orders.sqlName} o ON o.order_id = r.order_id ORDER BY r.order_id`,
      format: "csv",
    });
    expect((await finished(api, run.id)).status).toBe("SUCCESS");
    const file = await page.request.fetch(
      `${BASE_URL}/api/${SLUG}/query-runs/${run.id}/result`,
    );
    const rows = (await file.text()).trim().split(/\r?\n/);
    expect(rows).toHaveLength(4);
    expect(rows[1]).toBe("January,north,20.5");
    expect(rows[3]).toMatch(/^February,/);
  });

  // ── Workflows (docs/prd/WF-workflows.md) ────────────────────────────────
  type WorkflowRun = {
    id: string;
    status: string;
    error: { code: string; message: string } | null;
  };
  type Workflow = { id: string; revision: number; canKeepResults: boolean };
  /**
   * Where results are kept: an S3 source of the small S3 server of the install
   * (SMOKE_S3_*), with a test of its bucket, as the form does it. Without one,
   * the all-in-one image keeps them itself. Made once.
   */
  let place: Promise<string | null> | undefined;
  const storagePlace = () =>
    (place ??= (async () => {
      const endpoint = process.env.SMOKE_S3_ENDPOINT;
      if (!endpoint) return null;
      const { api } = admin;
      const bucket = env("SMOKE_S3_BUCKET");
      const source = await api.ok<{ id: string }>("POST", `/${SLUG}/sources`, {
        type: "S3_COMPATIBLE_STORAGE",
        name: `Storage ${RUN}`,
        config: {
          type: "S3_COMPATIBLE_STORAGE",
          required: { bucket },
          masked: {
            aws_access_key_id: env("SMOKE_S3_KEY"),
            aws_secret_access_key: env("SMOKE_S3_SECRET"),
          },
          optional: {
            connection: { endpoint_url: endpoint, region_name: "us-east-1" },
          },
        },
      });
      type Place = { id: string; test: { status: string; message?: string } };
      const test = async (name: string) => {
        const { id } = await api.ok<Place>("POST", `/${SLUG}/storage/places`, {
          sourceId: source.id,
          container: name,
        });
        const state = async () =>
          (await api.ok<Place>("GET", `/${SLUG}/storage/places/${id}`)).test;
        await expect
          .poll(async () => (await state()).status, {
            timeout: 6 * 60_000,
            intervals: [2_000],
          })
          .not.toBe("RUNNING");
        return { id, ...(await state()) };
      };
      // A bucket that is not there is said, and not made.
      expect((await test(`${bucket}-not-there`)).status).not.toBe("SUCCESS");
      const good = await test(bucket);
      expect(good.status, good.message).toBe("SUCCESS");
      return good.id;
    })());
  /** Runs it and waits for the end, the check of its results included. */
  const runWorkflow = async (api: Api, id: string, kind: "RUN" | "TEST") => {
    const run = await api.ok<{ id: string }>(
      "POST",
      `/${SLUG}/workflows/${id}/runs`,
      { kind },
    );
    const state = () =>
      api.ok<WorkflowRun>("GET", `/${SLUG}/workflow-runs/${run.id}`);
    await expect
      .poll(async () => (await state()).status, {
        timeout: 12 * 60_000,
        intervals: [3_000],
      })
      .toMatch(/^(SUCCESS|ERROR|CANCELLED)$/);
    return state();
  };
  /** The rows of a query, as lines of CSV with their header. */
  const csv = async (sql: string) => {
    const { page, api } = admin;
    const run = await api.ok<QueryRun>("POST", `/${SLUG}/query-runs`, {
      sql,
      format: "csv",
    });
    const done = await finished(api, run.id);
    expect(done.status, JSON.stringify(done.error)).toBe("SUCCESS");
    const file = await page.request.fetch(
      `${BASE_URL}/api/${SLUG}/query-runs/${run.id}/result`,
    );
    return (await file.text()).trim().split(/\r?\n/);
  };
  /** A result in the catalogue, once readers may see it; also as a product shares it. */
  const result = async (
    name: string,
    types = ["WORKFLOW", "DATA_PRODUCT"],
  ): Promise<CatalogTable> => {
    let found: CatalogTable | undefined;
    await expect
      .poll(
        async () => {
          const { sources } = await admin.api.ok<{
            sources: Array<{ type: string; tables: CatalogTable[] }>;
          }>("GET", `/${SLUG}/data-query/catalog`);
          found = sources
            .filter(({ type }) => types.includes(type))
            .flatMap(({ tables }) => tables)
            .find((t) => t.sqlName.endsWith(`.${name}`) && t.canQuery);
          return Boolean(found);
        },
        { timeout: 60_000, intervals: [2_000] },
      )
      .toBe(true);
    return found!;
  };
  const resultTable = async (name: string) => (await result(name)).sqlName;
  /** The table of the workflow itself. */
  const resultAsset = async (name: string) =>
    (await result(name, ["WORKFLOW"])).assetId;

  /** What every Data Product needs: a domain, made once, and a group that owns it. */
  const productBasics = async (api: Api) => {
    const { domains, groups } = await api.ok<{
      domains: Array<{ id: string }>;
      groups: Array<{ id: string }>;
    }>("GET", `/${SLUG}/data-products/options`);
    const domain =
      domains[0] ??
      (await api.ok<{ id: string }>("POST", `/${SLUG}/data-products/domains`, {
        name: "Smoke",
      }));
    return { domainIds: [domain.id], owningGroupId: groups[0]!.id };
  };

  test("a workflow builds a table that is checked and then queried", async () => {
    const { page, api } = admin;
    await page.goto(`/${SLUG}/workflows/new`);
    await page.locator("#workflow-name").fill(`Regions ${RUN}`);
    await page.getByTestId("workflow-create").click();
    await expect(page.getByTestId("workflow-page")).toBeVisible({
      timeout: 60_000,
    });
    const id = /\/workflows\/([0-9a-f-]{36})/.exec(page.url())![1]!;

    const orders = await ordersTable(api);
    const storagePlaceId = await storagePlace();
    const made = await api.ok<Workflow>("GET", `/${SLUG}/workflows/${id}`);
    const workflow = await api.ok<Workflow>(
      "PATCH",
      `/${SLUG}/workflows/${id}`,
      {
        revision: made.revision,
        ...(storagePlaceId ? { storagePlaceId } : {}),
        inputs: [{ name: "orders", assetId: orders.assetId }],
        outputs: [{ name: "smoke_regions" }],
        cells: [
          {
            id: "main",
            type: "code",
            source: [
              'regions = ctx.sql("SELECT region, count(*) AS orders FROM orders GROUP BY region")',
              'ctx.write("smoke_regions", regions)',
            ].join("\n"),
          },
        ],
      },
    );
    // Without storage nothing is kept: the code can still be tested.
    const run = await runWorkflow(
      api,
      id,
      workflow.canKeepResults ? "RUN" : "TEST",
    );
    expect(run.status, JSON.stringify(run.error)).toBe("SUCCESS");
    if (!workflow.canKeepResults) return;
    const rows = await csv(
      `SELECT region, orders FROM ${await resultTable("smoke_regions")} ORDER BY region`,
    );
    expect(rows).toHaveLength(4);
    expect(rows[1]).toMatch(/^north,/);

    // A Data Product shares what a workflow builds: linked before there is a
    // table, filled and published by the run.
    const next = await api.ok<Workflow>("GET", `/${SLUG}/workflows/${id}`);
    await api.ok("PATCH", `/${SLUG}/workflows/${id}`, {
      revision: next.revision,
      outputs: [{ name: "smoke_regions" }, { name: "smoke_totals" }],
      cells: [
        {
          id: "main",
          type: "code",
          source: [
            'regions = ctx.sql("SELECT region, count(*) AS orders FROM orders GROUP BY region")',
            'ctx.write("smoke_regions", regions)',
            'ctx.write("smoke_totals", ctx.sql("SELECT count(*) AS orders FROM orders"))',
          ].join("\n"),
        },
      ],
    });
    const slug = `smoke_${RUN}`.replace(/[^a-z0-9_]/g, "_");
    const product = await api.ok<{ id: string }>(
      "POST",
      `/${SLUG}/data-products`,
      {
        ...(await productBasics(api)),
        name: `Totals ${RUN}`,
        slug,
        description: "Orders, counted by a workflow.",
        buildKind: "workflow",
        initialPort: {
          portName: "main",
          workflow: {
            workflowId: id,
            output: "smoke_totals",
            publishOnFirstRun: true,
          },
        },
      },
    );
    expect((await api.call("DELETE", `/${SLUG}/workflows/${id}`)).status).toBe(
      409,
    );
    await page.goto(`/${SLUG}/data-products/${product.id}`);
    await expect(page.getByTestId("dp-port-workflow").first()).toBeVisible({
      timeout: 60_000,
    });

    const again = await runWorkflow(api, id, "RUN");
    expect(again.status, JSON.stringify(again.error)).toBe("SUCCESS");
    expect(
      await csv(`SELECT orders FROM ${await resultTable(`${slug}.main`)}`),
    ).toEqual(["orders", "6"]);
  });

  test("workflows keep tables in a database, and one Data Product shares several", async () => {
    test.skip(
      !process.env.SMOKE_LINEAGE_PG_HOST,
      "needs the dev stack's sales database (SMOKE_LINEAGE_PG_HOST, set by the seed)",
    );
    const { page, api } = admin;
    const orders = await ordersTable(api);
    // The database scanned above, now also a place to write to.
    const { sources } = await api.ok<{
      sources: Array<{ id: string; name: string; containerKind: string }>;
    }>("GET", `/${SLUG}/storage/options`);
    const sales = sources.find(({ name }) => name === `Sales ${RUN}`)!;
    expect(sales.containerKind).toBe("database");

    // 1. Chosen, tested and used while the workflow is made.
    await page.goto(`/${SLUG}/workflows/new`);
    await page.locator("#workflow-name").fill(`By region ${RUN}`);
    await page.getByTestId("workflow-add-output").click();
    await page.getByTestId("workflow-output-name").fill("pg_regions");
    await page.getByTestId("storage-source").click();
    await page.getByRole("option", { name: `Sales ${RUN}` }).click();
    await expect(page.getByTestId("storage-container")).toHaveValue(
      "warehouse",
    );
    await page.getByTestId("storage-test").click();
    await expect(page.getByTestId("workflow-create")).toBeEnabled({
      timeout: 6 * 60_000,
    });
    await page.getByTestId("workflow-create").click();
    await expect(page.getByTestId("workflow-page")).toBeVisible({
      timeout: 60_000,
    });
    const first = /\/workflows\/([0-9a-f-]{36})/.exec(page.url())![1]!;
    type Stored = Workflow & {
      storage: { id: string; sourceId: string; container: string };
      builds: { id: string } | null;
    };
    const made = await api.ok<Stored>("GET", `/${SLUG}/workflows/${first}`);
    expect(made.storage).toMatchObject({
      sourceId: sales.id,
      container: "warehouse",
    });
    const write = (output: string, sql: string) => ({
      inputs: [{ name: "orders", assetId: orders.assetId }],
      outputs: [{ name: output }],
      cells: [
        {
          id: "main",
          type: "code",
          source: `ctx.write("${output}", ctx.sql("${sql}"))`,
        },
      ],
    });
    await api.ok("PATCH", `/${SLUG}/workflows/${first}`, {
      revision: made.revision,
      ...write(
        "pg_regions",
        "SELECT region, count(*) AS orders FROM orders GROUP BY region",
      ),
    });

    // 2. A second one that keeps its table in the same place.
    const other = await api.ok<Workflow>("POST", `/${SLUG}/workflows`, {
      name: `In total ${RUN}`,
    });
    const second = other.id;
    await api.ok("PATCH", `/${SLUG}/workflows/${second}`, {
      revision: other.revision,
      storagePlaceId: made.storage.id,
      ...write("pg_total", "SELECT count(*) AS orders FROM orders"),
    });

    // 3. One has run, the other not yet: from the workflow to the product.
    const run = await runWorkflow(api, first, "RUN");
    expect(run.status, JSON.stringify(run.error)).toBe("SUCCESS");
    const regions = `SELECT region, orders FROM ${await resultTable("pg_regions")} ORDER BY region`;
    const rows = await csv(regions);
    expect(rows).toHaveLength(4);
    // Built again: replaced, not added to.
    expect((await runWorkflow(api, first, "RUN")).status).toBe("SUCCESS");
    expect(await csv(regions)).toEqual(rows);

    const basics = await productBasics(api);
    await page.goto(`/${SLUG}/workflows/${first}`);
    await page.getByTestId("workflow-make-product").click();
    await page.getByTestId("workflow-new-product").click();
    await expect(page.getByTestId(`dp-workflow-${first}`)).toBeChecked({
      timeout: 60_000,
    });
    await page.getByTestId(`dp-workflow-${second}`).click();
    await expect(
      page
        .getByTestId("dp-workflow-designer")
        .getByTestId("dp-workflow-ports")
        .getByRole("listitem"),
    ).toHaveCount(2);
    const name = `Shop figures ${RUN}`;
    await page.getByTestId("dp-name").fill(name);
    await page.getByTestId("dp-domain").click();
    await page.getByRole("option").first().click();
    await page.keyboard.press("Escape");
    await page.getByTestId("dp-submit").click();
    await page.waitForURL(/\/data-products\/[0-9a-f-]{36}/, {
      timeout: 60_000,
    });
    const product = /\/data-products\/([0-9a-f-]{36})/.exec(page.url())![1]!;
    type Ports = {
      slug: string;
      outputPorts: Array<{ id: string; portName: string }>;
    };
    const { slug, outputPorts } = await api.ok<Ports>(
      "GET",
      `/${SLUG}/data-products/${product}`,
    );
    expect(outputPorts.map(({ portName }) => portName).sort()).toEqual([
      "pg_regions",
      "pg_total",
    ]);
    expect(
      await csv(
        `SELECT region, orders FROM ${await resultTable(`${slug}.pg_regions`)} ORDER BY region`,
      ),
    ).toEqual(rows);

    // 4. Taken: another product cannot have it, and the list says who does.
    const another = await api.call("POST", `/${SLUG}/data-products`, {
      ...basics,
      name: `Second ${RUN}`,
      buildKind: "workflow",
      initialPort: {
        portName: "main",
        publish: false,
        workflow: { workflowId: second, output: "pg_total" },
      },
    });
    expect(another.status, JSON.stringify(another.body)).toBe(409);
    // Nor by naming the table instead of the workflow.
    const regionsTable = await resultAsset("pg_regions");
    const asExternal = (suffix: string) => ({
      ...basics,
      name: `${suffix} ${RUN}`,
      buildKind: "external",
      initialPort: {
        portName: "main",
        external: {
          targetAssetId: regionsTable,
          columns: ["region", "orders"],
        },
      },
    });
    const past = await api.call(
      "POST",
      `/${SLUG}/data-products`,
      asExternal("Past the rule"),
    );
    expect(past.status, JSON.stringify(past.body)).toBe(409);
    await page.goto(`/${SLUG}/data-products/new?kind=workflow`);
    await page.getByTestId("dp-workflow-existing").click();
    await expect(page.getByTestId(`dp-workflow-${second}`)).toBeDisabled();
    await expect(page.getByTestId(`dp-workflow-${second}-taken`)).toContainText(
      name,
    );

    // 5. The other's first run fills its port and publishes it.
    const later = await runWorkflow(api, second, "RUN");
    expect(later.status, JSON.stringify(later.error)).toBe("SUCCESS");
    expect(
      await csv(`SELECT orders FROM ${await resultTable(`${slug}.pg_total`)}`),
    ).toEqual(["orders", "6"]);

    // 6. In use, so the database stays; its page names what it keeps.
    expect(
      (await api.call("DELETE", `/${SLUG}/sources/${sales.id}`)).status,
    ).toBe(409);
    await page.goto(`/${SLUG}/sources/${sales.id}`);
    await expect(page.getByTestId("source-storage")).toContainText(
      `By region ${RUN}`,
      { timeout: 60_000 },
    );
    // Nor does it lead to another server while it keeps them; new keys are fine.
    const connect = (host: string) =>
      api.call("PUT", `/${SLUG}/sources/${sales.id}`, {
        type: "POSTGRESQL",
        name: `Sales ${RUN}`,
        config: {
          type: "POSTGRESQL",
          required: { host, port: 5432 },
          masked: { username: "admin", password: "admin" },
          optional: { scope: { database: "warehouse" } },
          sampling: { strategy: "ALL", rows_per_page: 50 },
          detectors: [{ type: "PII", enabled: true }],
        },
      });
    const moved = await connect("another-database.example.com");
    expect(moved.status, JSON.stringify(moved.body)).toBe(409);
    const same = await connect(process.env.SMOKE_LINEAGE_PG_HOST!);
    expect(same.status, JSON.stringify(same.body)).toBe(200);

    // 7. A published port keeps its table.
    const port = outputPorts.find(({ portName }) => portName === "pg_regions")!;
    const switched = await api.call(
      "PATCH",
      `/${SLUG}/data-products/${product}/output-ports/${port.id}`,
      {
        external: {
          targetAssetId: await resultAsset("pg_total"),
          columns: ["orders"],
        },
      },
    );
    expect(switched.status, JSON.stringify(switched.body)).toBe(400);

    // 8. Retired, it gives the workflow up: to one of two that ask at once.
    const lifecycle = (lifecycleStatus: string) =>
      api.call("POST", `/${SLUG}/data-products/${product}/lifecycle`, {
        lifecycleStatus,
      });
    const retired = await lifecycle("retired");
    expect(retired.status, JSON.stringify(retired.body)).toBeLessThan(300);
    const both = await Promise.all(
      ["One", "Two"].map((suffix) =>
        api.call("POST", `/${SLUG}/data-products`, asExternal(suffix)),
      ),
    );
    expect(
      both.map(({ status }) => status).sort(),
      JSON.stringify(both.map(({ body }) => body)),
    ).toEqual([201, 409]);
    // It cannot come back beside the one that has the workflow now.
    const back = await lifecycle("active");
    expect(back.status, JSON.stringify(back.body)).toBe(409);
  });

  test("the source catalogue says what can be queried", async () => {
    const { page } = admin;
    await page.goto(`/${SLUG}/sources/new`);
    const mark = (type: string) => page.getByTestId(`source-query-${type}`);
    await expect(mark("ORACLE")).toHaveAttribute("data-queryable", "true", {
      timeout: 60_000,
    });
    await expect(mark("JIRA")).toHaveAttribute("data-queryable", "false");
  });

  test("psql connects with the command the app shows", async () => {
    test.skip(!PSQL, "SMOKE_PSQL is not set");
    const { page, api } = admin;
    const table = await ordersTable(api);
    const endpoint = await api.ok<{
      directTls: boolean;
      caCertificate: string | null;
    }>("GET", `/${SLUG}/data-connections/endpoint`);
    await api.ok(
      "PUT",
      `/${SLUG}/assets/${table.assetId}/data-connections/exposure`,
      { open: true },
    );
    const { password } = await api.ok<{ password: string }>(
      "POST",
      `/${SLUG}/data-connections`,
      {
        name: "Smoke psql",
        expiresInDays: 1,
      },
    );

    await page.goto(`/${SLUG}/query/`);
    await page.getByTestId("connect-tool").click();
    const details = page.getByTestId("sql-connect-details");
    const command = await details
      .getByRole("tabpanel")
      .locator("code")
      .innerText();
    await expect(details.getByTestId("sql-direct-tls")).toHaveCount(
      endpoint.directTls ? 1 : 0,
    );
    await page.keyboard.press("Escape");

    const run = (sql: string) => {
      const tokens = [
        ...PSQL!.trim().matchAll(/'([^']*)'|"([^"]*)"|(\S+)/g),
      ].map((m) => m[1] ?? m[2] ?? m[3]!);
      const [program, ...args] = tokens;
      const script = `printf %s "$CA" > classifyre-sql-ca.crt; ${command} -v ON_ERROR_STOP=1 -Atc "$SQL"`;
      const env = {
        ...process.env,
        PGPASSWORD: password,
        CA: endpoint.caCertificate ?? "",
        SQL: sql,
      };
      return execFileSync(program!, [...args, "sh", "-c", script], {
        encoding: "utf8",
        env,
        timeout: 4 * 60_000,
      }).trim();
    };
    // Over a SQL connection the table is "<source>.<schema>".<table>, and a
    // file's table drops the extension, so read both from the catalog's name.
    const [source, schema, relation] = table.sqlName.split(".");
    const name = run(
      `SELECT format('%I.%I', table_schema, table_name) FROM information_schema.tables WHERE table_schema = '${source}.${schema}' AND table_name = '${relation}'`,
    );
    expect(run(`SELECT count(*) FROM ${name}`)).toBe("6");
  });

  test("a workflow runs on Spark, with masked rows and only for who may use it", async () => {
    const address = process.env.SMOKE_SPARK_ADDRESS;
    test.skip(
      !address || !process.env.SMOKE_LINEAGE_PG_HOST,
      "needs the dev stack's Spark and sales database (SMOKE_SPARK_*, set by the seed)",
    );
    const { page, api } = admin;
    const config = (token: string) => ({
      type: "SPARK_CONNECT",
      required: { address, spark_version: env("SMOKE_SPARK_VERSION") },
      masked: { token },
      optional: {
        connection: {
          ca_certificate: Buffer.from(
            env("SMOKE_SPARK_CA_BASE64"),
            "base64",
          ).toString(),
        },
      },
    });

    // 1. Added like any source. A wrong token is said, the right one works.
    const spark = await api.ok<{ id: string }>("POST", `/${SLUG}/sources`, {
      type: "SPARK_CONNECT",
      name: `Spark ${RUN}`,
      config: config("not-the-token"),
    });
    await page.goto(`/${SLUG}/sources/${spark.id}`);
    await expect(page.getByTestId("engine-workflows")).toBeVisible({
      timeout: 60_000,
    });
    const status = page.locator("[data-test-status]");
    const testConnection = async () => {
      await page.getByTestId("btn-test-source").click();
      await expect(status).toHaveAttribute(
        "data-test-status",
        /^(success|error)$/,
        { timeout: 5 * 60_000 },
      );
      const answer = await status.getAttribute("data-test-status");
      await page.keyboard.press("Escape");
      return answer;
    };
    expect(await testConnection()).toBe("error");
    await api.ok("PUT", `/${SLUG}/sources/${spark.id}`, {
      config: config(env("SMOKE_SPARK_TOKEN")),
    });
    expect(await testConnection()).toBe("success");
    // There is nothing to scan in it.
    expect(
      (await api.call("POST", `/${SLUG}/sources/${spark.id}/runs`)).status,
    ).toBe(400);

    // 2. Chosen under "Runs on" while the workflow is made.
    await page.goto(`/${SLUG}/workflows/new`);
    await page.locator("#workflow-name").fill(`On Spark ${RUN}`);
    await page.getByTestId(`runs-on-${spark.id}`).click();
    await page.getByTestId("workflow-create").click();
    await expect(page.getByTestId("workflow-page")).toBeVisible({
      timeout: 60_000,
    });
    const id = /\/workflows\/([0-9a-f-]{36})/.exec(page.url())![1]!;
    const workflow = await api.ok<Workflow & { engineSourceId: string | null }>(
      "GET",
      `/${SLUG}/workflows/${id}`,
    );
    expect(workflow.engineSourceId).toBe(spark.id);

    // 3. Personal data is masked before Spark sees it, and the rows come back.
    const customers = await fileTable(api, "customers", "sales");
    // Classified by hand: detectors do not take an address under .test for one.
    await api.ok("PUT", `/${SLUG}/assets/${customers.assetId}/columns/email`, {
      classification: "personal",
    });
    const storagePlaceId = await storagePlace();
    await api.ok("PATCH", `/${SLUG}/workflows/${id}`, {
      revision: workflow.revision,
      ...(storagePlaceId ? { storagePlaceId } : {}),
      inputs: [{ name: "customers", assetId: customers.assetId }],
      outputs: [{ name: "smoke_on_spark" }],
      cells: [
        {
          id: "main",
          type: "code",
          source: [
            'customers = ctx.spark_read("customers")',
            'clear = customers.filter(customers.email.contains("@example.test")).count()',
            'print("clear addresses on Spark:", clear)',
            'ctx.write("smoke_on_spark", ctx.spark.createDataFrame([(customers.count(), clear)], "customers long, clear long"))',
          ].join("\n"),
        },
      ],
    });
    const run = await runWorkflow(api, id, "RUN");
    expect(run.status, JSON.stringify(run.error)).toBe("SUCCESS");
    expect(
      (
        await csv(
          `SELECT customers, clear FROM ${await resultTable("smoke_on_spark")}`,
        )
      )[1],
    ).toBe("40,0");
    // The token the job was given is nowhere in what it printed.
    expect(JSON.stringify(run)).not.toContain(env("SMOKE_SPARK_TOKEN"));
    // Spark only computes: its page leads to the table, and that says where it
    // came from.
    await page.goto(`/${SLUG}/sources/${spark.id}`);
    await page.getByTestId("engine-workflow-results").first().click();
    await page.waitForURL((url) => !url.pathname.includes(spark.id));
    await expect(page.getByText("smoke_on_spark").first()).toBeVisible({
      timeout: 60_000,
    });
    const results = /\/sources\/([0-9a-f-]{36})/.exec(page.url())![1]!;
    expect(results).not.toBe(spark.id);
    await page.goto(`/${SLUG}/sources/${results}?tab=connections`);
    await expect(
      page
        .locator(".react-flow__node")
        .filter({ hasText: "customers" })
        .first(),
    ).toBeVisible({
      timeout: 60_000,
    });

    // 4. In use, so it stays; and its activity says who used it.
    expect(
      (await api.call("DELETE", `/${SLUG}/sources/${spark.id}`)).status,
    ).toBe(409);
    await page.goto(`/${SLUG}/sources/${spark.id}`);
    await expect(page.getByTestId("engine-workflows")).toContainText(
      `On Spark ${RUN}`,
      { timeout: 60_000 },
    );
    const used = await api.ok<{ items: Array<{ operation: string }> }>(
      "GET",
      `/${SLUG}/audit-events?entityType=sources&entityId=${spark.id}`,
    );
    expect(used.items.map((event) => event.operation)).toContain(
      "sources.run-workflow",
    );

    // 5. Somebody who writes workflows but was not given this source: refused.
    const groups = await api.ok<Array<{ id: string; path: string }>>(
      "GET",
      `/${SLUG}/access/groups`,
    );
    const grant = await api.ok<{ id: string }>(
      "POST",
      `/${SLUG}/access/grants`,
      {
        subjectType: "group",
        subjectId: groups.find((g) => g.path === VIEWERS_GROUP)!.id,
        roleKey: "code-author",
      },
    );
    try {
      await expect
        .poll(
          async () =>
            (await viewer.api.call("GET", `/${SLUG}/workflow-engines`)).status,
          {
            timeout: 90_000,
            intervals: [5_000],
          },
        )
        .toBe(200);
      expect(await viewer.api.ok("GET", `/${SLUG}/workflow-engines`)).toEqual(
        [],
      );
      const own = await viewer.api.ok<Workflow>("POST", `/${SLUG}/workflows`, {
        name: `Viewer's ${RUN}`,
      });
      const refused = await viewer.api.call(
        "PATCH",
        `/${SLUG}/workflows/${own.id}`,
        {
          revision: own.revision,
          engineSourceId: spark.id,
        },
      );
      expect(refused.status).toBe(400);
      await viewer.api.ok("DELETE", `/${SLUG}/workflows/${own.id}`);
    } finally {
      await api.ok("DELETE", `/${SLUG}/access/grants/${grant.id}`);
    }
  });

  test("a viewer sees the table locked until their group is given data access to it", async () => {
    const before = await ordersTable(viewer.api);
    expect(before.canQuery).toBe(false);
    const refused = await viewer.api.call<{ code?: string }>(
      "POST",
      `/${SLUG}/query-runs`,
      {
        sql: `SELECT * FROM ${before.sqlName}`,
      },
    );
    expect(refused.status).toBe(403);

    const groups = await admin.api.ok<Array<{ id: string; path: string }>>(
      "GET",
      `/${SLUG}/access/groups`,
    );
    const group = groups.find((g) => g.path === VIEWERS_GROUP)!;
    await admin.api.ok("POST", `/${SLUG}/access/grants`, {
      subjectType: "group",
      subjectId: group.id,
      roleKey: "data-reader",
      scopeType: "asset",
      resourceId: before.assetId,
    });
    await expect
      .poll(async () => (await ordersTable(viewer.api)).canQuery, {
        timeout: 90_000,
        intervals: [5_000],
      })
      .toBe(true);

    // The source's Data tab: its tables beside the editor, and the access
    // just given on one of them in the source's Access and Activity.
    {
      const { page } = admin;
      await page.goto(`/${SLUG}/sources/${sourceId}/?tab=data`);
      const tab = page.getByTestId("source-data-tab");
      await expect(tab).toBeVisible({ timeout: 60_000 });
      await expect(
        tab.getByTestId(`catalog-table-${before.sqlName}`),
      ).toBeVisible();
      await expect(tab.getByTestId("data-access-table")).toContainText(
        VIEWERS_GROUP,
      );
      // Activity is the table's, not the source's.
      await expect(tab.getByTestId("data-activity-tab")).toHaveCount(0);
      await page.goto(`/${SLUG}/assets/${before.assetId}/?tab=data`);
      const tableTab = page.getByTestId("asset-data-tab");
      await expect(tableTab).toBeVisible({ timeout: 60_000 });
      await tableTab.getByTestId("data-activity-tab").click();
      await expect(tableTab.getByTestId("data-access")).toContainText(
        "POST /access/grants",
        {
          timeout: 30_000,
        },
      );
    }

    // A viewer reads the source, never how it is set up.
    const asViewer = await viewer.api.ok<{ config: Record<string, unknown> }>(
      "GET",
      `/${SLUG}/sources/${sourceId}`,
    );
    expect(asViewer.config).toEqual({ type: "LOCAL_FOLDER" });
    const asAdmin = await admin.api.ok<{ config: { required?: unknown } }>(
      "GET",
      `/${SLUG}/sources/${sourceId}`,
    );
    expect(asAdmin.config.required).toBeTruthy();

    const { page } = viewer;
    await page.goto(`/${SLUG}/sources/${sourceId}/edit/`);
    await expect(page.getByTestId("source-edit-no-access")).toBeVisible({
      timeout: 60_000,
    });
    await page.goto(`/${SLUG}/assets/${before.assetId}/?tab=data`);
    await expect(page.getByTestId("asset-data-tab")).toBeVisible();
    await runButton(page).click();
    await expect(page.getByTestId("query-row-count")).toContainText("6", {
      timeout: 5 * 60_000,
    });
    // Reading is not taking out: no export without data.export.
    await expect(page.getByTestId("export-query")).toHaveCount(0);
    const exported = await viewer.api.call<{ code?: string }>(
      "POST",
      `/${SLUG}/query-runs`,
      {
        sql: `SELECT * FROM ${before.sqlName}`,
        format: "xlsx",
      },
    );
    expect(exported.status).toBe(403);
    expect(exported.body.code).toBe("EXPORT_NOT_ALLOWED");
  });

  test("a run does not publish a Data Product until the owner of its table agrees", async () => {
    const { page, api } = admin;
    const storagePlaceId = await storagePlace();
    test.skip(!storagePlaceId, "needs storage (SMOKE_S3_ENDPOINT)");
    // The table belongs to one person, the workflow and the product to another.
    const orders = await ordersTable(api);
    const { actor } = await viewer.api.ok<{ actor: { id: string } }>(
      "GET",
      `/${SLUG}/me`,
    );
    type Governance = {
      roles: Array<{ id: string; role: string }>;
    };
    const governance = await api.ok<Governance>(
      "POST",
      `/${SLUG}/assets/${orders.assetId}/governance/roles`,
      { role: "OWNER", principalRef: actor.id },
    );
    const owner = governance.roles.find(({ role }) => role === "OWNER")!;
    try {
      const made = await api.ok<Workflow>("POST", `/${SLUG}/workflows`, {
        name: `Agreed ${RUN}`,
      });
      await api.ok("PATCH", `/${SLUG}/workflows/${made.id}`, {
        revision: made.revision,
        storagePlaceId,
        inputs: [{ name: "orders", assetId: orders.assetId }],
        outputs: [{ name: "agreed_total" }],
        cells: [
          {
            id: "main",
            type: "code",
            source:
              'ctx.write("agreed_total", ctx.sql("SELECT count(*) AS orders FROM orders"))',
          },
        ],
      });
      const slug = `agreed_${RUN}`.replace(/[^a-z0-9_]/g, "_");
      type Product = {
        id: string;
        outputPorts: Array<{
          id: string;
          isPublished: boolean;
          workflow: { heldBecause: string | null };
        }>;
      };
      const { id } = await api.ok<Product>("POST", `/${SLUG}/data-products`, {
        ...(await productBasics(api)),
        name: `Agreed ${RUN}`,
        slug,
        description: "Published once the owner of the orders agreed.",
        buildKind: "workflow",
        initialPort: {
          portName: "main",
          workflow: {
            workflowId: made.id,
            output: "agreed_total",
            publishOnFirstRun: true,
          },
        },
      });
      const port = async () =>
        (await api.ok<Product>("GET", `/${SLUG}/data-products/${id}`))
          .outputPorts[0]!;

      // 1. The run makes the table; nobody gets it yet, and both are told.
      const run = await runWorkflow(api, made.id, "RUN");
      expect(run.status, JSON.stringify(run.error)).toBe("SUCCESS");
      await expect
        .poll(async () => (await port()).workflow.heldBecause, {
          timeout: 60_000,
        })
        .toContain("have to agree first");
      expect((await port()).isPublished).toBe(false);
      const toldOf = async (who: Api) =>
        JSON.stringify(await who.ok("GET", `/${SLUG}/notifications?limit=50`));
      await expect
        .poll(() => toldOf(api), { timeout: 60_000 })
        .toContain(`products.${slug}.main was not published`);
      await expect
        .poll(() => toldOf(viewer.api), { timeout: 60_000 })
        .toContain(`Agreed ${RUN} asks to use`);
      await page.goto(`/${SLUG}/data-products/${id}`);
      await expect(page.getByTestId("dp-port-held").first()).toBeVisible({
        timeout: 60_000,
      });

      // 2. Trying again changes nothing, and owning a table is no right to
      //    publish somebody else's product.
      const publish = `/${SLUG}/data-products/${id}/output-ports/${(await port()).id}/publish`;
      await api.ok("POST", publish);
      expect((await port()).isPublished).toBe(false);
      expect((await viewer.api.call("POST", publish)).status).toBe(403);

      // 3. The owner agrees on their dashboard.
      await viewer.page.goto(`/${SLUG}/dashboard/`);
      const request = viewer.page.getByTestId(`dp-consent-request-${slug}`);
      await request
        .getByTestId("dp-consent-approve")
        .click({ timeout: 60_000 });
      await viewer.page.getByTestId("dp-consent-approve-confirm").click();
      await expect(
        viewer.page.getByTestId("dp-consent-approve-confirm"),
      ).toBeHidden({ timeout: 60_000 });

      // 4. Now it can be published, and read.
      await page.reload();
      await expect(page.getByTestId("dp-unpublished")).toBeVisible({
        timeout: 60_000,
      });
      await expect(page.getByTestId("dp-port-held")).toHaveCount(0);
      await page.getByTestId("dp-unpublished-publish").click({
        timeout: 60_000,
      });
      await page.getByTestId("dp-publish-version-confirm").click();
      await expect
        .poll(async () => (await port()).isPublished, { timeout: 60_000 })
        .toBe(true);
      expect((await port()).workflow.heldBecause ?? null).toBeNull();
      expect(
        await csv(`SELECT orders FROM ${await resultTable(`${slug}.main`)}`),
      ).toEqual(["orders", "6"]);
    } finally {
      await api.call(
        "DELETE",
        `/${SLUG}/assets/${orders.assetId}/governance/roles/${owner.id}`,
      );
    }
  });

  test("a viewer proposes a Data Product, a data team claims and publishes it, and the viewer queries it", async () => {
    const table = await ordersTable(admin.api);

    // 1. smoke-viewer proposes a product: the orders table on the canvas, no team yet.
    // A product belongs to at least one domain, a glossary term. A publisher
    // starts it; the viewer picks it.
    const domain = await admin.api.ok<{ id: string }>(
      "POST",
      `/${SLUG}/data-products/domains`,
      {
        name: "Smoke",
      },
    );
    const proposal = await viewer.api.ok<{
      id: string;
      lifecycleStatus: string;
      outputPorts: Array<{
        id: string;
        portName: string;
        isPublished: boolean;
      }>;
    }>("POST", `/${SLUG}/data-products`, {
      name: "Orders By Region",
      slug: "orders_by_region",
      domainIds: [domain.id],
      initialPort: {
        portName: "main",
        sqlDefinition: `SELECT order_id, region, amount FROM ${table.sqlName}`,
        spec: {
          tables: [
            {
              id: "t1",
              assetId: table.assetId,
              sqlName: table.sqlName,
              alias: "o",
              x: 60,
              y: 60,
              keep: ["order_id", "region", "amount"],
              filters: [],
            },
          ],
          joins: [],
        },
      },
    });
    expect(proposal.lifecycleStatus).toBe("proposed");
    expect(proposal.outputPorts[0]!.isPublished).toBe(false);

    // 2. smoke-admin finds it under Waiting on you, claims it and publishes it from the builder.
    const { page } = admin;
    await page.goto(`/${SLUG}/dashboard/`);
    await expect(page.getByTestId("waiting-proposals")).toBeVisible({
      timeout: 60_000,
    });
    await page
      .getByTestId("waiting-proposals")
      .getByText("Orders By Region")
      .click();
    await page.getByTestId("dp-claim-btn").click({ timeout: 60_000 });
    await page.getByTestId("dp-claim-confirm").click();
    // The builder opens from the port, on the Output ports tab.
    await page.getByTestId("dp-tab-ports").click({ timeout: 60_000 });
    await page.getByTestId("dp-open-builder-main").click({ timeout: 60_000 });
    await expect(page.getByTestId("edit-data-product")).toBeVisible({
      timeout: 60_000,
    });
    // The canvas is in the Design step, below the details.
    await page
      .getByTestId("visual-schema-workspace")
      .scrollIntoViewIfNeeded({ timeout: 60_000 });
    // Its table is on the canvas (named after it, as the SQL reads it).
    await expect(
      page.locator('[data-testid^="schema-table-node-"]').first(),
    ).toBeVisible({ timeout: 60_000 });
    await page.getByTestId("dp-builder-publish").click();
    await expect
      .poll(
        async () =>
          (
            await admin.api.ok<{
              outputPorts: Array<{ isPublished: boolean }>;
            }>("GET", `/${SLUG}/data-products/${proposal.id}`)
          ).outputPorts[0]!.isPublished,
        { timeout: 60_000 },
      )
      .toBe(true);

    // 3. The team gives the viewers' group access; smoke-viewer queries the port.
    const groups = await admin.api.ok<Array<{ id: string; path: string }>>(
      "GET",
      `/${SLUG}/access/groups`,
    );
    await admin.api.ok("POST", `/${SLUG}/data-products/${proposal.id}/grants`, {
      groupId: groups.find((g) => g.path === VIEWERS_GROUP)!.id,
    });
    const run = await viewer.api.ok<{ id: string }>(
      "POST",
      `/${SLUG}/query-runs`,
      {
        sql: "SELECT order_id, region, amount FROM products.orders_by_region.main",
      },
    );
    const done = await finished(viewer.api, run.id);
    expect(done.status).toBe("SUCCESS");
    expect(done.rowCount).toBe(6);
  });

  test("a request reaches who decides it by email, and the answer who asked; a bell and a switch turn it off", async () => {
    const mailpit = process.env.SMOKE_MAILPIT_URL;
    test.skip(
      !mailpit,
      "needs the dev stack's mail catcher (SMOKE_MAILPIT_URL, set by the seed)",
    );
    type Mail = {
      ID: string;
      Subject: string;
      To: Array<{ Address: string }>;
      Cc: unknown[] | null;
      Bcc: unknown[] | null;
      Text: string;
      HTML: string;
    };
    const inbox = await playwrightRequest.newContext();
    /** The email to one person about this workspace, once it is there. */
    const mailTo = async (user: string, subject: RegExp): Promise<Mail> => {
      let found: Mail | undefined;
      await expect
        .poll(
          async () => {
            const list = (await (
              await inbox.get(`${mailpit}/api/v1/search`, {
                params: { query: `to:${user}@example.test`, limit: 50 },
              })
            ).json()) as { messages: Mail[] };
            for (const { ID, Subject } of list.messages) {
              if (!subject.test(Subject)) continue;
              const mail = (await (
                await inbox.get(`${mailpit}/api/v1/message/${ID}`)
              ).json()) as Mail;
              if (mail.Text.includes(`/${SLUG}/`)) found = mail;
            }
            return Boolean(found);
          },
          { timeout: 90_000, intervals: [2_000] },
        )
        .toBe(true);
      return found!;
    };

    try {
      // 1. The viewer asks for unmasked rows: the admin, who decides, gets an
      //    email of their own.
      const table = await ordersTable(admin.api);
      const groups = await admin.api.ok<Array<{ id: string; path: string }>>(
        "GET",
        `/${SLUG}/access/groups`,
      );
      const request = await viewer.api.ok<{ id: string }>(
        "POST",
        `/${SLUG}/data-access-requests`,
        {
          scopeType: "asset",
          scopeId: table.assetId,
          groupId: groups.find((g) => g.path === VIEWERS_GROUP)!.id,
          roleKey: "data-reader-unmasked",
          reason: `Checking the emails of ${RUN}`,
        },
      );
      const asked = await mailTo(ADMIN.user, /asks to query/);
      expect(asked.To.map((to) => to.Address)).toEqual([
        `${ADMIN.user}@example.test`,
      ]);
      expect([...(asked.Cc ?? []), ...(asked.Bcc ?? [])]).toEqual([]);
      expect(asked.Text).toContain("Hi Smoke,");
      expect(asked.HTML).not.toMatch(/<img[^>]+src="https?:/);

      // 2. Its link opens the request.
      const link = asked.Text.split(/\s+/).find((word) =>
        word.includes(request.id),
      )!;
      expect(link.startsWith("http")).toBe(true);
      const { pathname, search } = new URL(link);
      await admin.page.goto(`${pathname}${search}`);
      await expect(
        admin.page.getByTestId("access-request-row").first(),
      ).toBeVisible({ timeout: 60_000 });
      const waiting = await admin.api.ok<{
        needsActionCount: number;
        notifications: Array<{ needsAction: boolean }>;
      }>("GET", `/${SLUG}/notifications?needsAction=true`);
      expect(waiting.needsActionCount).toBeGreaterThan(0);

      // 3. The answer goes to who asked, by email.
      await admin.api.ok(
        "POST",
        `/${SLUG}/data-access-requests/${request.id}/deny`,
        { note: "Masked rows are enough." },
      );
      await mailTo(VIEWER.user, /.*/);

      // 4. The viewer follows the source with the bell on its page, and
      //    switches its emails off.
      const { page } = viewer;
      await page.goto(`/${SLUG}/sources/${sourceId}`);
      const bell = page.getByTestId("follow-button");
      await expect(bell).toHaveAttribute("data-state", "follow", {
        timeout: 60_000,
      });
      await bell.click();
      await expect(bell).toHaveAttribute("data-state", "following");
      await page.goto(`/${SLUG}/notifications/?tab=preferences`);
      const email = page.getByTestId("notify-email-source_changes");
      await expect(email).toHaveAttribute("data-state", "checked", {
        timeout: 60_000,
      });
      await email.click();
      await expect(email).toHaveAttribute("data-state", "unchecked");
      await page.reload();
      await expect(email).toHaveAttribute("data-state", "unchecked", {
        timeout: 60_000,
      });
    } finally {
      await inbox.dispose();
    }
  });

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

      // The admin makes it public from Settings → Access.
      const { page } = admin;
      await page.goto(`/${SLUG}/settings/?tab=access`);
      await page.getByTestId("public-workspace-switch").click();
      await page.getByTestId("public-workspace-confirm").click();
      await expect(page.getByTestId("public-workspace-switch")).toHaveAttribute(
        "data-state",
        "checked",
      );

      // No session: the directory lists it, with Sign in on top, and it reads.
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
      // Read-only: changing anything, who has access and notifications ask
      // them to sign in.
      const write = await visitor.call("POST", `/${SLUG}/sources`, {
        type: "LOCAL_FOLDER",
        name: "Not allowed",
        config: { type: "LOCAL_FOLDER", required: { path: FOLDER } },
      });
      expect(write.status).toBe(401);
      expect((await visitor.call("GET", `/${SLUG}/access/grants`)).status).toBe(
        401,
      );
      expect((await visitor.call("GET", `/${SLUG}/notifications`)).status).toBe(
        401,
      );
      // Nothing behind the scenes: no activity, no settings (only how dates
      // are shown), no SQL at all, no source configuration.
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
        `/${SLUG}/sources/${sourceId}`,
      );
      expect(read.config).toEqual({ type: "LOCAL_FOLDER" });
      // A public workspace never sends a visitor to sign in by itself, even
      // though pages ask for things closed to them (settings, activity, …).
      await visitorPage.goto(`/${SLUG}/dashboard/`);
      await expect(visitorPage.getByTestId("sign-in")).toBeVisible({
        timeout: 60_000,
      });
      await visitorPage.waitForTimeout(3_000);
      expect(new URL(visitorPage.url()).pathname).toContain(
        `/${SLUG}/dashboard`,
      );
      // SQL shows what it can do, and runs nothing for them.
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
      // Nor is saving SQL, which would pool every visitor's queries together.
      const saved = await visitor.call("POST", `/${SLUG}/saved-queries`, {
        name: "Shared pool",
        sql: "SELECT 1",
      });
      expect(saved.status).toBe(401);

      // Private again: closed to visitors at once.
      await admin.api.ok("PATCH", `/namespaces/${workspaceId}`, {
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
});
