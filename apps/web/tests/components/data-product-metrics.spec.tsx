import * as React from "react";
import { expect, test } from "@playwright/experimental-ct-react";
import {
  DataProductDetailHarness,
  MetricEditorHarness,
} from "./fixtures/data-product-pages-harness";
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
    ossie = true,
  } = {},
) {
  const calls: { path: string; body: unknown }[] = [];
  let current = draft;
  await page.route("**/api/**", (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.split("/data-products/dp-1")[1];
    if (url.pathname.endsWith("/tenant")) {
      return route.fulfill(json({ visitor: false }));
    }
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
    if (path === "/odps") {
      return route.fulfill(json({ yaml: "kind: DataProduct", contracts: [] }));
    }
    if (path === "/ossie") {
      const old = url.searchParams.get("format") === "0.1";
      const files = [
        ["semantic_model", "semantics/revenue.semantic_model.yaml"],
        ["ontology", "ontology/shop.ontology.yaml"],
        ["mapping", "mappings/revenue.mapping.yaml"],
      ].map(([kind, file]) => ({
        kind,
        path: file,
        yaml: `${kind} ${old ? "0.1.1" : "0.3.0.dev0"}`,
      }));
      return route.fulfill(
        json({
          version: "1.2.0",
          files: old ? files.slice(0, 1) : ossie ? files : [],
          leftOut: {
            tables: 0,
            columns: 2,
            links: 0,
            metrics: 1,
            objects: 0,
            properties: 0,
          },
        }),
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
    if (path === "/semantics/import") {
      const { apply, tables, files } = route.request().postDataJSON() as {
        apply: boolean;
        tables: Record<string, string>;
        files: { name: string }[];
      };
      if (files[0]!.name.startsWith("glossary")) {
        return route.fulfill(
          json({ message: "none", code: "no_model", details: [] }, 400),
        );
      }
      const portId = tables.fct_orders ?? null;
      if (apply) current = { ...current, draftVersion: 2, hasDraft: true };
      return route.fulfill(
        json({
          applied: apply,
          tables: [
            {
              name: "fct_orders",
              source: "wh.public.fct_orders",
              portId,
              matchedBy: portId ? "chosen" : null,
            },
          ],
          items: portId
            ? [
                {
                  what: "metric",
                  name: "Net revenue",
                  table: "Orders",
                  action: "new",
                  notes: [],
                },
                {
                  what: "metric",
                  name: "Median",
                  table: "Orders",
                  action: "rewrite",
                  notes: [{ code: "other_dialect", detail: "SNOWFLAKE" }],
                },
              ]
            : [],
          draft: current,
        }),
      );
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
  const details = page.getByTestId("metric-details");
  await expect(details.getByTestId("metric-reason")).toContainText(
    "net in Orders is masked for you.",
  );
  await expect(page.getByTestId("metric-try-revenue")).toHaveCount(0);
  await expect(page.getByTestId("metric-more-revenue")).toHaveCount(0);
  // The row closes again, and another one opens.
  await page.getByTestId("metric-open-revenue").click();
  await expect(details).toHaveCount(0);
  await page.getByTestId("metric-open-orders").click();
  await expect(details).toContainText("orders.orders");
});

test("an address with an unknown metric says so", async ({ mount, page }) => {
  await mockApi(page);
  await mount(<DataProductDetailHarness />, {
    hooksConfig: { search: "tab=metrics&metric=gone" },
  });
  await expect(page.getByTestId("metrics-tab")).toContainText("gone");
  await expect(page.getByTestId("metric-row-orders")).toBeVisible();
  await expect(page.getByTestId("metric-details")).toHaveCount(0);
});

test("the list sorts by what the reader gets", async ({ mount, page }) => {
  await mockApi(page);
  await mount(<DataProductDetailHarness />, {
    hooksConfig: { search: "tab=metrics&metric_sort=forYou&metric_dir=desc" },
  });
  const rows = page.locator('[data-testid^="metric-row-"]');
  await expect(rows.first()).toHaveAttribute(
    "data-testid",
    "metric-row-visits",
  );
  // The order is in the address, so a link shows the same list.
  await page.getByTestId("metric-sort-table").click();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as { __ctReplaced?: string }).__ctReplaced ?? "",
      ),
    )
    .toContain("metric_sort=table");
});

test("another question never shows the answer to the last one", async ({
  mount,
  page,
}) => {
  await mockApi(page, {
    metrics: {
      ...PUBLISHED,
      metrics: [...PUBLISHED.metrics, metric("paid", "Paid", "ready")],
    },
  });
  await mount(<DataProductDetailHarness />, {
    hooksConfig: { search: "tab=metrics" },
  });
  await page.getByTestId("metric-try-orders").click();
  await expect(page.getByTestId("metrics-question")).toBeVisible();
  // It calculated at once: somebody asked for it.
  await expect(page.getByTestId("metric-try-error")).toBeVisible();
  await page.getByTestId("metric-try-add-metric").click();
  await page.getByTestId("pick-orders.paid").click();
  await expect(page.getByTestId("metric-try-error")).toHaveCount(0);
});

test("a column no link leads to is offered with the reason, not hidden", async ({
  mount,
  page,
}) => {
  await mockApi(page);
  await mount(<DataProductDetailHarness />, {
    hooksConfig: { search: "tab=metrics&view=try" },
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
    hooksConfig: { search: "tab=metrics&view=try" },
  });
  await page.getByTestId("metric-calculate").click();
  await expect(page.getByTestId("metric-try-error")).toBeVisible();
  await expect(page.getByTestId("metric-answer")).toHaveCount(0);
  expect(calls[0]).toMatchObject({
    path: "/metrics/query",
    body: { metrics: ["orders.orders"] },
  });
});

test("an owner without metrics is led to the page for the first one", async ({
  mount,
  page,
}) => {
  await mockApi(page, {
    metrics: { ...PUBLISHED, mayEdit: true, metrics: [] },
    draft: EMPTY,
    over: { metricCount: 0 },
  });
  await mount(<DataProductDetailHarness />, {
    hooksConfig: { search: "tab=metrics" },
  });
  await expect(page.getByTestId("metrics-tab")).toContainText("No metrics yet");
  await expect(page.getByRole("button", { name: "Add metric" })).toBeVisible();
});

test("a new metric is written on its page, and it stays a draft", async ({
  mount,
  page,
}) => {
  const { calls } = await mockApi(page, {
    metrics: { ...PUBLISHED, mayEdit: true, metrics: [] },
    draft: EMPTY,
    over: { metricCount: 0 },
  });
  await mount(<MetricEditorHarness />);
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

const PROPOSED = {
  name: "net_revenue",
  label: "Net revenue",
  description: "Net amount of all orders.",
  table: "orders",
  aggregation: "sum",
  column: "net",
  where: [{ column: "region", op: "in", values: ["north", "south"] }],
  unit: "EUR",
  format: "currency",
};

/** The settings of a workspace are read by its address. */
const IN_SHOP = { pathname: "/shop/data-products/dp-1" };

/** A workspace whose chat answers every question with one metric. */
async function mockChat(page: CtPage, startMetrics: object[] = []) {
  const draftOf = (draftVersion: number, metrics: object[]) => ({
    ...EMPTY,
    draftVersion,
    hasDraft: true,
    semantics: { tables: {}, links: [], metrics },
  });
  const { calls } = await mockApi(page, {
    metrics: { ...PUBLISHED, mayEdit: true, metrics: [] },
    draft: draftOf(1, startMetrics),
    suggestions: { keys: [], links: [], metrics: [] },
    over: { metricCount: 0 },
  });
  const asked: { context: Record<string, any> }[] = [];
  await page.route("**/data-products/dp-1/semantics/proposal", (route) => {
    calls.push({
      path: "/semantics/proposal",
      body: route.request().postDataJSON(),
    });
    return route.fulfill(
      json(
        draftOf(7, [
          ...startMetrics,
          {
            id: "made-by-the-server",
            name: PROPOSED.name,
            label: PROPOSED.label,
            description: PROPOSED.description,
            table: "t-orders",
            calculation: {
              kind: "simple",
              aggregation: "sum",
              column: "net",
              where: PROPOSED.where,
            },
            unit: "EUR",
            format: "currency",
            decimals: 2,
            betterWhen: "neither",
            termId: null,
          },
        ]),
      ),
    );
  });
  await page.route("**/assistant/respond", (route) => {
    asked.push(route.request().postDataJSON());
    return route.fulfill({
      status: 200,
      contentType: "application/x-ndjson",
      body: [
        { type: "step", id: "s1", tool: "check_metrics" },
        { type: "step_done", id: "s1", ok: true },
        {
          type: "reply",
          response: {
            reply: "This counts both regions.",
            toolCalls: [],
            suggestions: [],
            actions: [
              {
                type: "set_product_metrics",
                tables: [{ table: "orders", key: ["orders_id"] }],
                metrics: [PROPOSED],
                check: {
                  status: "passed",
                  values: [{ name: "net_revenue", value: "1284310.5512" }],
                },
              },
            ],
          },
        },
      ]
        .map((line) => JSON.stringify(line))
        .join("\n"),
    });
  });
  await page.route("**/assistant/chats**", (route) => route.fulfill(json([])));
  await page.route("**/instance-settings", (route) =>
    route.fulfill(
      json({
        id: 1,
        mcpEnabled: true,
        language: "ENGLISH",
        timezone: "UTC",
        timeFormat: "TWELVE_HOUR",
        aiProviderConfigId: "ai-1",
        agentAiProviderConfigId: null,
        createdAt: "2026-03-10T00:00:00.000Z",
        updatedAt: "2026-03-10T00:00:00.000Z",
      }),
    ),
  );
  await signedInAs(page, ["access.manage", "data.query", "agent.use"]);
  return { calls, asked };
}

test("the chat shows a metric with its number, and only Apply puts it into the draft", async ({
  mount,
  page,
}) => {
  const { calls, asked } = await mockChat(page);
  await mount(<DataProductDetailHarness />, {
    hooksConfig: { ...IN_SHOP, search: "tab=metrics" },
  });
  await page.getByTestId("embedded-assistant-launcher").click();
  await page.getByTestId("assistant-suggestion-suggest").click();
  const proposal = page.getByTestId("assistant-proposal");
  await expect(proposal).toContainText("Net amount of all orders.");
  await expect(proposal).toContainText("SUM(net) WHERE region IN north, south");
  await expect(proposal).toContainText("= €1,284,310.55");
  await expect(proposal).toContainText("Key of orders");
  await expect(proposal.getByTestId("assistant-proposal-check")).toHaveText(
    "Calculated with your access.",
  );
  expect(calls).toHaveLength(0);
  // It knows the tables by the names people use.
  expect(asked[0]!.context).toMatchObject({
    surface: "data-product-metrics",
    entityId: "dp-1",
    values: {
      tables: [
        {
          table: "orders",
          columns: ["orders_id INTEGER", "region VARCHAR", "net DOUBLE"],
          key: [],
        },
      ],
      metrics: [],
    },
  });

  await proposal.getByTestId("assistant-proposal-apply").click();
  await expect(page.getByTestId("metric-row-net_revenue")).toBeVisible();
  await expect(proposal).toContainText("Readers get it once you publish.");
  expect(calls).toEqual([
    {
      path: "/semantics/proposal",
      body: {
        draftVersion: 1,
        proposal: {
          tables: [{ table: "orders", key: ["orders_id"] }],
          metrics: [PROPOSED],
        },
      },
    },
  ]);

  await proposal.getByTestId("assistant-proposal-undo").click();
  await expect(page.getByTestId("metric-row-net_revenue")).toHaveCount(0);
  expect(calls[1]).toMatchObject({
    path: "/semantics/draft",
    body: { draftVersion: 7, semantics: { metrics: [] } },
  });
});

test("on the page of a metric the chat fills the form", async ({
  mount,
  page,
}) => {
  const { calls, asked } = await mockChat(page);
  await mount(<MetricEditorHarness />, {
    hooksConfig: { pathname: "/shop/data-products/dp-1/metrics/new" },
  });
  const editor = page.getByTestId("metric-editor");
  await editor.getByTestId("metric-label").fill("Net revenue");
  await editor.getByTestId("embedded-assistant-launcher").click();
  await page.getByTestId("assistant-input").fill("Write the calculation");
  await page.getByTestId("assistant-input").press("Enter");
  await page.getByTestId("assistant-proposal-apply").click();
  await expect(editor.getByTestId("metric-meaning")).toHaveValue(
    "Net amount of all orders.",
  );
  // What was typed but not saved is part of what the chat sees.
  expect(asked[0]!.context).toMatchObject({
    values: { metrics: [{ name: "net_revenue", label: "Net revenue" }] },
    metadata: { open: "net_revenue" },
  });
  await page.getByTestId("assistant-input").press("Escape");
  await expect(page.getByTestId("embedded-assistant-overlay")).toHaveCount(0);
  await expect(editor).toBeVisible();
  expect(calls.map((call) => call.path)).toContain("/semantics/proposal");
});

test("a key that is not saved yet is still there after the chat", async ({
  mount,
  page,
}) => {
  const { calls } = await mockChat(page);
  await mount(<DataProductDetailHarness />, {
    hooksConfig: { ...IN_SHOP, search: "tab=metrics&view=tables" },
  });
  await page.setViewportSize({ width: 700, height: 900 });
  await page
    .getByTestId("metric-table-form-orders")
    .getByTestId("metric-key-add-orders")
    .click();
  await page.getByTestId("pick-orders_id").click();
  await page.getByTestId("embedded-assistant-launcher").click();
  await page.getByTestId("assistant-input").fill("Suggest metrics");
  await page.getByTestId("assistant-input").press("Enter");
  await page.getByTestId("assistant-proposal-apply").click();
  await expect
    .poll(() => calls.map((call) => call.path))
    .toEqual(["/semantics/draft", "/semantics/proposal"]);
  expect(calls[0]!.body).toMatchObject({
    semantics: { tables: { "t-orders": { key: ["orders_id"] } } },
  });
});

test("a table says which business object it holds, as suggested", async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 700, height: 900 });
  const { calls } = await mockApi(page, {
    draft: EMPTY,
    suggestions: {
      keys: [],
      timeColumns: [],
      links: [],
      metrics: [],
      holds: [
        {
          table: "t-orders",
          termKey: "order",
          term: "Order",
          properties: { p1: "orders_id" },
        },
      ],
    },
  });
  await page.route("**/glossary/model**", (route) =>
    route.fulfill(
      json({
        total: 1,
        valueTypes: [],
        objects: [
          {
            id: "o1",
            key: "order",
            term: "Order",
            status: "APPROVED",
            scheme: null,
            broader: [],
            properties: ["Number", "Region"].map((label, i) => ({
              id: `p${i + 1}`,
              name: label.toLowerCase(),
              label,
              readsAs: `Order has ${label}`,
              identifies: i === 0,
              status: "APPROVED",
            })),
          },
        ],
      }),
    ),
  );
  await mount(<DataProductDetailHarness />, {
    hooksConfig: { ...IN_SHOP, search: "tab=metrics&view=tables" },
  });
  const form = page.getByTestId("metric-table-form-orders");
  await form.getByTestId("metric-holds-use-orders").click();
  await form.getByTestId("metric-holds-orders-region").click();
  await page.getByRole("option", { name: "region" }).click();
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect.poll(() => calls.length).toBe(1);
  expect(calls[0]!.body).toMatchObject({
    semantics: {
      tables: {
        "t-orders": {
          holds: {
            termKey: "order",
            properties: { p1: "orders_id", p2: "region" },
          },
        },
      },
    },
  });
});

