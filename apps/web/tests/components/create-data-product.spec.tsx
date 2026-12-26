import * as React from "react";
import { expect, test } from "@playwright/experimental-ct-react";
import { CreateDataProductHarness } from "./fixtures/data-product-pages-harness";
import { mockStorage } from "./fixtures/storage-api";
import {
  CATALOG,
  consent,
  DOMAINS,
  input,
  json,
  livePort,
  product,
  TEAM,
} from "./fixtures/data-products";

type CtPage = Parameters<Parameters<typeof test>[2]>[0]["page"];
type Body = Record<string, unknown>;
type Call = { method: string; path: string; body: Body | null };

const PREVIEW = {
  columns: [
    {
      name: "email",
      type: "text",
      floor: "personal",
      from: [{ assetId: "a1", table: "shop.public.orders", column: "email" }],
      upstreams: [
        { assetId: "a1", table: "shop.public.orders", column: "email" },
      ],
      traced: true,
      transform: null,
    },
  ],
  inputs: [
    input(
      "a-orders",
      "shop.public.orders",
      consent("auto_approved", "group_role"),
    ),
  ],
  needsConsent: false,
  untraced: [],
  canPublish: true,
  problems: [],
  breakingChanges: null,
};

const suggestion = (assetId: string, sqlName: string, reason: object) => ({
  assetId,
  sqlName,
  name: sqlName,
  sourceName: "Shop",
  sourceType: "POSTGRESQL",
  columnCount: 2,
  reasons: [reason],
  note: null,
});

async function mockApi(
  page: CtPage,
  options: {
    team?: boolean;
    existing?: boolean;
    /** What a route answers instead of working. */
    fail?: Record<string, { status: number; body: object }>;
  } = {},
) {
  const { team = true, existing = false, fail = {} } = options;
  const calls: Call[] = [];
  const draft = product({
    spec: { v: 2, tables: [], joins: [] },
    sql: "",
    sqlEdited: false,
    version: 1,
    inputs: [],
  });
  const live = product({}, { outputPorts: [livePort()] });
  const ports: typeof draft.outputPorts = [];
  await page.route("**/data-query/catalog", (route) =>
    route.fulfill(json(CATALOG)),
  );
  await page.route("**/governance/principals*", (route) =>
    route.fulfill(
      json([
        {
          ref: "group:grp-finance",
          kind: "group",
          displayName: "Finance Data",
        },
        { ref: "group:grp-exec", kind: "group", displayName: "Executives" },
      ]),
    ),
  );
  await page.route(/\/data-products(\/|$|\?)/, (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const path = pathname.slice(pathname.indexOf("/data-products"));
    const body = request.postData() ? (request.postDataJSON() as Body) : null;
    calls.push({ method: request.method(), path, body });
    const failing = fail[path];
    if (failing) return route.fulfill(json(failing.body, failing.status));
    if (path === "/data-products/options") {
      return route.fulfill(
        json({
          canPublish: team,
          canPropose: true,
          viaRole: team,
          groups: team ? [TEAM] : [],
          domains: DOMAINS,
          canCreateDomain: true,
          editableProducts: existing
            ? [
                {
                  id: "dp-1",
                  slug: "revenue",
                  name: "Revenue",
                  domains: [DOMAINS[0]],
                  owningGroupId: TEAM.id,
                },
              ]
            : [],
        }),
      );
    }
    if (path === "/data-products/input-options") return route.fulfill(json([]));
    if (path === "/data-products/domains") {
      const term = String(body?.name);
      return route.fulfill(
        json({ id: "dom-new", key: term.toLowerCase(), term }),
      );
    }
    if (path === "/data-products/preview-port") {
      return route.fulfill(json(PREVIEW));
    }
    if (path === "/data-products/suggest-inputs") {
      const picked = (body?.pickedAssetIds as string[]) ?? [];
      return route.fulfill(
        json({
          byAi: false,
          suggestions: picked.includes("a-orders")
            ? [
                suggestion("a-payroll", "shop.public.payroll", {
                  kind: "foreign_key",
                  via: "shop.public.orders",
                }),
              ]
            : [
                suggestion("a-orders", "shop.public.orders", {
                  kind: "words",
                  terms: ["orders"],
                }),
              ],
        }),
      );
    }
    if (path.endsWith("/draft")) {
      return route.fulfill(json({ version: 2, inputs: [] }));
    }
    if (path.endsWith("/publish") || path.endsWith("/publish-version")) {
      return route.fulfill(
        json({ published: true, waitingFor: [], product: live }),
      );
    }
    if (path.endsWith("/grants")) return route.fulfill(json([]));
    // SQL from the editor is live at once; a canvas starts as a draft.
    const port = (body?.initialPort ?? body) as Body | null;
    if (port?.publish === false) {
      ports.push({
        ...draft.outputPorts[0]!,
        id: `port-${ports.length + 1}`,
        portName: String(port.portName),
      });
      return route.fulfill(json({ ...draft, outputPorts: ports }, 201));
    }
    return route.fulfill(json(port?.sqlDefinition ? live : draft, 201));
  });
  const to = (path: string) => calls.filter((call) => call.path === path);
  return { calls, to };
}

