import * as React from "react";
import { expect, test } from "@playwright/experimental-ct-react";
import { DataProductStorefrontHarness } from "./fixtures/data-product-pages-harness";
import { DOMAINS, json, product, TEAM } from "./fixtures/data-products";

const summary = (
  name: string,
  reads: number,
  previous: number,
  createdAt: string,
) =>
  product(
    {},
    {
      id: `dp-${name}`,
      slug: name.toLowerCase(),
      name,
      lifecycleStatus: "active",
      createdAt,
      usage: {
        days: 30,
        reads,
        previous,
        readers: 3,
        perDay: Array.from({ length: 30 }, (_, day) => (day < reads ? 1 : 0)),
      },
    },
  );

test("cards show how much each product is read and sort by it", async ({
  mount,
  page,
}) => {
  await page.route(/\/data-products(\/|$|\?)/, (route) =>
    route.fulfill(
      route.request().url().includes("/options")
        ? json({
            canPublish: true,
            canPropose: true,
            viaRole: true,
            groups: [TEAM],
            domains: DOMAINS,
            canCreateDomain: true,
            editableProducts: [],
          })
        : json([
            summary("Churn", 0, 4, "2026-12-03T00:00:00Z"),
            summary("Alerts", 12, 1, "2026-12-01T00:00:00Z"),
            summary("Revenue", 25, 24, "2026-12-02T00:00:00Z"),
          ]),
    ),
  );
  await mount(<DataProductStorefrontHarness />);
  // The list is the default; the cards are one click away.
  await expect(page.getByTestId("dp-table")).toBeVisible();
  await page.getByTestId("dp-view-grid").click();

  const cards = page
    .getByTestId("dp-card-grid")
    .locator('[data-testid^="dp-card-"]');
  const order = () =>
    cards.evaluateAll((list) =>
      list.map((card) => card.getAttribute("data-testid")),
    );
  await expect(cards).toHaveCount(3);
  expect(await order()).toEqual([
    "dp-card-revenue",
    "dp-card-alerts",
    "dp-card-churn",
  ]);
  await expect(page.getByTestId("dp-card-revenue")).toContainText("25");
  await expect(
    page.getByTestId("dp-card-revenue").locator('[role="img"]'),
  ).toHaveAttribute("aria-label", "25 reads in 30 days, 24 in the days before");
  await expect(page.getByTestId("dp-card-churn")).toContainText(
    "No reads in the last 30 days",
  );
  // The charts over the list are gone.
  await expect(page.getByTestId("dp-health-rail")).toHaveCount(0);

  await page.getByTestId("dp-sort").click();
  await page.getByRole("option", { name: "Rising" }).click();
  expect((await order())[0]).toBe("dp-card-alerts");
  await page.getByTestId("dp-sort").click();
  await page.getByRole("option", { name: "Newest" }).click();
  expect((await order())[0]).toBe("dp-card-churn");
});

test("the list sorts by its columns, and the strip counts what the filters leave", async ({
  mount,
  page,
}) => {
  await page.route(/\/data-products(\/|$|\?)/, (route) =>
    route.fulfill(
      route.request().url().includes("/options")
        ? json({
            canPublish: true,
            canPropose: true,
            viaRole: true,
            groups: [TEAM],
            domains: DOMAINS,
            canCreateDomain: true,
            editableProducts: [],
          })
        : json([
            summary("Churn", 0, 4, "2026-12-03T00:00:00Z"),
            summary("Alerts", 12, 1, "2026-12-01T00:00:00Z"),
            summary("Revenue", 25, 24, "2026-12-02T00:00:00Z"),
          ]),
    ),
  );
  await mount(<DataProductStorefrontHarness />);

  const rows = page.getByTestId("dp-table").locator('[data-testid^="dp-row-"]');
  const order = () =>
    rows.evaluateAll((list) =>
      list.map((row) => row.getAttribute("data-testid")),
    );
  await expect(rows).toHaveCount(3);
  expect(await order()).toEqual([
    "dp-row-revenue",
    "dp-row-alerts",
    "dp-row-churn",
  ]);

  await page.getByTestId("dp-sort-name").click();
  expect(await order()).toEqual([
    "dp-row-alerts",
    "dp-row-churn",
    "dp-row-revenue",
  ]);
  await page.getByTestId("dp-sort-name").click();
  expect(await order()).toEqual([
    "dp-row-revenue",
    "dp-row-churn",
    "dp-row-alerts",
  ]);

  await expect(page.getByTestId("dp-summary-products")).toContainText("3");
  await expect(page.getByTestId("dp-summary-reads")).toContainText("37");
  await expect(page.getByTestId("dp-summary-reads")).toContainText("+28%");
});

test("the list is filtered by several domains at once", async ({
  mount,
  page,
}) => {
  const asked: string[] = [];
  await page.route(/\/data-products(\/|$|\?)/, (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/options")) {
      return route.fulfill(
        json({
          canPublish: true,
          canPropose: true,
          viaRole: true,
          groups: [TEAM],
          domains: DOMAINS,
          canCreateDomain: true,
          editableProducts: [],
        }),
      );
    }
    asked.push(url.searchParams.get("domain") ?? "");
    return route.fulfill(json([]));
  });
  await mount(<DataProductStorefrontHarness />);
  await page.getByTestId("dp-filter-domain").click();
  await page.getByRole("option", { name: "Finance" }).click();
  await page.getByRole("option", { name: "Sales" }).click();
  await expect.poll(() => asked.at(-1)).toBe("finance,sales");
});
