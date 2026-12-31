import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";
import { BASE_URL, PSQL, SLUG, TARGET, VIEWERS_GROUP } from "../../helpers/env";
import {
  catalogTable,
  ordersTable,
  queryCsv,
  runButton,
  waitForQuery,
  type P0State,
  type QueryRun,
} from "../../helpers/api";

/**
 * Core P0: SQL queries, Excel multi-sheet join, exports, column masking
 * enforcement on governed reads, per-table data grants, and SQL gateway (`psql`).
 */
export function registerQueryMaskingAndGatewayFlows(state: P0State): void {
  test("the admin queries orders.csv, exports Excel/CSV, and file reads are blocked", async () => {
    const { page, api } = state.admin;
    const table = await ordersTable(api);
    expect(table.canQuery).toBe(true);

    const sql = `SELECT region, sum(amount) AS total FROM ${table.sqlName} GROUP BY region ORDER BY region`;
    await page.goto(`/${SLUG}/query/?sql=${encodeURIComponent(sql)}`);
    await runButton(page).click();
    await expect(page.getByTestId("query-row-count")).toContainText("3", {
      timeout: 5 * 60_000,
    });
    await expect(page.getByTestId("query-results")).toContainText("north");

    // "Connect a tool" stays visible (SQL connections are on by default).
    await expect(page.getByTestId("connect-tool")).toBeVisible();
    await page.waitForTimeout(1_000);
    await expect(page.getByTestId("connect-tool")).toBeVisible();
    await page.getByTestId("connect-tool").click();
    await expect(page.getByTestId("connect-tool-dialog")).toBeVisible();
    if (TARGET === "docker") {
      await expect(page.getByTestId("sql-endpoint-notice")).toHaveCount(0);
    }
    await page.keyboard.press("Escape");

    // Export as Excel from the browser UI.
    const download = page.waitForEvent("download", { timeout: 5 * 60_000 });
    await page.getByTestId("export-query").click();
    await page.getByTestId("export-xlsx").click();
    expect((await download).suggestedFilename()).toMatch(/\.xlsx$/);

    // Export as CSV through the API.
    const run = await api.ok<QueryRun>("POST", `/${SLUG}/query-runs`, {
      sql: `SELECT * FROM ${table.sqlName} ORDER BY order_id`,
      format: "csv",
    });
    expect((await waitForQuery(api, run.id)).rowCount).toBe(6);
    const file = await page.request.fetch(
      `${BASE_URL}/api/${SLUG}/query-runs/${run.id}/result`,
    );
    expect(file.headers()["content-type"]).toContain("text/csv");
    expect((await file.text()).split("\n")[0]).toBe(
      "order_id,region,amount,placed_on",
    );

    // Only SELECT over catalogued tables; local file functions are refused.
    const refused = await api.ok<QueryRun>("POST", `/${SLUG}/query-runs`, {
      sql: "SELECT * FROM read_csv('/etc/passwd')",
    });
    expect(refused.error?.code).toBe("function_not_allowed");
  });

  test("the admin joins an Excel workbook with orders.csv", async () => {
    const { api } = state.admin;
    const orders = await ordersTable(api);
    const returns = await catalogTable(api, "returns.xlsx");
    expect(returns.canQuery).toBe(true);

    // Both sheets form one table; the title row above January's header is skipped.
    const rows = await queryCsv(
      state.admin,
      `SELECT r.sheet, o.region, r.refund FROM ${returns.sqlName} r ` +
        `JOIN ${orders.sqlName} o ON o.order_id = r.order_id ORDER BY r.order_id`,
    );
    expect(rows).toHaveLength(4);
    expect(rows[1]).toBe("January,north,20.5");
    expect(rows[3]).toMatch(/^February,/);
  });

  test("a viewer sees the table locked until granted data-reader, sees masked columns, and cannot export", async () => {
    const viewer = state.viewer!;
    const before = await ordersTable(viewer.api);
    expect(before.canQuery).toBe(false);

    const refused = await viewer.api.call<{ code?: string }>(
      "POST",
      `/${SLUG}/query-runs`,
      { sql: `SELECT * FROM ${before.sqlName}` },
    );
    expect(refused.status).toBe(403);

    const groups = await state.admin.api.ok<
      Array<{ id: string; path: string }>
    >("GET", `/${SLUG}/access/groups`);
    const group = groups.find((g) => g.path === VIEWERS_GROUP)!;

    await state.admin.api.ok("POST", `/${SLUG}/access/grants`, {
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

    // Column masking P0: classify `region` as personal -> viewer sees masked
    // values (`****`) in SQL queries while admin still reads clear values.
    await state.admin.api.ok(
      "PUT",
      `/${SLUG}/assets/${before.assetId}/columns/region`,
      { classification: "personal" },
    );
    try {
      const adminRows = await queryCsv(
        state.admin,
        `SELECT order_id, region FROM ${before.sqlName} ORDER BY order_id`,
      );
      expect(adminRows[1]).toBe("1,north");

      // Viewer runs a standard JSON query (data-reader cannot export CSV).
      const viewerRun = await viewer.api.ok<QueryRun>(
        "POST",
        `/${SLUG}/query-runs`,
        {
          sql: `SELECT order_id, region FROM ${before.sqlName} ORDER BY order_id`,
        },
      );
      const viewerDone = await waitForQuery(viewer.api, viewerRun.id);
      expect(viewerDone.status, JSON.stringify(viewerDone.error)).toBe(
        "SUCCESS",
      );
      const viewerResult = await viewer.api.ok<{
        rows?: unknown[][];
        columns?: Array<{ name: string }>;
      }>("GET", `/${SLUG}/query-runs/${viewerRun.id}/result`);
      const serialized = JSON.stringify(viewerResult);
      expect(serialized).not.toContain("north");
      expect(serialized).not.toContain("south");
      expect(serialized).not.toContain("west");
      expect(serialized).toContain("****");
    } finally {
      await state.admin.api.ok(
        "PUT",
        `/${SLUG}/assets/${before.assetId}/columns/region`,
        { classification: null },
      );
    }

    // Source Data tab & Asset Data tab checks (data-testid only).
    {
      const { page } = state.admin;
      await page.goto(`/${SLUG}/sources/${state.sourceId}/?tab=data`);
      const tab = page.getByTestId("source-data-tab");
      await expect(tab).toBeVisible({ timeout: 60_000 });
      await expect(
        tab.getByTestId(`catalog-table-${before.sqlName}`),
      ).toBeVisible();
      await expect(tab.getByTestId("data-access-table")).toContainText(
        VIEWERS_GROUP,
      );
      await expect(tab.getByTestId("data-activity-tab")).toHaveCount(0);

      await page.goto(`/${SLUG}/assets/${before.assetId}/?tab=data`);
      const tableTab = page.getByTestId("asset-data-tab");
      await expect(tableTab).toBeVisible({ timeout: 60_000 });
      await tableTab.getByTestId("data-activity-tab").click();
      await expect(tableTab.getByTestId("data-access")).toContainText(
        "POST /access/grants",
        { timeout: 30_000 },
      );
    }

    // A viewer reads the source metadata, never its credentials/config.
    const asViewer = await viewer.api.ok<{ config: Record<string, unknown> }>(
      "GET",
      `/${SLUG}/sources/${state.sourceId}`,
    );
    expect(asViewer.config).toEqual({ type: "LOCAL_FOLDER" });
    const asAdmin = await state.admin.api.ok<{
      config: { required?: unknown };
    }>("GET", `/${SLUG}/sources/${state.sourceId}`);
    expect(asAdmin.config.required).toBeTruthy();

    const { page } = viewer;
    await page.goto(`/${SLUG}/sources/${state.sourceId}/edit/`);
    await expect(page.getByTestId("source-edit-no-access")).toBeVisible({
      timeout: 60_000,
    });

    await page.goto(`/${SLUG}/assets/${before.assetId}/?tab=data`);
    await expect(page.getByTestId("asset-data-tab")).toBeVisible();
    await runButton(page).click();
    await expect(page.getByTestId("query-row-count")).toContainText("6", {
      timeout: 5 * 60_000,
    });

    // Data reader cannot export without data.export permission.
    await expect(page.getByTestId("export-query")).toHaveCount(0);
    const exported = await viewer.api.call<{ code?: string }>(
      "POST",
      `/${SLUG}/query-runs`,
      { sql: `SELECT * FROM ${before.sqlName}`, format: "xlsx" },
    );
    expect(exported.status).toBe(403);
    expect(exported.body.code).toBe("EXPORT_NOT_ALLOWED");
  });

  test("the source catalogue marks which connectors can be queried", async () => {
    const { page } = state.admin;
    await page.goto(`/${SLUG}/sources/new`);
    const mark = (type: string) => page.getByTestId(`source-query-${type}`);
    await expect(mark("ORACLE")).toHaveAttribute("data-queryable", "true", {
      timeout: 60_000,
    });
    await expect(mark("JIRA")).toHaveAttribute("data-queryable", "false");
  });

  test("psql connects through the SQL gateway with the command the app shows", async () => {
    test.skip(!PSQL, "SMOKE_PSQL is not set");
    const { page, api } = state.admin;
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
      { name: "Smoke psql", expiresInDays: 1 },
    );

    await page.goto(`/${SLUG}/query/`);
    await page.getByTestId("connect-tool").click();
    const details = page.getByTestId("sql-connect-details");
    const command = await details
      .getByTestId("sql-connect-psql-command")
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

    // Over a SQL connection the table is "<source>.<schema>".<table>.
    const [source, schema, relation] = table.sqlName.split(".");
    const name = run(
      `SELECT format('%I.%I', table_schema, table_name) FROM information_schema.tables WHERE table_schema = '${source}.${schema}' AND table_name = '${relation}'`,
    );
    expect(run(`SELECT count(*) FROM ${name}`)).toBe("6");
  });
}
