import { execFileSync } from "node:child_process";

import {
  expect,
  request as playwrightRequest,
  test,
  type APIRequestContext,
  type Browser,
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
  if (!value) throw new Error(`${name} is not set; run scripts/smoke/seed.sh first`);
  return value;
};

const BASE_URL = env("BASE_URL", "http://localhost:3000").replace(/\/$/, "");
const ADMIN = { user: env("SMOKE_ADMIN_USER"), password: env("SMOKE_ADMIN_PASSWORD") };
const VIEWER = { user: env("SMOKE_VIEWER_USER"), password: env("SMOKE_VIEWER_PASSWORD") };
const VIEWERS_GROUP = env("SMOKE_VIEWERS_GROUP", "/smoke-viewers");
const FOLDER = env("SMOKE_FOLDER", "/mnt/corpora/smoke");

// `docker run …` of an image with psql, where the SQL gateway has a public
// address: the command the app shows for it is then run as it is.
const PSQL = process.env.SMOKE_PSQL;

const RUN = process.env.SMOKE_RUN || Date.now().toString(36);
const AFTER_RESTART = process.env.SMOKE_AFTER_RESTART === "1";
const WORKSPACE_NAME = `Smoke ${RUN}`;
const SLUG = `smoke-${RUN}`;
const SOURCE_NAME = `Smoke folder ${RUN}`;

/** Calls the API through the web app, signed in by the page's cookies. */
class Api {
  constructor(private readonly request: APIRequestContext) {}

  async call<T = unknown>(
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
    path: string,
    body?: unknown,
  ): Promise<{ status: number; body: T }> {
    const response = await this.request.fetch(`${BASE_URL}/api${path}`, {
      method,
      // Signed-in writes must come from the app's own origin.
      headers: { Origin: BASE_URL, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      data: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    let parsed: unknown = text;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      // Not JSON: keep the text for the failure message.
    }
    return { status: response.status(), body: parsed as T };
  }

  async ok<T = unknown>(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<T> {
    const result = await this.call<T>(method, path, body);
    expect(result.status, `${method} ${path}: ${JSON.stringify(result.body)}`).toBeLessThan(300);
    return result.body;
  }
}

async function signIn(page: Page, who: { user: string; password: string }): Promise<void> {
  // Straight to sign-in: with a public tenant "/" opens for visitors instead.
  await page.goto("/auth/login/?returnTo=%2F");
  // The identity server asks for the username first (organizations), then the password.
  await page.locator("#username").fill(who.user);
  const password = page.locator("#password");
  if (!(await password.isVisible())) await page.locator("#kc-login").click();
  await password.fill(who.password);
  await page.locator("#kc-login").click();
  await expect(
    page.locator('[data-testid="workspace-directory"], [data-testid="workspace-empty-state"]').first(),
  ).toBeVisible({ timeout: 60_000 });
}

async function signedIn(browser: Browser, who: { user: string; password: string }) {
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
    .locator('[data-testid="workspace-create"], [data-testid="workspace-create-first"]')
    .first()
    .click();
  const dialog = page.getByTestId("workspace-create-dialog");
  await dialog.getByTestId("workspace-create-name").fill(name);
  // Every workspace is owned by a group; the admin's is /admins.
  await dialog.getByTestId("workspace-create-owner").click();
  await page.getByTestId("workspace-create-owner-/admins").click();
  await dialog.getByTestId("workspace-create-submit").click();
  await expect(dialog).toBeHidden({ timeout: 120_000 });

  const workspaces = await api.ok<Array<{ id: string; slug: string }>>("GET", "/namespaces");
  const created = workspaces.find((ws) => ws.slug === slug);
  expect(created, `workspace ${slug} in ${JSON.stringify(workspaces.map((w) => w.slug))}`).toBeTruthy();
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
    if (workspaceId && process.env.SMOKE_KEEP_WORKSPACE !== "1") {
      await admin.api.call("DELETE", `/namespaces/${workspaceId}`);
    }
    await viewer?.context.close();
    await admin?.context.close();
  });

  test("after a restart the workspace and its findings are still there @after-restart", async () => {
    test.skip(!AFTER_RESTART, "runs once the deployment restarted (SMOKE_AFTER_RESTART=1)");
    const workspaces = await admin.api.ok<Array<{ id: string; slug: string }>>("GET", "/namespaces");
    const kept = workspaces.find((ws) => ws.slug === SLUG);
    expect(kept, `workspace ${SLUG} after the restart`).toBeTruthy();
    workspaceId = kept!.id;
    await expect
      .poll(
        async () => (await admin.api.ok<{ total: number }>("GET", `/${SLUG}/findings/stats`)).total,
        { timeout: 2 * 60_000, intervals: [5_000] },
      )
      .toBeGreaterThanOrEqual(1);
    await admin.page.goto(`/${SLUG}/sources`);
    await expect(admin.page.getByText(SOURCE_NAME, { exact: true }).first()).toBeVisible();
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
        async () => (await api.ok<{ runnerStatus?: string }>("GET", `/${SLUG}/sources/${sourceId}`)).runnerStatus,
        { timeout: 12 * 60_000, intervals: [5_000] },
      )
      .toMatch(/^(COMPLETED|FAILED|ERROR|CANCELLED)$/);
    const finished = await api.ok<{ runnerStatus?: string }>("GET", `/${SLUG}/sources/${sourceId}`);
    expect(finished.runnerStatus).toBe("COMPLETED");

    const assets = await api.ok<{ total: number }>("GET", `/${SLUG}/sources/${sourceId}/assets`);
    expect(assets.total).toBeGreaterThanOrEqual(1);
    await expect
      .poll(
        async () =>
          (await api.ok<{ total: number }>("GET", `/${SLUG}/findings/stats?sourceId=${sourceId}`)).total,
        { timeout: 2 * 60_000, intervals: [5_000] },
      )
      .toBeGreaterThanOrEqual(1);

    await page.goto(`/${SLUG}/sources`);
    await expect(page.getByText(SOURCE_NAME, { exact: true }).first()).toBeVisible();

    // "First scan complete" went to the workspace's owning group, which the
    // admin is in (notifications go to groups).
    await expect
      .poll(
        async () =>
          (
            await api.ok<{ notifications: Array<{ type: string; sourceId?: string | null }> }>(
              "GET",
              `/${SLUG}/notifications`,
            )
          ).notifications.some((n) => n.type === "SOURCE" && n.sourceId === sourceId),
        { timeout: 60_000, intervals: [5_000] },
      )
      .toBe(true);
  });

