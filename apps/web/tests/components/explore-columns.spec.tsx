import { expect, test } from "@playwright/experimental-ct-react";
import { ExploreColumnsHarness } from "./fixtures/explore-columns-harness";

type Page = Parameters<Parameters<typeof test>[2]>[0]["page"];

const table = (page: Page, id: string) => page.locator(`[data-testid="explore-table"][data-asset-id="${id}"]`);
const row = (page: Page, id: string, column: string) => table(page, id).getByTestId(`explore-col-${column}`);

test("Explore draws tables as cards and lineage column to column", async ({ mount, page }) => {
  await mount(<ExploreColumnsHarness />);

  // The lineage band's tables are cards; the sideways duplicate stays a bubble.
  await expect(page.getByTestId("explore-table")).toHaveCount(4);
  await expect(page.getByTestId("explore-asset")).toHaveCount(1);
  // Five column lines; the table-level lineage lines they replace are gone.
  await expect(page.locator(".react-flow__edge-explore-column")).toHaveCount(5);
  await expect(page.locator(".react-flow__edge-explore")).toHaveCount(1);

  // Folded: the lineage columns and keys; the rest wait under "+N more".
  await expect(row(page, "orders", "placed_on")).toHaveCount(0);
  await table(page, "orders").getByTestId("explore-table-more").click();
  await expect(row(page, "orders", "placed_on")).toBeVisible();

  // A column whose lineage leaves the canvas is marked.
  await expect(row(page, "vip", "spend").getByTestId("explore-col-continues")).toBeVisible();

  // Clicking a column lights its whole path, both ways.
  await row(page, "large", "total").click();
  await expect(page.getByTestId("h-selection")).toContainText('"column":"total"');
  await expect(row(page, "large", "total")).toHaveClass(/cb-col-origin/);
  await expect(row(page, "orders", "total")).toHaveClass(/cb-col-path/);
  await expect(row(page, "vip", "spend")).toHaveClass(/cb-col-path/);
  await expect(row(page, "large", "name")).toHaveClass(/cb-col-dim/);

  // Path only: the tables off it leave the canvas.
  await page.getByTestId("h-isolate").click();
  await expect(table(page, "customers")).toHaveCount(0);
  await expect(page.getByTestId("explore-table")).toHaveCount(3);
  await expect(page.getByTestId("explore-asset")).toHaveCount(0);
  // Only the path's own lines: orders.total → large.total → vip.spend.
  await expect(page.locator(".react-flow__edge-explore-column")).toHaveCount(2);

  // Clicking the selected column again clears it.
  await page.getByTestId("h-isolate").click();
  await row(page, "large", "total").click();
  await expect(page.getByTestId("h-selection")).toHaveText("none");
});

test("Columns only keeps what column lines connect, and off goes back to bubbles", async ({ mount, page }) => {
  await mount(<ExploreColumnsHarness />);
  await page.getByTestId("h-only").click();
  await expect(page.getByTestId("explore-asset")).toHaveCount(0);
  await expect(page.getByTestId("explore-table")).toHaveCount(4);

  await page.getByTestId("h-only").click();
  await page.getByTestId("h-columns").click();
  await expect(page.getByTestId("explore-table")).toHaveCount(0);
  await expect(page.getByTestId("explore-asset")).toHaveCount(5);
  await expect(page.locator(".react-flow__edge-explore-column")).toHaveCount(0);
});
