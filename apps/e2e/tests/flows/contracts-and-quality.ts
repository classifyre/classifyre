import { expect, test } from "@playwright/test";
import { SLUG } from "../../helpers/env";
import { ordersTable, type P0State } from "../../helpers/api";

/**
 * Core P0: Data Quality rules and Open Data Contract Standard (ODCS v3.2).
 *
 * Verifies the main path on a real table asset (`orders.csv`):
 * 1. Create a whole-table library quality rule (`nullValues == 0` on `order_id`).
 * 2. Wait for automatic evaluation and assert passing status + quality score.
 * 3. Verify Governance UI renders quality step, score, rule, and contract card.
 * 4. Export the ODCS v3.2 JSON contract, validate schema & rule contents, and
 *    round-trip import it cleanly back onto the asset.
 */
export function registerContractsAndQualityFlows(state: P0State): void {
  test("a table asset evaluates a quality rule and round-trips its ODCS v3.2 data contract", async () => {
    const { page, api } = state.admin;
    const orders = await ordersTable(api);

    // 1. Add a whole-table library quality rule (triggers immediate evaluation).
    await api.ok("POST", `/${SLUG}/assets/${orders.assetId}/quality/rules`, {
      name: "Order IDs must not be null",
      columnName: "order_id",
      dimension: "completeness",
      type: "library",
      metric: "nullValues",
      unit: "rows",
      operator: "mustBe",
      threshold: 0,
      severity: "HIGH",
      enabled: true,
    });

    type AssetQuality = {
      score: number | null;
      measuring: boolean;
      failing: number;
      rules: Array<{
        key: string;
        name: string;
        latest: {
          passed: boolean;
          measuredValue: number | null;
          error: string | null;
        } | null;
      }>;
    };

    // 2. Poll until the background whole-table query finishes measuring.
    let quality!: AssetQuality;
    await expect
      .poll(
        async () => {
          quality = await api.ok<AssetQuality>(
            "GET",
            `/${SLUG}/assets/${orders.assetId}/quality`,
          );
          return {
            measuring: quality.measuring,
            hasLatest: Boolean(quality.rules[0]?.latest),
            passed: quality.rules[0]?.latest?.passed ?? false,
            measuredValue: quality.rules[0]?.latest?.measuredValue ?? -1,
            score: quality.score,
          };
        },
        { timeout: 5 * 60_000, intervals: [3_000] },
      )
      .toMatchObject({
        measuring: false,
        hasLatest: true,
        passed: true,
        measuredValue: 0,
        score: 100,
      });
    expect(quality.failing).toBe(0);

    // 3. Governance UI shows quality score, rule, and ODCS contract card.
    await page.goto(`/${SLUG}/assets/${orders.assetId}/?tab=governance`);
    await expect(page.getByTestId("governance-steps")).toBeVisible({
      timeout: 60_000,
    });
    await page.getByTestId("governance-step-quality").click();
    await expect(page.getByTestId("quality-step")).toBeVisible({
      timeout: 60_000,
    });
    await expect(page.getByTestId("quality-score")).toContainText("100");
    await expect(page.getByTestId("quality-rule").first()).toBeVisible();
    await expect(page.getByTestId("contract-card")).toBeVisible();

    // 4. Export ODCS v3.2 JSON contract and assert schema + quality rule.
    const exported = await api.ok<{
      apiVersion: string;
      kind: string;
      schema?: Array<{
        properties?: Array<{
          name: string;
          quality?: Array<{ metric?: string; description?: string }>;
        }>;
        quality?: Array<{ metric?: string; description?: string }>;
      }>;
    }>("GET", `/${SLUG}/assets/${orders.assetId}/contract?format=json`);

    expect(exported.apiVersion).toBe("v3.2.0");
    expect(exported.kind).toBe("DataContract");
    const properties = exported.schema?.[0]?.properties ?? [];
    expect(properties.map((p) => p.name)).toEqual(
      expect.arrayContaining(["order_id", "amount"]),
    );
    const orderIdProp = properties.find((p) => p.name === "order_id");
    expect(orderIdProp?.quality?.length ?? 0).toBeGreaterThanOrEqual(1);

    // 5. Round-trip import the contract back onto the asset.
    const imported = await api.ok<{
      applied?: { columns?: number; rules?: number };
    }>("PUT", `/${SLUG}/assets/${orders.assetId}/contract`, {
      contract: JSON.stringify(exported),
    });
    expect(imported.applied?.rules).toBeGreaterThanOrEqual(1);
  });
}