  test("column lineage of a scanned database reads column to column on the canvas", async () => {
    const host = process.env.SMOKE_LINEAGE_PG_HOST;
    test.skip(!host, "needs the dev stack's sales database (SMOKE_LINEAGE_PG_HOST, set by the seed)");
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
        async () => (await api.ok<{ runnerStatus?: string }>("GET", `/${SLUG}/sources/${source.id}`)).runnerStatus,
        { timeout: 12 * 60_000, intervals: [5_000] },
      )
      .toBe("COMPLETED");
    const assets = await api.ok<{ items: Array<{ id: string; name: string }> }>(
      "GET",
      `/${SLUG}/sources/${source.id}/assets`,
    );
    const id = (name: string) => assets.items.find((a) => a.name.endsWith(`.sales.${name}`))?.id ?? "";
    const table = (name: string) => page.locator(`[data-testid="explore-table"][data-asset-id="${id(name)}"]`);

    // The view's Connections tab: its tables drawn with their columns.
    await page.goto(`/${SLUG}/assets/${id("large_orders")}`);
    await page.getByTestId("asset-connections-tab").click();
    await expect(table("large_orders")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("explore-columns-auto")).toHaveAttribute("aria-pressed", "true");

    // total: copied from orders.total, summed into vip_customers.spend.
    await table("large_orders").getByTestId("explore-col-total").click();
    await expect(table("orders").getByTestId("explore-col-total")).toHaveClass(/cb-col-path/);
    await expect(table("vip_customers").getByTestId("explore-col-spend")).toHaveClass(/cb-col-path/);
    await expect(page.getByTestId("explore-trace-downstream")).toContainText("SUM");

    // The path alone: customers feeds large_orders, but not its total.
    await page.getByTestId("explore-column-isolate").click();
    await expect(table("customers")).toHaveCount(0);
    await expect(table("orders")).toBeVisible();
  });

  test("a viewer sees the workspace only once given access, and only reads", async ({ browser }) => {
    viewer = await signedIn(browser, VIEWER);
    const before = await viewer.api.ok<Array<{ slug: string }>>("GET", "/namespaces");
    expect(before.map((ws) => ws.slug)).not.toContain(SLUG);
    expect((await viewer.api.call("GET", `/${SLUG}/sources`)).status).toBe(404);

    const groups = await admin.api.ok<Array<{ id: string; path: string }>>("GET", `/${SLUG}/access/groups`);
    const group = groups.find((g) => g.path === VIEWERS_GROUP);
    expect(group, `group ${VIEWERS_GROUP} in ${JSON.stringify(groups.map((g) => g.path))}`).toBeTruthy();
    await admin.api.ok("POST", `/${SLUG}/access/grants`, {
      subjectType: "group",
      subjectId: group!.id,
      roleKey: "viewer",
    });

    await expect
      .poll(async () => (await viewer.api.ok<Array<{ slug: string }>>("GET", "/namespaces")).map((ws) => ws.slug), {
        timeout: 90_000,
        intervals: [5_000],
      })
      .toContain(SLUG);
    await viewer.page.goto("/");
    await expect(viewer.page.getByTestId(`workspace-card-${SLUG}`)).toBeVisible();
    expect((await viewer.api.call("GET", `/${SLUG}/sources/${sourceId}`)).status).toBe(200);
    const write = await viewer.api.call("POST", `/${SLUG}/sources`, {
      type: "LOCAL_FOLDER",
      name: "Not allowed",
      config: { type: "LOCAL_FOLDER", required: { path: FOLDER } },
    });
    expect(write.status).toBe(403);
  });

  // ── SQL over tables (docs/prd/DQ-data-query.md) ─────────────────────────
  // The scan made the fixture's orders.csv a table asset.
  type CatalogTable = { assetId: string; name: string; sqlName: string; canQuery: boolean };
  type QueryRun = { id: string; status: string; rowCount: number | null; error: { code: string } | null };
  const fileTable = async (api: Api, file: string) => {
    const catalog = await api.ok<{ sources: Array<{ tables: CatalogTable[] }> }>(
      "GET",
      `/${SLUG}/data-query/catalog`,
    );
    const table = catalog.sources.flatMap((s) => s.tables).find((t) => t.name === file);
    expect(table, `${file} in the SQL catalog`).toBeTruthy();
    return table!;
  };
  const ordersTable = (api: Api) => fileTable(api, "orders.csv");
  const finished = async (api: Api, id: string) => {
    await expect
      .poll(async () => (await api.ok<QueryRun>("GET", `/${SLUG}/query-runs/${id}`)).status, {
        timeout: 5 * 60_000,
        intervals: [2_000],
      })
      .toMatch(/^(SUCCESS|ERROR|TIMEOUT|CANCELLED)$/);
    return api.ok<QueryRun>("GET", `/${SLUG}/query-runs/${id}`);
  };

  test("the admin queries the table straight away and exports it", async () => {
    const { page, api } = admin;
    const table = await ordersTable(api);
    expect(table.canQuery).toBe(true);
    const sql = `SELECT region, sum(amount) AS total FROM ${table.sqlName} GROUP BY region ORDER BY region`;
    await page.goto(`/${SLUG}/query/?sql=${encodeURIComponent(sql)}`);
    await page.getByTestId("run-query").click();
    // north, south, west
    await expect(page.getByTestId("query-row-count")).toContainText("3", { timeout: 5 * 60_000 });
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
    const file = await page.request.fetch(`${BASE_URL}/api/${SLUG}/query-runs/${run.id}/result`);
    expect(file.headers()["content-type"]).toContain("text/csv");
    expect((await file.text()).split("\n")[0]).toBe("order_id,region,amount,placed_on");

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
    const file = await page.request.fetch(`${BASE_URL}/api/${SLUG}/query-runs/${run.id}/result`);
    const rows = (await file.text()).trim().split(/\r?\n/);
    expect(rows).toHaveLength(4);
    expect(rows[1]).toBe("January,north,20.5");
    expect(rows[3]).toMatch(/^February,/);
  });

  test("the source catalogue says what can be queried", async () => {
    const { page } = admin;
    await page.goto(`/${SLUG}/sources/new`);
    const mark = (type: string) => page.getByTestId(`source-query-${type}`);
    await expect(mark("ORACLE")).toHaveAttribute("data-queryable", "true", { timeout: 60_000 });
    await expect(mark("JIRA")).toHaveAttribute("data-queryable", "false");
  });

  test("psql connects with the command the app shows", async () => {
    test.skip(!PSQL, "SMOKE_PSQL is not set");
    const { page, api } = admin;
    const table = await ordersTable(api);
    const endpoint = await api.ok<{ directTls: boolean; caCertificate: string | null }>(
      "GET",
      `/${SLUG}/data-connections/endpoint`,
    );
    await api.ok("PUT", `/${SLUG}/assets/${table.assetId}/data-connections/exposure`, { open: true });
    const { password } = await api.ok<{ password: string }>("POST", `/${SLUG}/data-connections`, {
      name: "Smoke psql",
      expiresInDays: 1,
    });

    await page.goto(`/${SLUG}/query/`);
    await page.getByTestId("connect-tool").click();
    const details = page.getByTestId("sql-connect-details");
    const command = await details.getByRole("tabpanel").locator("code").innerText();
    await expect(details.getByTestId("sql-direct-tls")).toHaveCount(endpoint.directTls ? 1 : 0);
    await page.keyboard.press("Escape");

    const run = (sql: string) => {
      const tokens = [...PSQL!.trim().matchAll(/'([^']*)'|"([^"]*)"|(\S+)/g)].map(
        (m) => m[1] ?? m[2] ?? m[3]!,
      );
      const [program, ...args] = tokens;
      const script = `printf %s "$CA" > classifyre-sql-ca.crt; ${command} -v ON_ERROR_STOP=1 -Atc "$SQL"`;
      const env = { ...process.env, PGPASSWORD: password, CA: endpoint.caCertificate ?? "", SQL: sql };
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

  test("a viewer sees the table locked until their group is given data access to it", async () => {
    const before = await ordersTable(viewer.api);
    expect(before.canQuery).toBe(false);
    const refused = await viewer.api.call<{ code?: string }>("POST", `/${SLUG}/query-runs`, {
      sql: `SELECT * FROM ${before.sqlName}`,
    });
    expect(refused.status).toBe(403);

    const groups = await admin.api.ok<Array<{ id: string; path: string }>>("GET", `/${SLUG}/access/groups`);
    const group = groups.find((g) => g.path === VIEWERS_GROUP)!;
    await admin.api.ok("POST", `/${SLUG}/access/grants`, {
      subjectType: "group",
      subjectId: group.id,
      roleKey: "data-reader",
      scopeType: "asset",
      resourceId: before.assetId,
    });
    await expect
      .poll(async () => (await ordersTable(viewer.api)).canQuery, { timeout: 90_000, intervals: [5_000] })
      .toBe(true);

    // The source's Data tab: its tables beside the editor, and the access
    // just given on one of them in the source's Access and Activity.
    {
      const { page } = admin;
      await page.goto(`/${SLUG}/sources/${sourceId}/?tab=data`);
      const tab = page.getByTestId("source-data-tab");
      await expect(tab).toBeVisible({ timeout: 60_000 });
      await expect(tab.getByTestId(`catalog-table-${before.sqlName}`)).toBeVisible();
      await expect(tab.getByTestId("data-access-table")).toContainText(VIEWERS_GROUP);
      // Activity is the table's, not the source's.
      await expect(tab.getByTestId("data-activity-tab")).toHaveCount(0);
      await page.goto(`/${SLUG}/assets/${before.assetId}/?tab=data`);
      const tableTab = page.getByTestId("asset-data-tab");
      await expect(tableTab).toBeVisible({ timeout: 60_000 });
      await tableTab.getByTestId("data-activity-tab").click();
      await expect(tableTab.getByTestId("data-access")).toContainText("POST /access/grants", {
        timeout: 30_000,
      });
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
    await expect(page.getByTestId("source-edit-no-access")).toBeVisible({ timeout: 60_000 });
    await page.goto(`/${SLUG}/assets/${before.assetId}/?tab=data`);
    await expect(page.getByTestId("asset-data-tab")).toBeVisible();
    await page.getByTestId("run-query").click();
    await expect(page.getByTestId("query-row-count")).toContainText("6", { timeout: 5 * 60_000 });
    // Reading is not taking out: no export without data.export.
    await expect(page.getByTestId("export-query")).toHaveCount(0);
    const exported = await viewer.api.call<{ code?: string }>("POST", `/${SLUG}/query-runs`, {
      sql: `SELECT * FROM ${before.sqlName}`,
      format: "xlsx",
    });
    expect(exported.status).toBe(403);
    expect(exported.body.code).toBe("EXPORT_NOT_ALLOWED");
  });

  test("a viewer proposes a Data Product, a data team claims and publishes it, and the viewer queries it", async () => {
    const table = await ordersTable(admin.api);

    // 1. smoke-viewer proposes a product: the orders table on the canvas, no team yet.
    // A product belongs to at least one domain, a glossary term. A publisher
    // starts it; the viewer picks it.
    const domain = await admin.api.ok<{ id: string }>("POST", `/${SLUG}/data-products/domains`, {
      name: "Smoke",
    });
    const proposal = await viewer.api.ok<{
      id: string;
      lifecycleStatus: string;
      outputPorts: Array<{ id: string; portName: string; isPublished: boolean }>;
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
    await expect(page.getByTestId("waiting-proposals")).toBeVisible({ timeout: 60_000 });
    await page.getByTestId("waiting-proposals").getByText("Orders By Region").click();
    await page.getByTestId("dp-claim-btn").click({ timeout: 60_000 });
    await page.getByTestId("dp-claim-confirm").click();
    // The builder opens from the port, on the Output ports tab.
    await page.getByTestId("dp-tab-ports").click({ timeout: 60_000 });
    await page.getByTestId("dp-open-builder-main").click({ timeout: 60_000 });
    await expect(page.getByTestId("edit-data-product")).toBeVisible({ timeout: 60_000 });
    // The canvas is in the Design step, below the details.
    await page.getByTestId("visual-schema-workspace").scrollIntoViewIfNeeded({ timeout: 60_000 });
    // Its table is on the canvas (named after it, as the SQL reads it).
    await expect(page.locator('[data-testid^="schema-table-node-"]').first()).toBeVisible({ timeout: 60_000 });
    await page.getByTestId("dp-builder-publish").click();
    await expect
      .poll(
        async () =>
          (
            await admin.api.ok<{ outputPorts: Array<{ isPublished: boolean }> }>(
              "GET",
              `/${SLUG}/data-products/${proposal.id}`,
            )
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
    const run = await viewer.api.ok<{ id: string }>("POST", `/${SLUG}/query-runs`, {
      sql: "SELECT order_id, region, amount FROM products.orders_by_region.main",
    });
    const done = await finished(viewer.api, run.id);
    expect(done.status).toBe("SUCCESS");
    expect(done.rowCount).toBe(6);
  });

  test("a public workspace is read-only for visitors, and closes again when made private", async ({
    browser,
  }) => {
    const visitorContext = await browser.newContext();
    const visitor = new Api(visitorContext.request);
    try {
      expect((await visitor.call("GET", `/${SLUG}/sources`)).status, "private: sign in").toBe(401);

      // The admin makes it public from Settings → Access.
      const { page } = admin;
      await page.goto(`/${SLUG}/settings/?tab=access`);
      await page.getByTestId("public-workspace-switch").click();
      await page.getByTestId("public-workspace-confirm").click();
      await expect(page.getByTestId("public-workspace-switch")).toHaveAttribute("data-state", "checked");

      // No session: the directory lists it, with Sign in on top, and it reads.
      const visitorPage = await visitorContext.newPage();
      await visitorPage.goto("/");
      await expect(visitorPage.getByTestId("sign-in")).toBeVisible();
      await expect(visitorPage.getByTestId(`workspace-card-${SLUG}`)).toBeVisible();
      const listed = (await visitor.ok<Array<{ slug: string }>>("GET", "/namespaces")).map((ws) => ws.slug);
      expect(listed).toContain(SLUG);
      expect((await visitor.call("GET", `/${SLUG}/sources`)).status).toBe(200);
      expect((await visitor.call("GET", `/${SLUG}/findings/stats`)).status).toBe(200);
      // Read-only: changing anything, who has access and notifications ask
      // them to sign in.
      const write = await visitor.call("POST", `/${SLUG}/sources`, {
        type: "LOCAL_FOLDER",
        name: "Not allowed",
        config: { type: "LOCAL_FOLDER", required: { path: FOLDER } },
      });
      expect(write.status).toBe(401);
      expect((await visitor.call("GET", `/${SLUG}/access/grants`)).status).toBe(401);
      expect((await visitor.call("GET", `/${SLUG}/notifications`)).status).toBe(401);
      // Nothing behind the scenes: no activity, no settings (only how dates
      // are shown), no SQL at all, no source configuration.
      expect((await visitor.call("GET", `/${SLUG}/audit-events`)).status).toBe(401);
      expect((await visitor.call("GET", `/${SLUG}/instance-settings`)).status).toBe(401);
      expect((await visitor.call("GET", `/${SLUG}/instance-settings/display`)).status).toBe(200);
      expect((await visitor.call("GET", `/${SLUG}/data-query/catalog`)).status).toBe(401);
      const read = await visitor.ok<{ config: Record<string, unknown> }>(
        "GET",
        `/${SLUG}/sources/${sourceId}`,
      );
      expect(read.config).toEqual({ type: "LOCAL_FOLDER" });
      // A public workspace never sends a visitor to sign in by itself, even
      // though pages ask for things closed to them (settings, activity, …).
      await visitorPage.goto(`/${SLUG}/dashboard/`);
      await expect(visitorPage.getByTestId("sign-in")).toBeVisible({ timeout: 60_000 });
      await visitorPage.waitForTimeout(3_000);
      expect(new URL(visitorPage.url()).pathname).toContain(`/${SLUG}/dashboard`);
      // SQL shows what it can do, and runs nothing for them.
      await visitorPage.goto(`/${SLUG}/query/`);
      await expect(visitorPage.getByTestId("query-teaser")).toBeVisible({ timeout: 60_000 });
      await expect(visitorPage.getByTestId("run-query")).toBeDisabled();
      await expect(visitorPage.getByTestId("query-teaser-sign-in")).toBeVisible();
      await visitorPage.goto(`/${SLUG}/settings/`);
      await expect(visitorPage.getByTestId("settings-no-access")).toBeVisible();
      // Nor is saving SQL, which would pool every visitor's queries together.
      const saved = await visitor.call("POST", `/${SLUG}/saved-queries`, {
        name: "Shared pool",
        sql: "SELECT 1",
      });
      expect(saved.status).toBe(401);

      // Private again: closed to visitors at once.
      await admin.api.ok("PATCH", `/namespaces/${workspaceId}`, { public: false });
      expect((await visitor.call("GET", `/${SLUG}/sources`)).status).toBe(401);
      expect(
        (await visitor.ok<Array<{ slug: string }>>("GET", "/namespaces")).map((ws) => ws.slug),
      ).not.toContain(SLUG);
    } finally {
      await visitorContext.close();
    }
  });
});
