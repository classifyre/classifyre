import * as React from "react";
import { expect, test } from "@playwright/experimental-ct-react";
import { EditDataProductHarness } from "./fixtures/edit-data-product-harness";
import {
  consent,
  CATALOG,
  DOMAINS,
  livePort,
  TEAM,
  OPTIONS,
  input,
  product,
} from "./fixtures/data-products";

type CtPage = Parameters<Parameters<typeof test>[2]>[0]["page"];
type Saved = { spec: { tables: unknown[] }; sql: string; sqlEdited: boolean; baseVersion: number };

const EMPTY_DRAFT = {
  spec: { v: 2, tables: [], joins: [] },
  sql: "",
  sqlEdited: false,
  version: 1,
  inputs: [],
};

/** The API the builder talks to; saved drafts land in the returned list. */
async function mockApi(
  page: CtPage,
  answer: {
    product: object;
    save?: (body: Saved, nth: number) => { status: number; body: object };
    preview?: object;
  },
) {
  const saved: Saved[] = [];
  const previews: { result?: unknown[] }[] = [];
  const published: string[] = [];
  const updates: object[] = [];
  const json = (body: unknown, status = 200) => ({
    status,
    contentType: "application/json",
    body: JSON.stringify(body),
  });
  await page.route("**/data-query/catalog", (route) => route.fulfill(json(CATALOG)));
  await page.route("**/data-products/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.slice(url.pathname.indexOf("/data-products"));
    if (path === "/data-products/input-options") return route.fulfill(json(OPTIONS));
    if (path === "/data-products/options") {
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
    if (path === "/data-products/preview-port") {
      previews.push(route.request().postDataJSON() as { result?: unknown[] });
      return answer.preview
        ? route.fulfill(json(answer.preview))
        : route.fulfill(json({ message: "no preview here" }, 400));
    }
    if (path === "/data-products/suggest-inputs") {
      return route.fulfill(json({ byAi: false, suggestions: [] }));
    }
    if (path === "/data-products/dp-1") {
      if (route.request().method() === "PATCH") {
        const body = route.request().postDataJSON() as object;
        updates.push(body);
        return route.fulfill(json({ ...answer.product, ...body }));
      }
      return route.fulfill(json(answer.product));
    }
    if (path.endsWith("/draft")) {
      const body = route.request().postDataJSON() as Saved;
      saved.push(body);
      const reply = answer.save?.(body, saved.length) ?? {
        status: 200,
        body: {
          version: body.baseVersion + 1,
          inputs: body.sql.includes("payroll")
            ? [input("a-payroll", "shop.public.payroll", consent("pending", "awaiting_owner"))]
            : [],
        },
      };
      return route.fulfill(json(reply.body, reply.status));
    }
    if (path.endsWith("/publish")) {
      published.push(path);
      return route.fulfill(
        json({
          published: false,
          waitingFor: ["shop.public.payroll"],
          product: answer.product,
        }),
      );
    }
    return route.fulfill(json({ message: `not mocked: ${path}` }, 404));
  });
  return { saved, published, updates, previews };
}

test("pulls a table in, saves the draft and asks its owner on publish", async ({ mount, page }) => {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("console", (message) => {
    if (message.text().includes("while rendering")) errors.push(message.text());
  });
  const { saved, published } = await mockApi(page, { product: product(EMPTY_DRAFT) });
  await mount(<EditDataProductHarness />);

  // Three kinds of inputs, and never the product itself.
  await expect(page.getByTestId("rail-section-catalog_asset")).toBeVisible();
  await expect(page.getByTestId("rail-section-governed_asset")).toBeVisible();
  await expect(page.getByTestId("rail-section-upstream_output_port")).toBeVisible();
  await expect(page.getByTestId("add-table-products.regions.main")).toBeVisible();
  await expect(page.getByTestId("add-table-products.revenue.main")).toHaveCount(0);
  // Ports are mostly called "main": the product's name says which one.
  await expect(page.getByTestId("rail-section-upstream_output_port")).toContainText("regions.main");

  // Nothing is saved just by opening it.
  await page.waitForTimeout(1_200);
  expect(saved).toHaveLength(0);

  await page.getByTestId("add-table-shop.public.payroll").click();
  await expect.poll(() => saved.length).toBe(1);
  expect(saved[0]).toMatchObject({ baseVersion: 1, sqlEdited: false });
  expect(saved[0]!.sql).toContain("shop.public.payroll");
  expect(saved[0]!.spec.tables).toHaveLength(1);

  // The inputs tab says who decides, and that nobody was asked yet.
  await page.getByTestId("dp-tab-inputs").click();
  const row = page
    .getByTestId("visual-schema-workspace")
    .getByTestId("dp-input-shop.public.payroll");
  await expect(row.getByTestId("dp-consent-badge")).toHaveAttribute("data-status", "pending");
  await expect(row).toContainText("Olga");
  await expect(page.getByTestId("dp-builder-ask")).toBeVisible();

  await page.getByTestId("dp-builder-publish").click();
  await expect.poll(() => published.length).toBe(1);
  expect(errors).toEqual([]);
});