async function pickDomain(page: CtPage, ...names: string[]) {
  await page.getByTestId("dp-domain").click();
  for (const name of names) {
    await page.getByRole("option", { name }).click();
  }
  await page.keyboard.press("Escape");
}

async function choose(page: CtPage, kind: string) {
  await page.getByTestId(`dp-kind-${kind}`).click();
  await page.getByTestId("dp-kind-continue").click();
}

const pushed = (page: CtPage) =>
  page.evaluate(() => (window as { __ctPushed?: string }).__ctPushed);

test("opens SQL from Query data on the canvas and publishes it as written", async ({
  mount,
  page,
}) => {
  const { calls, to } = await mockApi(page);
  const sql = "SELECT id, amount FROM shop.public.orders";
  await mount(<CreateDataProductHarness sql={sql} />);

  // Read back onto the canvas: the table is there, the SQL is as it was.
  await expect(page.getByTestId("dp-builder-sql-mapped")).toBeVisible();
  await expect(
    page.locator("[data-testid^=schema-table-node-]").first(),
  ).toBeVisible();

  await page.getByTestId("dp-name").fill("Revenue Summary");
  await pickDomain(page, "Finance", "Sales");
  await expect(page.getByTestId("dp-sql-preview")).toHaveText(
    "products.revenue_summary.main",
  );
  await expect(page.getByTestId("inherited-floor")).toBeVisible();
  // Why the table may be used, right where it is published.
  await expect(page.getByTestId("dp-consent-badge")).toHaveAttribute(
    "data-status",
    "auto_approved",
  );

  await page.getByTestId("dp-submit").click();
  await expect.poll(() => pushed(page)).toMatch(/\/data-products\/dp-1$/);
  expect(to("/data-products")[0]!.body).toMatchObject({
    slug: "revenue_summary",
    domainIds: ["dom-finance", "dom-sales"],
    owningGroupId: TEAM.id,
    initialPort: { portName: "main" },
  });
  const saved = calls.find((call) => call.path.endsWith("/draft"))!.body!;
  expect(saved).toMatchObject({ sql, sqlEdited: true });
  expect((saved.spec as { tables: unknown[] }).tables).toHaveLength(1);
  expect(calls.at(-1)!.path).toMatch(/\/publish$/);
});

test("a domain that does not exist yet is created in the picker", async ({
  mount,
  page,
}) => {
  const { to } = await mockApi(page);
  await mount(<CreateDataProductHarness />);
  await choose(page, "live_sql");
  await page.getByTestId("dp-domain").click();
  await page.getByTestId("dp-domain-search").fill("Finance");
  await expect(page.getByTestId("dp-domain-create")).toHaveCount(0);
  await page.getByTestId("dp-domain-search").fill("Customer  Care");
  await page.getByTestId("dp-domain-create").click();
  await expect(page.getByTestId("dp-domain")).toContainText("Customer Care");
  expect(to("/data-products/domains")[0]!.body).toEqual({
    name: "Customer Care",
  });
});

