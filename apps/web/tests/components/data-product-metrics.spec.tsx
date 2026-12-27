import * as React from "react";
import { expect, test } from "@playwright/experimental-ct-react";
import { DataProductDetailHarness } from "./fixtures/data-product-pages-harness";
import { json, livePort, product } from "./fixtures/data-products";
import { signedInAs } from "./fixtures/signed-in";

type CtPage = Parameters<Parameters<typeof test>[2]>[0]["page"];

const column = (name: string, over: object = {}) => ({
  name,
  type: "VARCHAR",
  label: null,
  description: null,
  isDate: false,
  mask: null,
  canGroup: true,
  ...over,
});
const table = (id: string, name: string, columns: object[], over = {}) => ({
  id,
  name,
  label: name === "orders" ? "Orders" : "Visits",
  sqlName: `products.revenue.${name}`,
  assetId: `a-${id}`,
  access: "readable",
  rowFiltered: false,
  key: [`${name}_id`],
  timeColumn: null,
  columns,
  ...over,
});
const metric = (name: string, label: string, state: string, over = {}) => ({
  id: `m-${name}`,
  reference: `orders.${name}`,
  name,
  label,
  description: `What ${label} means`,
  table: "t-orders",
  unit: null,
  format: "number",
  decimals: 0,
  betterWhen: null,
  termId: null,
  calculation: {
    kind: "simple",
    aggregation: "sum",
    column: "net",
    where: [],
  },
  sql: "SUM(net)",
  readiness: { state },
  splitBy: ["t-orders"],
  ...over,
});
const PUBLISHED = {
  version: "1.2.0",
  isMain: true,
  mayEdit: false,
  links: [],
  tables: [
    table("t-orders", "orders", [column("region"), column("net")]),
    table("t-visits", "visits", [column("page")]),
  ],
  metrics: [
    metric("orders", "Orders", "ready"),
    metric("north", "North", "ready_filtered"),
    metric("revenue", "Revenue", "refused", {
      readiness: {
        state: "refused",
        code: "metric_masked",
        portId: "t-orders",
        column: "net",
      },
    }),
    metric("visits", "Visits", "no_access", {
      table: "t-visits",
      readiness: { state: "no_access", portId: "t-visits" },
    }),
  ],
};

/** A product with metrics; `calls` are the writes, `asked` the questions. */
async function mockApi(
  page: CtPage,
  {
    metrics = PUBLISHED as object,
    draft = null as object | null,
    suggestions = null as object | null,
    over = {} as object,
  } = {},
) {
  const calls: { path: string; body: unknown }[] = [];
  let current = draft;
  await page.route("**/api/**", (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.split("/data-products/dp-1")[1];
    if (path === undefined) {
      return route.fulfill(json({ message: "not mocked" }, 404));
    }
    if (route.request().method() !== "GET") {
      calls.push({ path, body: route.request().postDataJSON() });
    }
    if (path === "") {
      return route.fulfill(
        json(
          product(
            {},
            {
              lifecycleStatus: "active",
              currentVersion: "1.2.0",
              outputPorts: [livePort()],
              metricCount: 4,
              unpublishedMetrics: [],
              canEdit: draft !== null,
              canManage: draft !== null,
              ...over,
            },
          ),
        ),
      );
    }
    if (path === "/metrics") return route.fulfill(json(metrics));
    if (path === "/metrics/query") {
      return route.fulfill(
        json(
          {
            message: "net is masked for you.",
            code: "METRIC_REFUSED",
          },
          422,
        ),
      );
    }
    if (path === "/semantics/draft") {
      if (route.request().method() === "PUT") {
        const { semantics } = route.request().postDataJSON() as {
          semantics: object;
        };
        current = { ...current, draftVersion: 2, hasDraft: true, semantics };
      }
      return route.fulfill(json(current ?? {}));
    }
    if (path === "/semantics/suggestions") {
      return route.fulfill(json(suggestions ?? {}));
    }
    return route.fulfill(json({ message: `not mocked: ${path}` }, 404));
  });
  await signedInAs(page, ["access.manage", "data.query"]);
  return { calls };
}

const PORTS = [
  {
    id: "t-orders",
    name: "orders",
    label: "Orders",
    sqlName: "products.revenue.orders",
    columns: [
      { name: "orders_id", type: "INTEGER" },
      { name: "region", type: "VARCHAR" },
      { name: "net", type: "DOUBLE" },
    ],
  },
];
const EMPTY = {
  draftVersion: 1,
  hasDraft: false,
  semantics: { tables: {}, links: [], metrics: [] },
  tables: PORTS,
  problems: [],
  next: null,
  check: null,
};