test("readers are offered no chat", async ({ mount, page }) => {
  await mockApi(page);
  await mount(<DataProductDetailHarness />, {
    hooksConfig: { ...IN_SHOP, search: "tab=metrics" },
  });
  await expect(page.getByTestId("metric-row-orders")).toBeVisible();
  await expect(page.getByTestId("embedded-assistant-launcher")).toHaveCount(0);
});

test("the metrics can be taken along as files, in the format a tool reads", async ({
  mount,
  page,
}) => {
  await mockApi(page);
  await mount(<DataProductDetailHarness />, { hooksConfig: IN_SHOP });
  await page.getByTestId("dp-export-odps-btn").click();
  const dialog = page.getByTestId("dp-odps-export-dialog");
  const preview = dialog.getByTestId("file-preview");
  await expect(preview).toHaveText("kind: DataProduct");
  await expect(dialog.getByTestId("dp-files-left-out")).toContainText(
    "Columns: 2, Metrics: 1",
  );
  await dialog.getByRole("tab", { name: "Metrics" }).click();
  await expect(preview).toHaveText("semantic_model 0.3.0.dev0");
  await expect(dialog).toContainText("reads with its own rights");
  await dialog.getByLabel("Format").click();
  await page.getByRole("option", { name: /dbt and Snowflake/ }).click();
  await expect(preview).toHaveText("semantic_model 0.1.1");
  const download = page.waitForEvent("download");
  await dialog.getByTestId("file-download").click();
  expect((await download).suggestedFilename()).toBe(
    "revenue.semantic_model.yaml",
  );
  // The older format has no such file: it is always the current one.
  await dialog.getByRole("tab", { name: "Business objects" }).click();
  await expect(preview).toHaveText("ontology 0.3.0.dev0");
  await expect(dialog.getByLabel("Format")).toHaveCount(0);
});