test("suggests data by name, then by what is connected to it, and publishes the canvas", async ({
  mount,
  page,
}) => {
  const { calls, to } = await mockApi(page);
  await mount(<CreateDataProductHarness />);
  await choose(page, "live_sql");
  await expect(page.getByTestId("dp-suggestions-empty")).toBeVisible();
  await expect(page.getByTestId("dp-submit")).toBeDisabled();

  await page.getByTestId("dp-name").fill("Orders");
  await pickDomain(page, "Finance");
  await expect(page.getByTestId("dp-suggestion-a-orders")).toContainText(
    "Matches orders",
  );
  // AI is an extra: without a provider there is no button for it.
  await expect(page.getByTestId("dp-suggest-ai")).toHaveCount(0);

  // It is dragged onto the canvas like a table from the catalog.
  await page
    .getByTestId("dp-suggestion-a-orders")
    .dragTo(page.getByTestId("schema-canvas"));
  await expect(
    page.locator("[data-testid^=schema-table-node-]").first(),
  ).toBeVisible();
  await expect(page.getByTestId("dp-suggestion-a-payroll")).toContainText(
    "Foreign key with shop.public.orders",
  );

  // Two tables without a link: the toolbar says what is missing.
  await page.getByTestId("dp-add-suggestion-a-payroll").click();
  await expect(page.getByTestId("dp-submit")).toBeDisabled();
  await expect(page.getByText("Link the tables to publish.")).toHaveCount(1);
  await page
    .locator("[data-testid^=remove-table-]")
    .last()
    .dispatchEvent("click");

  await expect(page.getByTestId("dp-submit")).toBeEnabled();
  await page.getByTestId("dp-submit").click();
  await expect.poll(() => pushed(page)).toMatch(/\/data-products\/dp-1$/);

  const created = to("/data-products")[0]!.body as { initialPort: Body };
  expect(created.initialPort).not.toHaveProperty("sqlDefinition");
  const saved = calls.find((call) => call.path.endsWith("/draft"))!.body!;
  expect(saved).toMatchObject({ baseVersion: 1, sqlEdited: false });
  expect(saved.sql).toContain("shop.public.orders");
  // Published after the draft was saved (suggestions may still refresh after).
  const savedAt = calls.findIndex((call) => call.path.endsWith("/draft"));
  const publishedAt = calls.findIndex((call) => /\/publish$/.test(call.path));
  expect(publishedAt).toBeGreaterThan(savedAt);
});

test("without a team it is a proposal, and an error keeps the form", async ({
  mount,
  page,
}) => {
  const { to } = await mockApi(page, {
    team: false,
    fail: {
      "/data-products": {
        status: 403,
        body: { message: "stopped here by the test" },
      },
    },
  });
  await mount(<CreateDataProductHarness />);
  await choose(page, "live_sql");
  await page.getByTestId("dp-name").fill("Churn");
  await pickDomain(page, "Sales");
  // A team decides who reads it once it claims the product.
  await expect(page.getByTestId("governance-step-access")).toHaveCount(0);
  await expect(page.getByTestId("dp-output-preview")).toHaveCount(0);
  await expect(page.getByTestId("dp-submit")).toHaveText("Propose");
  await page.getByTestId("dp-submit").click();

  await expect(page.getByTestId("create-data-product")).toContainText(
    "stopped here by the test",
  );
  await expect(page.getByTestId("dp-name")).toHaveValue("Churn");
  expect(await pushed(page)).toBeUndefined();
  const body = to("/data-products")[0]!.body as { initialPort: Body };
  expect(body).toMatchObject({
    name: "Churn",
    initialPort: { portName: "main" },
  });
  expect(body).not.toHaveProperty("owningGroupId");
  expect(body.initialPort).not.toHaveProperty("sqlDefinition");
});

test("a failed access grant opens the product instead of asking to try again", async ({
  mount,
  page,
}) => {
  const { to } = await mockApi(page, {
    fail: {
      "/data-products/dp-1/grants": {
        status: 403,
        body: { message: "not allowed to give access" },
      },
    },
  });
  await mount(<CreateDataProductHarness />);
  await choose(page, "live_sql");
  await page.getByTestId("dp-name").fill("Revenue");
  await pickDomain(page, "Finance");
  await page
    .getByTestId("governance-step-access")
    .getByRole("combobox")
    .click();
  await page.getByRole("option", { name: "Executives" }).click();
  await page.keyboard.press("Escape");
  await page.getByTestId("dp-save-draft").click();

  await expect
    .poll(() => pushed(page))
    .toMatch(/\/data-products\/dp-1\/edit\?port=port-1$/);
  expect(to("/data-products/dp-1/grants")[0]!.body).toEqual({
    groupId: "grp-exec",
    role: "data-reader",
  });
  expect(
    to("/data-products").filter((call) => call.method === "POST"),
  ).toHaveLength(1);
});