test("the list says for each metric what the reader gets", async ({
  mount,
  page,
}) => {
  await mockApi(page);
  await mount(<DataProductDetailHarness />, {
    hooksConfig: { search: "tab=metrics" },
  });
  await expect(page.getByTestId("dp-tab-metrics")).toHaveText("Metrics (4)");
  for (const [name, words] of [
    ["orders", "Ready"],
    ["north", "Ready, your rows"],
    ["revenue", "Not with your access"],
    ["visits", "No access"],
  ] as const) {
    await expect(
      page
        .getByTestId(`metric-row-${name}`)
        .locator('[data-testid^="metric-readiness-"]'),
    ).toHaveText(words);
  }
  // Nobody is offered what they may not do.
  await expect(page.getByTestId("metrics-add")).toHaveCount(0);
});

test("filters come from the address, and an empty list offers to clear them", async ({
  mount,
  page,
}) => {
  await mockApi(page);
  await mount(<DataProductDetailHarness />, {
    hooksConfig: { search: "tab=metrics&metric_ready=1" },
  });
  const rows = page.locator('[data-testid^="metric-row-"]');
  await expect(rows).toHaveCount(2);
  await page.getByPlaceholder("Search metrics").fill("nort");
  await expect(rows).toHaveCount(1);
  await page.getByPlaceholder("Search metrics").fill("nothing like it");
  await expect(page.getByTestId("metrics-tab")).toContainText(
    "No metric matches",
  );
});

test("an address opens a metric, with the reason why there is no number", async ({
  mount,
  page,
}) => {
  await mockApi(page);
  await mount(<DataProductDetailHarness />, {
    hooksConfig: { search: "tab=metrics&metric=revenue" },
  });
  const sheet = page.getByTestId("metric-sheet");
  await expect(sheet.getByTestId("metric-reason")).toContainText(
    "net in Orders is masked for you.",
  );
  await expect(sheet.getByTestId("metric-try")).toHaveCount(0);
  await expect(sheet.getByTestId("metric-edit")).toHaveCount(0);
});

test("a column no link leads to is offered with the reason, not hidden", async ({
  mount,
  page,
}) => {
  await mockApi(page);
  await mount(<DataProductDetailHarness />, {
    hooksConfig: { search: "tab=metrics" },
  });
  await page.getByTestId("metric-try-add-group").click();
  await expect(page.getByTestId("pick-orders.region")).toBeEnabled();
  const unreachable = page.getByTestId("pick-visits.page");
  await expect(unreachable).toHaveAttribute("aria-disabled", "true");
  await expect(unreachable).toContainText("no link leads there");
});

test("a question the server refuses says why, and shows no number", async ({
  mount,
  page,
}) => {
  const { calls } = await mockApi(page);
  await mount(<DataProductDetailHarness />, {
    hooksConfig: { search: "tab=metrics" },
  });
  await page.getByTestId("metric-calculate").click();
  await expect(page.getByTestId("metric-try-error")).toBeVisible();
  await expect(page.getByTestId("metric-answer")).toHaveCount(0);
  expect(calls[0]).toMatchObject({
    path: "/metrics/query",
    body: { metrics: ["orders.orders"] },
  });
});

test("an owner without metrics writes the first one, and it stays a draft", async ({
  mount,
  page,
}) => {
  const { calls } = await mockApi(page, {
    metrics: { ...PUBLISHED, mayEdit: true, metrics: [] },
    draft: EMPTY,
    over: { metricCount: 0 },
  });
  await mount(<DataProductDetailHarness />, {
    hooksConfig: { search: "tab=metrics" },
  });
  await expect(page.getByTestId("metrics-tab")).toContainText("No metrics yet");
  await page.getByRole("button", { name: "Add metric" }).click();
  const editor = page.getByTestId("metric-editor");
  await editor.getByTestId("metric-label").fill("Net revenue");
  await expect(editor.getByTestId("metric-name")).toHaveValue("net_revenue");
  await editor.getByTestId("metric-meaning").fill("Net amount of all orders");
  await editor.getByTestId("metric-column").click();
  // Only numbers can be added up.
  await expect(page.getByRole("option", { name: "region" })).toHaveCount(0);
  await page.getByRole("option", { name: "net", exact: true }).click();
  await editor.getByTestId("metric-key-add-orders").click();
  await page.getByTestId("pick-orders_id").click();
  await editor.getByTestId("metric-save").click();

  await expect.poll(() => calls.length).toBe(1);
  expect(calls[0]).toMatchObject({
    path: "/semantics/draft",
    body: {
      draftVersion: 1,
      semantics: {
        tables: { "t-orders": { key: ["orders_id"] } },
        metrics: [
          {
            name: "net_revenue",
            label: "Net revenue",
            calculation: { kind: "simple", aggregation: "sum", column: "net" },
          },
        ],
      },
    },
  });
});
