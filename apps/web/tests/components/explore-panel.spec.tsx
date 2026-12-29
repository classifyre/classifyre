import { expect, test } from "@playwright/experimental-ct-react";
import { ExplorePanelHarness } from "./fixtures/explore-panel-harness";

test("an asset's page comes first and opens in a new tab, a case last", async ({ mount, page }) => {
  await mount(<ExplorePanelHarness />);
  const actions = page.getByTestId("explore-asset-actions").locator("a, button");

  // Nothing picked: the asset the canvas starts from, with nowhere to go into.
  await expect(page.getByRole("heading", { name: "marts.revenue" })).toBeVisible();
  await expect(actions).toHaveText(["Open asset", "Add to an incident"]);

  await page.getByRole("button", { name: "pick orders" }).click();
  await expect(actions).toHaveText(["Open asset", "Explore from here", "Add as a starting point", "Add to an incident"]);
  await expect(actions.first()).toHaveAttribute("target", "_blank");
  await expect(actions.first()).toHaveAttribute("href", /\/assets\/orders$/);
  await actions.last().click();
  await expect(page.getByTestId("h-did")).toHaveText("case orders");
});

test("on an asset's or a source's page a neighbour is dived into", async ({ mount, page }) => {
  await mount(<ExplorePanelHarness dive />);
  await page.getByRole("button", { name: "pick orders" }).click();
  await expect(page.getByTestId("explore-asset-actions").locator("a, button")).toHaveText(["Open asset", "Dive in", "Add to an incident"]);
});

test("the legend lights a kind and lets it go; an empty one cannot be lit", async ({ mount, page }) => {
  await mount(<ExplorePanelHarness />);
  await page.getByTestId("legend-lineage").click();
  await expect(page.getByTestId("h-lit")).toHaveText("lineage");
  await page.getByTestId("legend-lineage").click();
  await expect(page.getByTestId("h-lit")).toHaveText("none");
  await expect(page.getByTestId("legend-links")).toBeDisabled();
});
