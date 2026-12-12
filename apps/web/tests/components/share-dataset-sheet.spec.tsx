import * as React from "react";
import { expect, test } from "@playwright/experimental-ct-react";
import { ShareDatasetHarness } from "./fixtures/share-dataset-harness";

test("what you typed stays when the data request refreshes behind the form", async ({
  mount,
  page,
}) => {
  await page.route(/\/(shared-datasets|access)\//, (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "[]" }),
  );
  await mount(<ShareDatasetHarness />);
  const domain = page.getByTestId("share-domain");
  const name = page.getByTestId("share-name");
  await expect(name).toHaveValue("orders_by_region");

  await domain.fill("sales");
  await name.fill("big_orders");
  await page.getByTestId("refresh").dispatchEvent("click");
  await page.waitForTimeout(300);
  await expect(domain).toHaveValue("sales");
  await expect(name).toHaveValue("big_orders");

  // Opened again, the form starts from the request's own values.
  await page.keyboard.press("Escape");
  await expect(name).toHaveCount(0);
  await page.getByTestId("reopen").dispatchEvent("click");
  await expect(name).toHaveValue("orders_by_region");
  await expect(domain).toHaveValue("");
});