test("adds an output port to the product it was opened from", async ({
  mount,
  page,
}) => {
  const { to } = await mockApi(page, { existing: true });
  await mount(<CreateDataProductHarness productId="dp-1" />);
  await expect(page.getByTestId("dp-name")).toHaveCount(0);
  await page.getByTestId("dp-port-name").fill("By Month");
  await expect(page.getByTestId("dp-sql-preview")).toHaveText(
    "products.revenue.by_month",
  );
  await page.getByTestId("dp-save-draft").click();
  await expect
    .poll(() => to("/data-products/dp-1/output-ports").length)
    .toBe(1);
  expect(to("/data-products/dp-1/output-ports")[0]!.body).toMatchObject({
    portName: "by_month",
  });
});

test("asks how a new product is built before the form, and can be asked again", async ({
  mount,
  page,
}) => {
  await mockApi(page);
  await mount(<CreateDataProductHarness />);
  await expect(page.getByTestId("dp-kind-chooser")).toBeVisible();
  await expect(page.getByTestId("dp-name")).toHaveCount(0);

  // Looking at a way does not choose it: its picture comes first.
  await page.getByTestId("dp-kind-external").click();
  await expect(page.getByTestId("dp-kind-picture")).toHaveAttribute(
    "aria-label",
    /^Your pipeline/,
  );
  await expect(page.getByTestId("dp-name")).toHaveCount(0);
  await page.getByTestId("dp-kind-continue").click();
  await expect(page.getByTestId("dp-kind-chosen")).toContainText(
    "Built elsewhere",
  );
  await page.getByTestId("dp-kind-change").click();
  await expect(page.getByTestId("dp-kind-chooser")).toBeVisible();
  await choose(page, "live_sql");
  await expect(page.getByTestId("dp-kind-chosen")).toContainText("Live query");
  // Adding to an existing product lives on that product's page now.
  await expect(page.getByTestId("dp-mode-add-port")).toHaveCount(0);
});

const WORKFLOW = {
  id: "7d9c1f0a-0000-4000-8000-000000000001",
  name: "Nightly orders",
  revision: 1,
  mine: true,
  cells: [{ id: "main", type: "code", source: "" }],
  inputs: [],
  outputs: [{ name: "orders" }, { name: "totals" }],
  packages: [],
  variables: {},
  secretNames: [],
  dataProducts: [],
  results: [
    {
      name: "totals",
      assetId: "a-totals",
      sqlName: "nightly.totals",
      reason: null,
    },
  ],
  scheduleEnabled: false,
  engineSourceId: null,
  lastRun: null,
  builds: null,
};
const TAKEN = {
  ...WORKFLOW,
  id: "7d9c1f0a-0000-4000-8000-000000000002",
  name: "Weekly sales",
  outputs: [{ name: "sales" }],
  results: [],
  builds: { id: "dp-9", name: "Sales overview" },
};
const ON_SPARK = {
  ...WORKFLOW,
  id: "7d9c1f0a-0000-4000-8000-000000000003",
  name: "Big joins",
  outputs: [{ name: "totals" }],
  results: [{ ...WORKFLOW.results[0], assetId: "a-big" }],
  engineSourceId: "sp-1",
};
const FREE = {
  ...ON_SPARK,
  id: "7d9c1f0a-0000-4000-8000-000000000004",
  name: "Country totals",
  engineSourceId: null,
};
const ALL_WORKFLOWS = [TAKEN, WORKFLOW, ON_SPARK, FREE];

/** The product's API, storage on this server, and one workflow. */
async function mockWorkflows(
  page: CtPage,
  options: { capabilities?: string[]; engines?: object[] } = {},
) {
  await mockStorage(page, {
    localWorkflows: true,
    sources: [],
    capabilities: options.capabilities ?? ["workflow.view", "workflow.manage"],
  });
  const api = await mockApi(page);
  const workflows: Call[] = [];
  await page.route(/\/workflow(s|-engines)(\/|$|\?)/, (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const path = pathname.slice(pathname.indexOf("/workflow"));
    const body = request.postData() ? (request.postDataJSON() as Body) : null;
    workflows.push({ method: request.method(), path, body });
    if (path === "/workflow-engines") {
      return route.fulfill(json(options.engines ?? []));
    }
    if (path === "/workflows" && request.method() === "GET") {
      return route.fulfill(json(ALL_WORKFLOWS));
    }
    return route.fulfill(
      json(ALL_WORKFLOWS.find(({ id }) => path.endsWith(id)) ?? WORKFLOW),
    );
  });
  return { ...api, workflows };
}

