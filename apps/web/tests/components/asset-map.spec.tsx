import { expect, test } from "@playwright/experimental-ct-react";
import { AssetMapHarness, MapOverlayHarness } from "./fixtures/asset-map-harness";

type Page = Parameters<Parameters<typeof test>[2]>[0]["page"];

const card = (page: Page, key: string) => page.locator(`[data-testid="map-card"][data-key="${key}"]`);

async function wheelOver(page: Page, key: string, deltaY: number) {
  const box = (await card(page, key).boundingBox())!;
  await page.mouse.move(box.x + box.width / 3, box.y + box.height / 2);
  for (let i = 0; i < 16; i++) await page.mouse.wheel(0, deltaY);
}

test("a level shows a card each with its counts, and a double click opens one", async ({ mount, page }) => {
  await mount(<AssetMapHarness />);
  await expect(page.getByTestId("map-card")).toHaveCount(2);
  await expect(card(page, "s:shop")).toContainText("9 assets");
  await expect(page.getByTestId("discover-map")).toContainText("1,234");

  await card(page, "s:shop").dblclick();
  await expect(card(page, "raw")).toBeVisible();
  // Named by its own name, the 500 without a card of their own in one.
  await expect(card(page, "a")).toContainText("twin_a");
  await expect(card(page, "a")).not.toContainText("shop.marts");
  await page.getByTestId("map-more").click();
  await expect(page.getByTestId("h-more")).toHaveText("1");

  // The path leads back.
  await page.getByTestId("map-trail").getByRole("button", { name: "All sources" }).click();
  await expect(card(page, "s:shop")).toBeVisible();
});

test("zooming into a card opens it and zooming out goes back, a level a gesture", async ({ mount, page }) => {
  await mount(<AssetMapHarness />);
  await expect(card(page, "s:shop")).toBeVisible();
  // A gesture counts once the level has stood still for a moment.
  await page.waitForTimeout(600);
  await wheelOver(page, "s:shop", -240);
  await expect(card(page, "raw")).toBeVisible();
  await page.waitForTimeout(600);
  // What was left of the gesture opened nothing further.
  await expect(page.getByTestId("h-entered")).toHaveText("s:shop");

  await wheelOver(page, "raw", 240);
  await expect(card(page, "s:shop")).toBeVisible();
});

test("cards with the same links share a frame, and a click lights one card's own path", async ({ mount, page }) => {
  await mount(<AssetMapHarness />);
  await card(page, "s:shop").dblclick();
  await expect(page.getByTestId("map-frame")).toHaveCount(1);
  await expect(page.getByTestId("map-frame")).toContainText("4 assets with the same links");
  // raw to the frame, the frame to Reports, apart to Reports: not nine lines.
  await expect(page.locator(".react-flow__edge")).toHaveCount(3);

  await card(page, "b").click({ position: { x: 30, y: 30 } });
  await expect(card(page, "b")).toHaveAttribute("data-state", "selected");
  await expect(card(page, "raw")).toHaveAttribute("data-state", "lit");
  await expect(card(page, "s:reports")).toHaveAttribute("data-state", "lit");
  await expect(card(page, "a")).toHaveAttribute("data-state", "dim");
  await expect(card(page, "apart")).toHaveAttribute("data-state", "dim");

  await card(page, "b").click({ position: { x: 30, y: 30 } });
  await expect(card(page, "a")).toHaveAttribute("data-state", "plain");
});

test("the glossary colours cards, and its legend lights the ones with a term", async ({ mount, page }) => {
  await mount(<MapOverlayHarness by="glossary" />);
  await expect(card(page, "a")).toContainText("order · invoice");
  await expect(card(page, "a").getByTestId("map-strip").locator("span")).toHaveCount(2);
  await expect(card(page, "b").getByTestId("map-strip")).toHaveCount(0);

  const order = page.getByTestId("legend-entry").filter({ hasText: "Order" });
  await order.click();
  await expect(card(page, "raw")).toHaveAttribute("data-state", "lit");
  await expect(card(page, "a")).toHaveAttribute("data-state", "lit");
  await expect(card(page, "b")).toHaveAttribute("data-state", "dim");
  await expect(card(page, "a").getByTestId("map-strip").locator("span")).toHaveCount(1);
  await order.click();
  await expect(card(page, "b")).toHaveAttribute("data-state", "plain");

  await page.getByRole("button", { name: "Show only Invoice" }).click();
  await expect(page.getByTestId("h-filter")).toHaveText("invoice");
});

test("with duplicates on, a click lights the cards that hold the other copy", async ({ mount, page }) => {
  await mount(<MapOverlayHarness by="duplicates" />);
  await expect(page.getByTestId("map-legend")).toContainText("2 of 507 assets have a duplicate");
  await card(page, "a").click({ position: { x: 30, y: 30 } });
  await expect(card(page, "a")).toHaveAttribute("data-state", "selected");
  await expect(card(page, "apart")).toHaveAttribute("data-state", "lit");
  // Its lineage stays out of it.
  await expect(card(page, "raw")).toHaveAttribute("data-state", "dim");
  // Without a duplicate, a card shows its lineage as ever.
  await card(page, "b").click({ position: { x: 30, y: 30 } });
  await expect(card(page, "raw")).toHaveAttribute("data-state", "lit");
});

test("Data Products colour the cards they are made of", async ({ mount, page }) => {
  await mount(<MapOverlayHarness by="products" />);
  await expect(card(page, "a")).toContainText("p1");
  await expect(card(page, "raw").getByTestId("map-strip").locator("span")).toHaveCount(1);
  await page.getByTestId("legend-entry").click();
  await expect(card(page, "raw")).toHaveAttribute("data-state", "lit");
  await expect(card(page, "b")).toHaveAttribute("data-state", "dim");
});
