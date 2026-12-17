import * as React from "react";
import { expect, test } from "@playwright/experimental-ct-react";
import { DataProductDetailHarness } from "./fixtures/data-product-pages-harness";
import {
  CATALOG,
  consent,
  input,
  json,
  livePort,
  product,
} from "./fixtures/data-products";
import { signedInAs } from "./fixtures/signed-in";

type CtPage = Parameters<Parameters<typeof test>[2]>[0]["page"];

const ORDERS = input(
  "a-orders",
  "shop.public.orders",
  consent("auto_approved", "group_role"),
);
const MAIN = livePort({ inputs: [ORDERS] });
const DRAFT = livePort({
  id: "port-2",
  portName: "by_month",
  displayName: "By month",
  sqlName: "products.revenue.by_month",
  backingAssetId: null,
  isPublished: false,
  runtimeStatus: "draft",
  sqlDefinition: null,
  draft: {
    spec: { v: 2, tables: [], joins: [] },
    sql: "SELECT month, amount FROM shop.public.orders",
    sqlEdited: true,
    version: 1,
    inputs: [ORDERS],
  },
});
const REGIONS = livePort({
  id: "port-3",
  portName: "regions",
  displayName: "Regions",
  sqlName: "products.revenue.regions",
  backingAssetId: "a-regions",
  inputs: [],
});

/** Answers every call; the resources asked for in the audit log are kept. */
async function mockApi(page: CtPage, grants: object[] = []) {
  const audited: string[][] = [];
  const lifecycle: object[] = [];
  await page.route("**/api/**", (route) => {
    const url = new URL(route.request().url());
    const has = (end: string) => url.pathname.endsWith(end);
    if (has("/data-products/dp-1")) {
      return route.fulfill(
        json(
          product(
            {},
            {
              lifecycleStatus: "active",
              outputPorts: [MAIN, DRAFT, REGIONS],
              outputPortCount: 3,
            },
          ),
        ),
      );
    }
    if (has("/data-query/catalog")) return route.fulfill(json(CATALOG));
    if (url.pathname.includes("/audit")) {
      audited.push(url.searchParams.getAll("resource"));
      return route.fulfill(json({ items: [], events: [], nextCursor: null }));
    }
    if (has("/grants")) return route.fulfill(json(grants));
    if (has("/lifecycle")) {
      lifecycle.push(route.request().postDataJSON() as object);
      return route.fulfill(
        json(product({}, { lifecycleStatus: "retired", outputPorts: [MAIN] })),
      );
    }
    if (has("/odps")) {
      return route.fulfill(
        json({ yaml: `description: ${"long ".repeat(80)}`, contracts: [] }),
      );
    }
    return route.fulfill(json({ message: `not mocked: ${url.pathname}` }, 404));
  });
  await signedInAs(page, ["activity.view", "access.manage", "data.query"]);
  return { audited, lifecycle };
}

test("the overview draws inputs and ports, and a port opens its tab", async ({
  mount,
  page,
}) => {
  await mockApi(page);
  await mount(<DataProductDetailHarness />);
  const canvas = page.getByTestId("dp-canvas");
  await expect(canvas.getByTestId("dp-canvas-input-a-orders")).toBeVisible();
  await expect(canvas.getByTestId("dp-canvas-port-by_month")).toBeVisible();
  await canvas.getByTestId("dp-canvas-port-main").click();

  await expect(page.getByTestId("dp-port-main")).toBeVisible();
  expect(new URL(page.url()).search).toBe("?tab=ports&port=main");
  // The same views as a table in Query data, but access is on the product.
  await expect(page.getByTestId("asset-subtab-data-a-own")).toBeVisible();
  await expect(page.getByTestId("asset-subtab-definition-a-own")).toBeVisible();
  await expect(page.getByTestId("asset-subtab-access-a-own")).toHaveCount(0);
});

test("a port without data yet shows its draft and the way to the builder", async ({
  mount,
  page,
}) => {
  await mockApi(page);
  await mount(<DataProductDetailHarness />, {
    hooksConfig: { search: "tab=ports&port=by_month" },
  });
  const port = page.getByTestId("dp-port-by_month");
  await expect(port.getByTestId("port-draft-definition")).toBeVisible();
  await expect(port).toContainText("SELECT month, amount");
  await expect(port.getByTestId("dp-open-builder-by_month")).toBeVisible();
  await expect(port.locator('[data-testid^="asset-subtab-"]')).toHaveCount(0);
});

test("a link to a port that is gone opens the first one", async ({
  mount,
  page,
}) => {
  await mockApi(page);
  await mount(<DataProductDetailHarness />, {
    hooksConfig: { search: "tab=ports&port=renamed_away" },
  });
  await expect(page.getByTestId("dp-port-main")).toBeVisible();
});

test("activity covers the product and all its live ports, or one of them", async ({
  mount,
  page,
}) => {
  const { audited } = await mockApi(page);
  await mount(<DataProductDetailHarness />, {
    hooksConfig: { search: "tab=activity" },
  });
  await expect.poll(() => audited.length).toBeGreaterThan(0);
  expect(audited.at(-1)!.join().split(",").sort()).toEqual([
    "asset:a-own",
    "asset:a-regions",
    "data_product:dp-1",
    "output_port:a-own",
    "output_port:a-regions",
  ]);

  await page.getByTestId("dp-activity-port").click();
  // A draft was never read: it is not offered.
  await expect(page.getByRole("option")).toHaveCount(3);
  await page.getByRole("option", { name: "Regions" }).click();
  await expect
    .poll(() => audited.at(-1)!.join().split(",").sort().join())
    .toBe("asset:a-regions,output_port:a-regions");
});

test("the access tab holds the groups and what single ports grant", async ({
  mount,
  page,
}) => {
  await mockApi(page);
  await mount(<DataProductDetailHarness />, {
    hooksConfig: { search: "tab=access" },
  });
  await expect(page.getByTestId("dp-access")).toBeVisible();
  await expect(page.getByTestId("dp-grant-group-btn")).toBeVisible();
  await expect(page.getByTestId("dp-port-access-main")).toBeVisible();
  await expect(page.getByTestId("dp-port-access-by_month")).toHaveCount(0);
});

test("a product is retired after asking, never deleted", async ({
  mount,
  page,
}) => {
  const { lifecycle } = await mockApi(page);
  page.on("dialog", () => {
    throw new Error("a browser dialog opened");
  });
  await mount(<DataProductDetailHarness />);
  await expect(page.getByTestId("dp-edit-btn")).toHaveAttribute(
    "href",
    /\/data-products\/dp-1\/edit$/,
  );
  await expect(page.getByTestId("dp-domain-finance")).toHaveAttribute(
    "href",
    /\/glossary\/terms\/finance$/,
  );
  await page.getByTestId("dp-retire-btn").click();
  await page.getByRole("button", { name: "Cancel" }).click();
  expect(lifecycle).toHaveLength(0);

  await page.getByTestId("dp-retire-btn").click();
  await page.getByTestId("dp-retire-confirm").click();
  await expect.poll(() => lifecycle).toEqual([{ lifecycleStatus: "retired" }]);
  await expect(page.getByTestId("dp-retire-btn")).toHaveCount(0);
  await expect(page.getByTestId("dp-edit-btn")).toHaveCount(0);
});
