import { expect, test } from "@playwright/test";
import { LINEAGE_PG_HOST, SALES_SOURCE_NAME, SLUG } from "../../helpers/env";
import {
  catalogTable,
  ordersTable,
  queryCsv,
  waitForScan,
  type P0State,
} from "../../helpers/api";

/**
 * Core P0: External PostgreSQL database source, PII detection, cross-source
 * SQL join (PostgreSQL + Local Folder CSV), and column-level lineage canvas.
 *
 * Uses the lightweight `odbc-smoke` PostgreSQL fixture (`sales.customers`,
 * `sales.orders`, views `large_orders` → `vip_customers`, `support_notes`),
 * deployed across All-in-one Docker, Kubernetes preview, OpenShift, and local
 * Skaffold (`SMOKE_LINEAGE_PG_HOST`).
 */
export function registerDatabaseAndJoinFlows(state: P0State): void {
  test("a PostgreSQL source scans with PII findings, cross-source joins with CSV, and traces column lineage", async () => {
    test.skip(
      !LINEAGE_PG_HOST,
      "needs the sales PostgreSQL fixture (SMOKE_LINEAGE_PG_HOST, set by seed.sh)",
    );
    const { page, api } = state.admin;

    // 1. Create and scan external PostgreSQL source with PII detection.
    const source = await api.ok<{ id: string }>("POST", `/${SLUG}/sources`, {
      type: "POSTGRESQL",
      name: SALES_SOURCE_NAME,
      config: {
        type: "POSTGRESQL",
        required: { host: LINEAGE_PG_HOST, port: 5432 },
        masked: { username: "admin", password: "admin" },
        optional: {
          scope: { database: "warehouse" },
          connection: { connect_timeout_seconds: 30 },
        },
        sampling: { strategy: "ALL", rows_per_page: 50 },
        detectors: [{ type: "PII", enabled: true }],
      },
    });
    state.salesSourceId = source.id;
    await api.ok("POST", `/${SLUG}/sources/${source.id}/runs`);
    await waitForScan(api, source.id);

    // PII detector should report findings (e.g. IBANs in sales.customers).
    await expect
      .poll(
        async () =>
          (
            await api.ok<{ total: number }>(
              "GET",
              `/${SLUG}/findings/stats?sourceId=${source.id}`,
            )
          ).total,
        { timeout: 2 * 60_000, intervals: [5_000] },
      )
      .toBeGreaterThanOrEqual(1);

    // 2. Cross-source SQL join: PostgreSQL sales.customers + Local Folder orders.csv.
    const orders = await ordersTable(api);
    const customers = await catalogTable(api, "customers", "sales");
    const joined = await queryCsv(
      state.admin,
      `SELECT o.order_id, c.name, o.region, o.amount ` +
        `FROM ${orders.sqlName} o ` +
        `JOIN ${customers.sqlName} c ON c.id = o.order_id ` +
        `ORDER BY o.order_id`,
    );
    expect(joined).toHaveLength(7); // header + 6 orders
    expect(joined[1]).toMatch(/^1,Customer 1,north,120\.50?$/);
    expect(joined[6]).toMatch(/^6,Customer 6,west,64(\.0+)?$/);

    // 3. Column-to-column lineage on the Explore canvas:
    //    orders.total → large_orders.total → SUM → vip_customers.spend.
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

    await page.goto(`/${SLUG}/assets/${id("large_orders")}`);
    await page.getByTestId("asset-connections-tab").click();
    await expect(table("large_orders")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("explore-columns-auto")).toHaveAttribute(
      "aria-checked",
      "true",
    );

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

    // Isolate the traced path: customers feeds large_orders, but not its total.
    await page.getByTestId("explore-column-isolate").click();
    await expect(table("customers")).toHaveCount(0);
    await expect(table("orders")).toBeVisible();
  });
}