test("a draft someone else saved is not overwritten", async ({ mount, page }) => {
  const { saved } = await mockApi(page, {
    product: product(EMPTY_DRAFT),
    save: () => ({
      status: 409,
      body: { statusCode: 409, code: "DRAFT_CHANGED", message: "changed" },
    }),
  });
  await mount(<EditDataProductHarness />);
  await page.getByTestId("add-table-shop.public.orders").click();
  await expect(page.getByTestId("dp-builder-reload")).toBeVisible();
  await page.getByTestId("add-table-shop.public.payroll").click();
  await page.waitForTimeout(1_200);
  expect(saved).toHaveLength(1);
  await expect(page.getByTestId("dp-builder-publish")).toBeDisabled();

  // Reloading drops the canvas on screen and shows the stored draft.
  await page.getByTestId("dp-builder-reload").click();
  await expect(page.getByTestId("dp-builder-reload")).toHaveCount(0);
  await expect(page.getByTestId("vs-result-empty")).toBeVisible();
});

const ORDERS = {
  v: 2,
  tables: [
    {
      id: "t_1",
      assetId: "a-orders",
      sqlName: "shop.public.orders",
      alias: "o",
      x: 0,
      y: 0,
      keep: ["id"],
      filters: [],
    },
  ],
  joins: [],
};

test("typed SQL is on the canvas, and the canvas can go on from it", async ({ mount, page }) => {
  const { saved } = await mockApi(page, {
    product: product({
      ...EMPTY_DRAFT,
      spec: ORDERS,
      sql: "SELECT o.id, sum(o.amount) AS total FROM shop.public.orders o GROUP BY o.id",
      sqlEdited: true,
    }),
  });
  await mount(<EditDataProductHarness />);
  await expect(page.getByTestId("dp-builder-sql-mapped")).toBeVisible();
  await expect(page.getByTestId("dp-builder-hand-sql")).toHaveCount(0);
  await expect(page.getByTestId("dp-kept-sql")).toContainText("sum(o.amount)");
  // Looking at it changes nothing.
  await page.waitForTimeout(1_200);
  expect(saved).toHaveLength(0);

  // Ticking a column writes the SQL again, and the sum stays in it.
  await page.getByTestId("col-check-o-amount").click();
  await expect.poll(() => saved.length).toBe(1);
  expect(saved[0]!.sqlEdited).toBe(false);
  expect(saved[0]!.sql).toMatch(/sum\("?o"?\."?amount"?\)/i);
});

test("SQL the canvas cannot show stays as typed until it is rebuilt", async ({ mount, page }) => {
  const sql = "WITH x AS (SELECT 1) SELECT * FROM x";
  const { saved } = await mockApi(page, {
    product: product({ ...EMPTY_DRAFT, spec: ORDERS, sql, sqlEdited: true }),
  });
  await mount(<EditDataProductHarness />);
  await expect(page.getByTestId("dp-builder-hand-sql")).toHaveAttribute("data-reason", "with");

  await page.getByTestId("add-table-shop.public.payroll").click();
  await expect.poll(() => saved.length).toBe(1);
  expect(saved[0]).toMatchObject({ sql, sqlEdited: true });

  await page.getByTestId("dp-builder-rebuild").click();
  await page.getByTestId("dp-builder-rebuild-confirm").click();
  await expect.poll(() => saved.at(-1)?.sqlEdited).toBe(false);
  // Two tables that are not joined yet: the SQL tab says what is missing.
  expect(saved.at(-1)!.spec.tables).toHaveLength(2);
  await expect(page.getByTestId("sql-diagnostic-disconnected_table")).toBeVisible();
  await expect(page.getByTestId("dp-builder-publish")).toBeDisabled();
});