test("a new workflow is made with the product it builds", async ({
  mount,
  page,
}) => {
  const { calls, to, workflows } = await mockWorkflows(page);
  await mount(<CreateDataProductHarness />);
  await choose(page, "workflow");
  await page.getByTestId("dp-name").fill("Order totals");
  await pickDomain(page, "Finance");
  // Called like the product until somebody says otherwise.
  await expect(page.getByTestId("dp-workflow-name")).toHaveValue(
    "Order totals",
  );
  await page.getByTestId("workflow-output-name").fill("order_totals");
  await page.getByTestId("add-table-shop.public.orders").click();
  await expect(page.getByTestId("workflow-canvas-code")).toContainText(
    "FROM orders",
  );
  // Nothing to publish before a run.
  await expect(page.getByTestId("dp-save-draft")).toHaveCount(0);
  await expect(page.getByTestId("dp-publish-on-run")).toBeChecked();
  await page.getByTestId("dp-submit").click();

  await expect
    .poll(() => pushed(page))
    .toMatch(new RegExp(`/workflows/${WORKFLOW.id}$`));
  const saved = workflows.find(({ method }) => /PATCH|PUT/.test(method))!.body!;
  expect(saved).toMatchObject({
    name: "Order totals",
    inputs: [{ name: "orders", assetId: "a-orders" }],
  });
  expect(to("/data-products")[0]!.body).toMatchObject({
    buildKind: "workflow",
    initialPort: {
      portName: "main",
      workflow: {
        workflowId: WORKFLOW.id,
        output: "order_totals",
        publishOnFirstRun: true,
      },
    },
  });
  expect(calls.some(({ path }) => /draft|publish/.test(path))).toBe(false);
});

test("shares a table a workflow has built already, and chosen columns of it", async ({
  mount,
  page,
}) => {
  const { calls, to } = await mockWorkflows(page);
  await page.route("**/data-products/external-target/*", (route) =>
    route.fulfill(
      json({
        assetId: "a-totals",
        sqlName: "nightly.totals",
        lineageCoverage: "table",
        builtFrom: [],
        builders: [],
        warnings: [],
        columns: ["country", "total", "svnr"].map((name) => ({
          column: {
            name,
            type: "text",
            floor: null,
            from: [],
            upstreams: [],
            traced: true,
          },
          restricted: name === "svnr",
          restrictedVia: null,
        })),
      }),
    ),
  );
  await mount(<CreateDataProductHarness />);
  await choose(page, "workflow");
  await page.getByTestId("dp-name").fill("Totals");
  await pickDomain(page, "Finance");
  await page.getByTestId("dp-workflow-existing").click();
  await expect(page.getByTestId("dp-submit")).toBeDisabled();
  const row = `dp-workflow-${WORKFLOW.id}`;
  await page.getByTestId(row).click();
  // Both of its tables, one of which would wait for a run.
  await expect(page.getByTestId("dp-publish-on-run")).toBeVisible();
  await page.getByTestId(`${row}-orders`).click();
  await expect(page.getByTestId("dp-publish-on-run")).toHaveCount(0);
  // Every column that may be shared, until somebody takes one away.
  await expect(page.getByTestId("dp-external-col-country")).toBeChecked();
  await expect(page.getByTestId("dp-external-col-svnr")).toBeDisabled();
  await expect(page.getByTestId("dp-external-search")).toHaveCount(0);
  await page.getByTestId("dp-external-col-total").click();
  await page.getByTestId("dp-submit").click();

  await expect.poll(() => pushed(page)).toMatch(/\/data-products\/dp-1/);
  expect(to("/data-products")[0]!.body).toMatchObject({
    initialPort: {
      portName: "main",
      publish: false,
      workflow: { workflowId: WORKFLOW.id, output: "totals" },
    },
  });
  expect(calls.find(({ path }) => path.endsWith("/draft"))!.body).toMatchObject(
    {
      external: { targetAssetId: "a-totals", columns: ["country"] },
    },
  );
  expect(calls.at(-1)!.path).toMatch(/\/publish$/);
});

