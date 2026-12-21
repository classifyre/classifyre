import * as React from "react";
import { expect, test } from "@playwright/experimental-ct-react";
import { FloatingPanelHarness } from "./fixtures/floating-panel-harness";

const saved = async (page: import("@playwright/test").Page) =>
  JSON.parse(
    (await page.getByTestId("saved-rect").textContent()) ?? "{}",
  ) as { x: number; y: number; width: number; height: number };

test("drags by its grip, resizes from its corner, and hands back where it ended", async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await mount(
    <FloatingPanelHarness start={{ x: 100, y: 100, width: 400, height: 400 }} />,
  );
  const grip = page.getByTestId("panel-grip");
  const box = (await grip.boundingBox())!;
  await page.mouse.move(box.x + 40, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + 240, box.y + 60, { steps: 4 });
  await page.mouse.up();
  expect(await saved(page)).toMatchObject({ x: 300, y: 150, width: 400 });

  const corner = (await page.getByTestId("panel-resize").boundingBox())!;
  await page.mouse.move(corner.x + 8, corner.y + 8);
  await page.mouse.down();
  await page.mouse.move(corner.x + 108, corner.y + 58, { steps: 4 });
  await page.mouse.up();
  expect(await saved(page)).toMatchObject({ width: 500, height: 450 });
});

test("stays inside the window and moves with the arrow keys", async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 1000, height: 700 });
  // Left far outside: it comes back in.
  await mount(
    <FloatingPanelHarness start={{ x: 5000, y: -300, width: 400, height: 400 }} />,
  );
  const panel = (await page.getByTestId("panel").boundingBox())!;
  expect(panel.x + panel.width).toBeLessThanOrEqual(1000);
  expect(panel.y).toBeGreaterThanOrEqual(0);

  await page.getByRole("button", { name: "Move the panel" }).focus();
  await page.keyboard.press("ArrowLeft");
  const after = await saved(page);
  expect(after.x).toBe(Math.round(panel.x) - 24);
  await page.keyboard.press("Shift+ArrowDown");
  expect((await saved(page)).height).toBe(424);
});