test("details are saved on their own, and only what changed", async ({ mount, page }) => {
  const { saved, updates } = await mockApi(page, {
    product: product({}, {
      outputPorts: [livePort()],
      lifecycleStatus: "active",
      currentVersion: "1.2.0",
      tags: ["money"],
    }),
  });
  await mount(<EditDataProductHarness />);
  await expect(page.getByTestId("dp-name")).toHaveValue("Revenue");
  await expect(page.getByTestId("dp-domain")).toContainText("Finance");
  await expect(page.getByTestId("dp-tags")).toHaveValue("money");
  await expect(page.getByTestId("dp-edit-version-note")).toContainText("1.2.0");
  await expect(page.getByTestId("dp-save-details")).toBeDisabled();

  await page.getByTestId("dp-description").fill("Money in");
  await page.getByTestId("dp-save-details").click();
  await expect.poll(() => updates.length).toBe(1);
  expect(updates[0]).toEqual({ description: "Money in" });
  await expect(page.getByTestId("dp-save-details")).toBeDisabled();
  expect(saved).toHaveLength(0);
});

test("a Data Product on the canvas shows what it was built from", async ({ mount, page }) => {
  const node = (id: string, label: string) => ({ id, type: "asset", label, depth: 1, sourceName: "Shop" });
  const edge = (fromId: string, toId: string) => ({
    id: `${fromId}-${toId}`, fromType: "asset", fromId, toType: "asset", toId,
    relationType: "VIEW", relationClass: "FLOW", confidence: 1, origin: "SOURCE_DERIVED",
  });
  await page.route("**/graph/lineage", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        nodes: [node("a-regions", "regions"), node("a-geo", "geo"), node("a-raw", "raw")],
        edges: [edge("a-geo", "a-regions"), edge("a-raw", "a-geo")],
        truncated: false,
      }),
    }),
  );
  const { saved } = await mockApi(page, { product: product(EMPTY_DRAFT) });
  await mount(<EditDataProductHarness />);
  await expect(page.getByTestId("vs-btn-upstream")).toHaveCount(0);
  await page.getByTestId("add-table-products.regions.main").click();
  await expect(page.getByTestId("upstream-a-geo")).toBeVisible();
  await expect(page.getByTestId("upstream-a-raw")).toBeVisible();
  // It is a picture, not part of the query.
  await expect.poll(() => saved.length).toBe(1);
  expect(saved[0]!.spec.tables).toHaveLength(1);

  await page.getByTestId("vs-btn-upstream").click();
  await expect(page.getByTestId("upstream-a-geo")).toHaveCount(0);
});

test("a proposal can be drafted but not published", async ({ mount, page }) => {
  await mockApi(page, {
    product: product(EMPTY_DRAFT, { lifecycleStatus: "proposed", owningGroup: null }),
  });
  await mount(<EditDataProductHarness />);
  await expect(page.getByTestId("add-table-shop.public.orders")).toBeVisible();
  await expect(page.getByTestId("dp-builder-publish")).toHaveCount(0);
});

const ORDERS_RESULT = {
  ...ORDERS,
  tables: [{ ...ORDERS.tables[0]!, keep: ["id", "amount"] }],
  result: {
    columns: [{ name: "id", declared: true, description: "Order number" }],
  },
};

const PREVIEW = {
  columns: [
    { name: "id", type: "INTEGER", floor: null, from: [], upstreams: [], traced: true, transform: null },
    { name: "amount", type: "NUMERIC", floor: null, from: [], upstreams: [], traced: true, transform: null },
  ],
  inputs: [],
  untraced: [],
  canPublish: true,
  needsConsent: false,
  problems: [],
  warnings: [],
  breakingChanges: null,
};

test("the designer shows the result table with the port's columns", async ({ mount, page }) => {
  await mockApi(page, {
    product: product({
      ...EMPTY_DRAFT,
      spec: ORDERS_RESULT,
      sql: "SELECT o.id, o.amount FROM shop.public.orders o",
    }),
    preview: PREVIEW,
  });
  await mount(<EditDataProductHarness />);
  const result = page.getByTestId("vs-result");
  await expect(result).toHaveAttribute("data-mode", "promise");
  await expect(page.getByTestId("vs-result-row-id")).toHaveAttribute("data-state", "column");
  await expect(page.getByTestId("vs-result-row-amount")).toBeVisible();
  await expect(page.getByTestId("vs-result-row-id")).toContainText("Order number");
});

test("review shows a column description, and the preview carries declared columns", async ({
  mount,
  page,
}) => {
  const { previews } = await mockApi(page, {
    product: product({
      ...EMPTY_DRAFT,
      spec: ORDERS_RESULT,
      sql: "SELECT o.id, o.amount FROM shop.public.orders o",
    }),
    preview: PREVIEW,
  });
  await mount(<EditDataProductHarness />);
  const review = page.getByTestId("dp-output-preview");
  await expect(review.getByTestId("dp-preview-column-id")).toContainText("Order number");
  await expect.poll(() => previews.length).toBeGreaterThan(0);
  expect(previews.at(-1)!.result).toEqual([{ name: "id", description: "Order number" }]);
});