test("a product without metrics has the one standard file", async ({
  mount,
  page,
}) => {
  await mockApi(page, { ossie: false });
  await mount(<DataProductDetailHarness />, { hooksConfig: IN_SHOP });
  await page.getByTestId("dp-export-odps-btn").click();
  const dialog = page.getByTestId("dp-odps-export-dialog");
  await expect(dialog.getByTestId("file-preview")).toBeVisible();
  await expect(dialog.getByTestId("dp-files-left-out")).toBeVisible();
  await expect(dialog.getByRole("tab")).toHaveCount(0);
});

test("metrics come from a file into the draft, once every table is known", async ({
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
  await page.getByTestId("metrics-import-first").click();
  const dialog = page.getByTestId("metrics-import");
  const file = (name: string) => ({
    name,
    mimeType: "application/yaml",
    buffer: Buffer.from("version: 0.3.0.dev0\n"),
  });
  await dialog
    .getByTestId("metrics-import-file")
    .setInputFiles(file("glossary.yaml"));
  await expect(dialog.getByTestId("file-import-problem")).toContainText(
    "imported in the glossary",
  );

  // Choosing files checks them at once and writes nothing.
  await dialog
    .getByTestId("metrics-import-file")
    .setInputFiles([file("orders.yaml"), file("mapping.yaml")]);
  await expect(dialog).toContainText("orders.yaml, mapping.yaml");
  await expect(dialog.getByRole("status")).toContainText("Choose a table");
  await expect(dialog.getByTestId("metrics-import-run")).toBeDisabled();
  await dialog.getByTestId("import-table-fct_orders").click();
  await page.getByRole("option", { name: "Orders" }).click();
  await expect(dialog.getByTestId("import-row-rewrite")).toContainText(
    "Written for another system: SNOWFLAKE",
  );
  await dialog.getByTestId("metrics-import-run").click();
  await expect(dialog).toHaveCount(0);
  expect(calls.at(-1)).toMatchObject({
    path: "/semantics/import",
    body: {
      draftVersion: 1,
      apply: true,
      existing: "keep",
      tables: { fct_orders: "t-orders" },
      files: [{ name: "orders.yaml" }, { name: "mapping.yaml" }],
    },
  });
  expect(
    calls.slice(0, -1).every(({ body }) => !(body as { apply: boolean }).apply),
  ).toBe(true);
});

test("the calculation of another tool stands beside the empty formula", async ({
  mount,
  page,
}) => {
  await mockApi(page, {
    draft: {
      ...EMPTY,
      hasDraft: true,
      semantics: {
        tables: {},
        links: [],
        metrics: [
          {
            id: "m-1",
            name: "median",
            label: "Median",
            description: "The middle amount.",
            table: "t-orders",
            calculation: { kind: "formula", sql: "" },
            foreignFormula: {
              dialect: "SNOWFLAKE",
              expression: "MEDIAN(net)",
            },
            unit: null,
            format: "number",
            decimals: 0,
            betterWhen: null,
            termId: null,
          },
        ],
      },
    },
  });
  await mount(<MetricEditorHarness metricId="median" />);
  const foreign = page.getByTestId("metric-foreign-formula");
  await expect(foreign).toContainText("SNOWFLAKE");
  await expect(foreign).toContainText("MEDIAN(net)");
});

test("somebody who may not change metrics is told so", async ({
  mount,
  page,
}) => {
  await mockApi(page);
  await mount(<MetricEditorHarness />);
  await expect(
    page.getByText("You cannot change the metrics of this Data Product."),
  ).toBeVisible();
  await expect(page.getByTestId("metric-editor")).toHaveCount(0);
});
