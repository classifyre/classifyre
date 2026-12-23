import { expect, test } from "@playwright/experimental-ct-react";
import type { Locator, Page } from "@playwright/test";
import { tableFromArrays, tableToIPC } from "apache-arrow";
import { ResultTableHarness } from "./fixtures/result-table-harness";

const RUN = {
  id: "run-1",
  status: "SUCCESS",
  rowCount: 2,
  masks: [],
  rowFilters: [],
  scans: [],
};

/**
 * Adding the first table moves the canvas to fit it, so a right-click during
 * the move can miss the row: click again until its menu is open.
 */
async function openRowMenu(page: Page, row: Locator) {
  await expect(async () => {
    // Closes the canvas's own menu, if the click before landed on that.
    await page.keyboard.press("Escape");
    await row.click({ button: "right", timeout: 2_000 });
    await expect(page.getByRole("menuitem", { name: "Link to" })).toBeVisible({ timeout: 1_000 });
  }).toPass();
}

test.describe("the result table", () => {
  test("is always there and cannot be deleted", async ({ mount, page }) => {
    const component = await mount(<ResultTableHarness />);
    const result = component.getByTestId("vs-result");
    await expect(result).toBeVisible();
    await expect(result).toHaveAttribute("data-mode", "promise");
    await expect(component.getByTestId("vs-result-empty")).toBeVisible();
    await result.click();
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Delete");
    await expect(result).toBeVisible();
  });

  test("adds pasted columns, then links them when a table comes in", async ({
    mount,
    page,
  }) => {
    const component = await mount(<ResultTableHarness />);
    const add = component.getByTestId("vs-result-add");
    await add.click();
    await page.evaluate(() => {
      const data = new DataTransfer();
      data.setData("text/plain", "region, deal_count\nrevenue");
      document.activeElement!.dispatchEvent(
        new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }),
      );
    });
    for (const name of ["region", "deal_count", "revenue"]) {
      await expect(component.getByTestId(`vs-result-row-${name}`)).toHaveAttribute(
        "data-state",
        "none",
      );
    }
    await component.getByTestId("add-table-shop.crm.deals").click();
    const region = component.getByTestId("vs-result-row-region");
    await expect(region).toHaveAttribute("data-state", "column");
    await expect(region).toContainText("d.region");
    await expect(component.getByTestId("vs-result-row-revenue")).toHaveAttribute(
      "data-state",
      "none",
    );
    await expect(component.getByTestId("harness-sql")).toContainText("d.region");
    await expect(component.getByTestId("harness-sql")).not.toContainText("stage");
  });

  test("calculates a count and groups by the rest", async ({ mount, page }) => {
    const component = await mount(<ResultTableHarness />);
    await component.getByTestId("vs-result-add").fill("region");
    await page.keyboard.press("Enter");
    await component.getByTestId("vs-result-add").fill("deal_count");
    await page.keyboard.press("Enter");
    await component.getByTestId("add-table-shop.crm.deals").click();
    await openRowMenu(page, component.getByTestId("vs-result-row-deal_count"));
    await page.getByRole("menuitem", { name: "Calculate" }).hover();
    await page.getByRole("menuitem", { name: "Count rows" }).click();
    await expect(component.getByTestId("vs-result-row-deal_count")).toHaveAttribute(
      "data-state",
      "aggregate",
    );
    await expect(component.getByTestId("vs-result-grouped")).toContainText("region");
    await expect(component.getByTestId("harness-sql")).toContainText(
      "count(*) AS deal_count",
    );
  });

  test("refuses a duplicate name and keeps what was typed", async ({ mount, page }) => {
    const component = await mount(<ResultTableHarness />);
    const add = component.getByTestId("vs-result-add");
    await add.fill("region");
    await page.keyboard.press("Enter");
    await add.fill("Region");
    await page.keyboard.press("Enter");
    await expect(component.getByTestId("vs-result-add-error")).toContainText("Region");
    await expect(add).toHaveValue("Region");
    await expect(component.locator("[data-testid^='vs-result-row-']")).toHaveCount(1);
  });

  test("fills from the data when nothing was asked for", async ({ mount }) => {
    const component = await mount(<ResultTableHarness mode="sketch" />);
    await component.getByTestId("add-table-shop.crm.deals").click();
    await expect(component.locator("[data-testid^='vs-result-row-']")).toHaveCount(4);
    await component.getByTestId("col-check-d-stage").click();
    await expect(component.locator("[data-testid^='vs-result-row-']")).toHaveCount(3);
    await expect(component.getByTestId("vs-result")).toHaveAttribute("data-mode", "sketch");
  });

  test("links a column dragged onto a row", async ({ mount, page }) => {
    const component = await mount(<ResultTableHarness />);
    await component.getByTestId("vs-result-add").fill("area");
    await page.keyboard.press("Enter");
    await component.getByTestId("add-table-shop.crm.deals").click();
    await openRowMenu(page, component.getByTestId("vs-result-row-area"));
    await page.getByRole("menuitem", { name: "Link to" }).hover();
    await page.getByRole("menuitem", { name: "d.region" }).click();
    await expect(component.getByTestId("vs-result-row-area")).toHaveAttribute(
      "data-state",
      "column",
    );
    await expect(component.getByTestId("harness-sql")).toContainText("d.region AS area");
  });

  test("asks the chat for what is missing", async ({ mount, page }) => {
    const component = await mount(<ResultTableHarness fillWithAi />);
    await expect(component.getByTestId("vs-result-fill-ai")).toHaveCount(0);
    await component.getByTestId("vs-result-add").fill("margin_pct");
    await page.keyboard.press("Enter");
    await component.getByTestId("vs-result-fill-ai").click();
    await expect(component.getByTestId("harness-asked-ai")).toHaveText("1");
  });

  test("describes a column", async ({ mount, page }) => {
    const component = await mount(<ResultTableHarness />);
    await component.getByTestId("vs-result-add").fill("region");
    await page.keyboard.press("Enter");
    await component.getByTestId("vs-result-row-region").click();
    const panel = component.getByTestId("vs-result-column-panel");
    await expect(panel).toBeVisible();
    await panel.getByTestId("vs-result-col-description").fill("Sales region of the deal");
    await panel.getByTestId("vs-result-col-description").blur();
    await expect(component.getByTestId("vs-result-row-region")).toContainText(
      "Sales region of the deal",
    );
  });

  test("sets an expected type and shows a mismatch", async ({ mount, page }) => {
    const component = await mount(<ResultTableHarness />);
    await component.getByTestId("vs-result-add").fill("region");
    await page.keyboard.press("Enter");
    await component.getByTestId("add-table-shop.crm.deals").click();
    await component.getByTestId("vs-result-row-region").click();
    await component.getByTestId("vs-result-col-type").click();
    await page.getByRole("option", { name: "Whole number" }).click();
    await expect(component.getByTestId("vs-result-row-region")).toHaveAttribute(
      "data-mismatch",
      "true",
    );
  });

  test("writes a formula", async ({ mount, page }) => {
    const component = await mount(<ResultTableHarness />);
    await component.getByTestId("vs-result-add").fill("vat");
    await page.keyboard.press("Enter");
    await component.getByTestId("add-table-shop.crm.deals").click();
    await openRowMenu(page, component.getByTestId("vs-result-row-vat"));
    await page.getByRole("menuitem", { name: "Calculate" }).hover();
    await page.getByRole("menuitem", { name: "Formula…" }).click();
    const dialog = page.getByTestId("vs-result-formula");
    await expect(dialog).toBeVisible();
    const editor = dialog.locator(".monaco-editor").first();
    await expect(editor).toBeVisible({ timeout: 15_000 });
    await editor.click();
    await page.keyboard.type("d.amount_eur * 0.2");
    await dialog.getByRole("button", { name: "Save" }).click();
    const row = component.getByTestId("vs-result-row-vat");
    await expect(row).toHaveAttribute("data-state", "formula");
    await expect(row).toContainText("formula");
    await expect(component.getByTestId("harness-sql")).toContainText("d.amount_eur * 0.2 AS vat");
  });

  test("previews the result", async ({ mount, page }) => {
    const started: string[] = [];
    const arrow = Buffer.from(
      tableToIPC(tableFromArrays({ region: ["EU", "US"] }), "stream"),
    );
    await page.route("**/query-runs**", async (route) => {
      const url = new URL(route.request().url());
      const now = new Date().toISOString();
      if (url.pathname.endsWith("/query-runs") && route.request().method() === "POST") {
        const body = route.request().postDataJSON() as { sql: string };
        started.push(body.sql);
        return route.fulfill({
          json: { ...RUN, sql: body.sql, createdAt: now },
        });
      }
      if (url.pathname.endsWith("/query-runs/run-1/result")) {
        return route.fulfill({
          status: 200,
          contentType: "application/vnd.apache.arrow.stream",
          body: arrow,
        });
      }
      return route.fulfill({
        json: { ...RUN, sql: started.at(-1), createdAt: now },
      });
    });

    const component = await mount(<ResultTableHarness />);
    await component.getByTestId("vs-result-add").fill("region");
    await page.keyboard.press("Enter");
    await component.getByTestId("add-table-shop.crm.deals").click();
    await component.getByTestId("vs-result-preview").click();
    const dock = component.getByTestId("vs-preview-dock");
    await expect(dock).toBeVisible();
    await expect(dock.getByText("EU")).toBeVisible();
    await expect(dock.getByText("US")).toBeVisible();
    expect(started).toHaveLength(1);
    expect(started[0]).toContain(") AS preview LIMIT 20");
    await expect(component.getByTestId("vs-preview-stale")).toHaveCount(0);

    await component.getByTestId("vs-result-add").fill("stage");
    await page.keyboard.press("Enter");
    await openRowMenu(page, component.getByTestId("vs-result-row-stage"));
    await page.getByRole("menuitem", { name: "Link to" }).hover();
    await page.getByRole("menuitem", { name: "d.stage" }).click();
    await expect(component.getByTestId("vs-preview-stale")).toBeVisible();
    expect(started).toHaveLength(1);
  });
});
