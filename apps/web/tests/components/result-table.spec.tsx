import { expect, test } from "@playwright/experimental-ct-react";
import { ResultTableHarness } from "./fixtures/result-table-harness";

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
    await component.getByTestId("vs-result-row-deal_count").click({ button: "right" });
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
    await component.getByTestId("vs-result-row-area").click({ button: "right" });
    await page.getByRole("menuitem", { name: "Link to" }).hover();
    await page.getByRole("menuitem", { name: "d.region" }).click();
    await expect(component.getByTestId("vs-result-row-area")).toHaveAttribute(
      "data-state",
      "column",
    );
    await expect(component.getByTestId("harness-sql")).toContainText("d.region AS area");
  });

  test("asks the assistant for what is missing", async ({ mount, page }) => {
    const component = await mount(<ResultTableHarness fillWithAi />);
    await expect(component.getByTestId("vs-result-fill-ai")).toHaveCount(0);
    await component.getByTestId("vs-result-add").fill("margin_pct");
    await page.keyboard.press("Enter");
    await component.getByTestId("vs-result-fill-ai").click();
    await expect(component.getByTestId("harness-asked-ai")).toHaveText("1");
  });
});