test("takes tables of several workflows, but of none that builds another product", async ({
  mount,
  page,
}) => {
  const { calls, to } = await mockWorkflows(page);
  await mount(<CreateDataProductHarness />);
  await choose(page, "workflow");
  await page.getByTestId("dp-name").fill("Totals");
  await pickDomain(page, "Finance");
  await page.getByTestId("dp-workflow-existing").click();
  const list = page.getByTestId("dp-workflow-list");
  await expect(list).not.toContainText("Big joins");
  await expect(page.getByTestId(`dp-workflow-${TAKEN.id}`)).toBeDisabled();
  await expect(page.getByTestId(`dp-workflow-${TAKEN.id}-taken`)).toHaveText(
    "Builds Sales overview",
  );
  await page.getByTestId(`dp-workflow-${WORKFLOW.id}`).click();
  await page.getByTestId(`dp-workflow-${FREE.id}`).click();
  await expect(
    page
      .getByTestId("dp-workflow-designer")
      .getByTestId("dp-workflow-ports")
      .getByRole("listitem"),
  ).toHaveText([/^orders.*first run/, /^totals.*Built/, /^totals_2.*Built/]);
  await page.getByTestId("dp-submit").click();

  await expect.poll(() => pushed(page)).toMatch(/\/data-products\/dp-1/);
  expect(to("/data-products")[0]!.body).toMatchObject({
    initialPort: {
      portName: "orders",
      publish: false,
      workflow: { workflowId: WORKFLOW.id, publishOnFirstRun: true },
    },
  });
  expect(
    calls
      .filter(({ path }) => path.endsWith("/output-ports"))
      .map(({ body }) => body),
  ).toMatchObject([
    {
      portName: "totals",
      publish: false,
      workflow: { workflowId: WORKFLOW.id },
    },
    { portName: "totals_2", publish: false, workflow: { workflowId: FREE.id } },
  ]);
  // What is there already goes into one version; the other waits for a run.
  expect(calls.filter(({ path }) => /publish/.test(path))).toMatchObject([
    {
      path: "/data-products/dp-1/publish-version",
      body: { portIds: ["port-2", "port-3"] },
    },
  ]);
});

test("a Spark engine is set up without leaving the question", async ({
  mount,
  page,
}) => {
  const engines: object[] = [];
  const saved: Body[] = [];
  await mockWorkflows(page, {
    engines,
    capabilities: ["workflow.view", "workflow.manage", "source.manage"],
  });
  await page.route(/\/sources(\/sp-1.*)?$/, (route) => {
    const request = route.request();
    if (request.method() === "POST" && request.url().endsWith("/sources")) {
      saved.push(request.postDataJSON() as Body);
      engines.push({ id: "sp-1", name: "Lake Spark", address: "spark:15002" });
      return route.fulfill(json({ id: "sp-1" }));
    }
    return route.fulfill(json({ status: "SUCCESS", logs: [] }));
  });
  await mount(<CreateDataProductHarness />);
  await page.getByTestId("dp-kind-workflow_spark").click();
  await page.getByTestId("add-engine").click();
  const form = page.getByTestId("engine-form");
  await expect(form).not.toContainText(/detector|schedule|sampling/i);
  await form.getByRole("textbox", { name: /^name/i }).fill("Lake Spark");
  await form.getByRole("textbox", { name: /address/i }).fill("spark:15002");
  await form.getByRole("textbox", { name: /spark version/i }).fill("4.0.1");
  await form.getByTestId("engine-test-and-use").click();
  await expect(form).toHaveCount(0);
  expect(saved).toMatchObject([
    {
      name: "Lake Spark",
      type: "SPARK_CONNECT",
      config: { required: { address: "spark:15002", spark_version: "4.0.1" } },
    },
  ]);
  await page.getByTestId("dp-kind-continue").click();
  await expect(page.getByTestId("runs-on-sp-1")).toBeChecked();
});

test("says what a way needs before it can be chosen", async ({
  mount,
  page,
}) => {
  await mockWorkflows(page);
  await mount(<CreateDataProductHarness />);
  const next = page.getByTestId("dp-kind-continue");
  await page.getByTestId("dp-kind-workflow_spark").click();
  await expect(next).toBeDisabled();
  await expect(page.getByTestId("dp-kind-chooser")).toContainText(
    "no Spark engine",
  );
  await page.getByTestId("dp-kind-workflow").click();
  await expect(next).toBeEnabled();
});

test("Spark is chosen with the way, and which one after it", async ({
  mount,
  page,
}) => {
  await mockWorkflows(page, {
    engines: [{ id: "sp-1", name: "Lake Spark", address: "sc://spark" }],
  });
  await mount(<CreateDataProductHarness />);
  await choose(page, "workflow_spark");
  await expect(page.getByTestId("runs-on-sp-1")).toBeChecked();
  await expect(page.getByTestId("runs-on-classifyre")).toHaveCount(0);
});
