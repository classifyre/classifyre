import * as React from "react";
import { expect, test } from "@playwright/experimental-ct-react";
import {
  GlossaryMapHarness,
  OssieExportHarness,
  TermEditorHarness,
  TermPropertiesHarness,
} from "./fixtures/glossary-model-harness";
import { json } from "./fixtures/data-products";
import { signedInAs } from "./fixtures/signed-in";

type CtPage = Parameters<Parameters<typeof test>[2]>[0]["page"];

const SCHEME = { id: "s1", key: "shop", name: "Shop", color: "#c2410c" };
const property = (name: string, over: object = {}) => ({
  id: `p-${name}`,
  name,
  label: name[0]!.toUpperCase() + name.slice(1).replace("_", " "),
  description: null,
  valueTerm: null,
  baseType: "TEXT",
  reading: null,
  readsAs: `has ${name}`,
  multiplicity: "ONE",
  identifies: false,
  required: false,
  status: "APPROVED",
  origin: "MANUAL",
  createdBy: null,
  from: null,
  rules: [],
  ...over,
});
const object = (id: string, properties: object[] = [], over: object = {}) => ({
  id,
  key: id,
  term: id[0]!.toUpperCase() + id.slice(1),
  modelKind: "OBJECT",
  status: "APPROVED",
  scheme: SCHEME,
  definition: null,
  origin: "MANUAL",
  identified: true,
  broader: [],
  properties,
  ...over,
});
const CUSTOMER = object("customer", [
  property("number", { identifies: true, required: true }),
  property("region", {
    rules: ["Region != null"],
    status: "DRAFT",
    reading: "{object} belongs to {value}",
    readsAs: "Customer belongs to Region",
  }),
]);
const ORDER = object("order", [
  property("number", { id: "p-order-number", identifies: true }),
  property("ordered_by", {
    baseType: null,
    valueTerm: { id: "customer", key: "customer", term: "Customer" },
    reading: "{object} is ordered by {value}",
    readsAs: "Order is ordered by Customer",
  }),
]);
const HELD = [
  {
    termKey: "customer",
    term: "Customer",
    properties: [
      {
        id: "p-number",
        name: "number",
        label: "Number",
        column: "customer_id",
      },
    ],
    product: { id: "dp-1", slug: "orders", name: "Orders" },
    table: {
      id: "t-1",
      name: "customers",
      label: "Customers",
      sqlName: "products.orders.customers",
    },
  },
];
const EDITOR = ["glossary.view", "glossary.edit", "glossary.approve"];

/** The glossary's API; `calls` are the writes. */
async function mockApi(
  page: CtPage,
  {
    objects = [CUSTOMER, ORDER] as object[],
    capabilities = EDITOR,
    held = HELD as object[],
    fail = false,
  } = {},
) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  const state = { fail };
  await page.route("**/api/**", (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace(
      /^.*\/api(\/shop)?/,
      "",
    );
    if (request.method() !== "GET") {
      calls.push({
        method: request.method(),
        path,
        body: request.postDataJSON(),
      });
      return route.fulfill(json({ ...property("saved"), modelKind: null }));
    }
    if (path === "/glossary/model") {
      return state.fail
        ? route.fulfill(json({ message: "The database is away." }, 503))
        : route.fulfill(
            json({
              total: objects.length,
              objects,
              valueTypes: [
                {
                  id: "v1",
                  key: "net-amount",
                  term: "Net amount",
                  modelKind: "VALUE",
                  status: "APPROVED",
                  definition: null,
                  baseType: "DECIMAL",
                },
              ],
            }),
          );
    }
    if (path === "/glossary/schemes") return route.fulfill(json([SCHEME]));
    if (path === "/data-products/held-objects") {
      return route.fulfill(json(held));
    }
    if (path === "/glossary/terms/customer/properties") {
      return route.fulfill(
        json({
          term: { id: "customer", key: "customer", term: "Customer" },
          identified: true,
          baseType: null,
          usedBy: [],
          rules: ["{Customer} is active"],
          properties: [
            ...CUSTOMER.properties,
            property("birthday", {
              baseType: "DATE",
              from: { id: "person", key: "person", term: "Person" },
            }),
          ],
        }),
      );
    }
    return route.fulfill(json({ message: `not mocked: ${path}` }, 404));
  });
  await signedInAs(page, capabilities);
  return { calls, state };
}

const MODEL = {
  hooksConfig: { search: "?tab=map&layout=model", pathname: "/shop/glossary" },
};

test("draws the objects, and the rail says what is known about one", async ({
  mount,
  page,
}) => {
  await mockApi(page);
  const view = await mount(<GlossaryMapHarness />, MODEL);
  await expect(view.getByTestId("model-object-order")).toBeVisible();
  await expect(view.getByText("is ordered by", { exact: true })).toBeVisible();
  await view.getByTestId("model-object-customer").click();
  const rail = view.getByTestId("model-rail");
  await expect(rail).toContainText("Customer belongs to Region");
  await expect(rail).toContainText("Proposed");
  await expect(rail.getByTestId("held-by")).toContainText("Orders › Customers");
  expect(page.url()).toContain("concept=customer");
});

test("a line from one box to another asks for the property", async ({
  mount,
  page,
}) => {
  const { calls } = await mockApi(page);
  const view = await mount(<GlossaryMapHarness />, MODEL);
  const from = view
    .getByTestId("model-object-customer")
    .locator('.react-flow__handle[data-handleid*="number"]')
    .first();
  await expect(from).toBeAttached();
  const start = (await from.boundingBox())!;
  const end = (await view.getByTestId("model-object-order").boundingBox())!;
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(end.x + 60, end.y + 18, { steps: 8 });
  await page.mouse.up();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByTestId("property-value")).toContainText("Order");
  await dialog.getByLabel("Property", { exact: true }).fill("First order");
  await dialog.getByLabel("Reads as").fill("began with");
  await dialog.getByTestId("property-save").click();
  await expect(dialog).toBeHidden();
  expect(calls).toMatchObject([
    {
      method: "POST",
      path: "/glossary/terms/customer/properties",
      body: {
        label: "First order",
        valueTerm: "order",
        baseType: null,
        reading: "{object} began with {value}",
      },
    },
  ]);
});

test("the list says the same in words, and is what a phone opens", async ({
  mount,
  page,
}) => {
  await mockApi(page);
  await page.setViewportSize({ width: 390, height: 800 });
  const view = await mount(<GlossaryMapHarness />, MODEL);
  const row = view.getByTestId("model-row-order");
  await expect(row).toContainText("Order is ordered by Customer");
  await expect(view.getByTestId("model-row-customer")).toContainText(
    "Orders › Customers",
  );
  await view.getByTestId("model-search").fill("ordered");
  await expect(view.getByTestId("model-row-customer")).toBeHidden();
  await view.getByTestId("model-search").fill("nothing like it");
  await expect(view.getByText("Search for another name")).toBeVisible();
});

test("200 objects are drawn, and more ask for a scheme", async ({
  mount,
  page,
}) => {
  const many = (count: number) =>
    Array.from({ length: count }, (_, i) =>
      object(`thing${i}`, [
        property("number", { id: `n${i}`, identifies: true }),
        ...(i
          ? [
              property("parent", {
                id: `r${i}`,
                baseType: null,
                valueTerm: { id: `thing${(i - 1) >> 1}` },
              }),
            ]
          : []),
      ]),
    );
  await mockApi(page, { objects: many(200) });
  const view = await mount(<GlossaryMapHarness />, MODEL);
  await expect(view.locator(".react-flow__node").first()).toBeVisible();
  // Moving the drawing stays smooth: no frame of a drag takes long.
  const pane = (await view.getByTestId("model-canvas").boundingBox())!;
  await page.evaluate(() => {
    const frames: number[] = [];
    let last = performance.now();
    const tick = (now: number) => {
      frames.push(now - last);
      last = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    (window as unknown as { frames: number[] }).frames = frames;
  });
  await page.mouse.move(pane.x + pane.width / 2, pane.y + pane.height - 8);
  await page.mouse.down();
  await page.mouse.move(pane.x + pane.width / 2 - 300, pane.y + 200, {
    steps: 40,
  });
  await page.mouse.up();
  const frames = await page.evaluate(
    () => (window as unknown as { frames: number[] }).frames,
  );
  const median = [...frames].sort((a, b) => a - b)[frames.length >> 1]!;
  expect(median).toBeLessThan(50);
  await view.unmount();

  await page.unrouteAll();
  await mockApi(page, { objects: many(201) });
  const more = await mount(<GlossaryMapHarness />, MODEL);
  await expect(more.getByText("too many for one drawing")).toBeVisible();
  await more.getByRole("button", { name: "Show as list" }).click();
  await expect(more.getByTestId("model-row-thing200")).toBeAttached();
});

test("an empty glossary offers the first object", async ({ mount, page }) => {
  await mockApi(page, { objects: [] });
  const view = await mount(<GlossaryMapHarness />, MODEL);
  await expect(view.getByText("No business objects yet")).toBeVisible();
  await expect(view.getByTestId("model-add")).toBeVisible();
});

test("business objects come from a file, as drafts and after a check", async ({
  mount,
  page,
}) => {
  await mockApi(page, { objects: [] });
  const sent: Record<string, unknown>[] = [];
  let refuse = true;
  await page.route("**/glossary/import", (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    sent.push(body);
    return refuse
      ? route.fulfill(
          json(
            { message: "old", code: "old_version", details: ["It says 0.1.1"] },
            400,
          ),
        )
      : route.fulfill(
          json({
            dryRun: body.dryRun,
            counts: {},
            items: [
              { row: 1, term: "Region", action: "create" },
              {
                row: 2,
                term: "Customer",
                action: "conflict",
                reason: "It is a value type here.",
              },
            ],
            properties: [
              { term: "Order", label: "Ordered by", action: "create" },
            ],
            relations: [],
            notes: ["2 rules are kept."],
          }),
        );
  });
  const view = await mount(<GlossaryMapHarness />, MODEL);
  await view.getByRole("button", { name: "Import" }).click();
  const dialog = page.getByTestId("glossary-import");
  await expect(dialog).toContainText("always arrive as drafts");
  await expect(dialog.getByTestId("glossary-import-check")).toBeDisabled();
  const file = {
    name: "shop.ontology.yaml",
    mimeType: "application/yaml",
    buffer: Buffer.from("version: 0.3.0.dev0\nname: shop\n"),
  };
  await dialog.getByTestId("glossary-import-file").setInputFiles(file);
  await expect(dialog).toContainText("shop.ontology.yaml");
  await dialog.getByTestId("glossary-import-check").click();
  const problem = dialog.getByTestId("file-import-problem");
  await expect(problem).toContainText("older version of Ossie");
  await expect(problem).toContainText("It says 0.1.1");

  refuse = false;
  await dialog.getByTestId("glossary-import-check").click();
  await expect(dialog.getByTestId("import-row-left_out")).toContainText(
    "It is a value type here.",
  );
  await expect(dialog.getByTestId("file-import-report")).toContainText(
    "Ordered by (Order)",
  );
  await expect(dialog).toContainText("2 rules are kept.");
  await expect(problem).toHaveCount(0);
  await dialog.getByTestId("glossary-import-run").click();
  await expect(dialog).toHaveCount(0);
  expect(sent.map(({ format, dryRun }) => [format, dryRun])).toEqual([
    ["ossie", true],
    ["ossie", true],
    ["ossie", false],
  ]);
});

test("a reader of an empty glossary is offered nothing", async ({
  mount,
  page,
}) => {
  await mockApi(page, { objects: [], capabilities: ["glossary.view"] });
  const reader = await mount(<GlossaryMapHarness />, MODEL);
  await expect(reader.getByText("No business objects yet")).toBeVisible();
  await expect(
    reader.getByRole("button", { name: "Add business object" }),
  ).toHaveCount(0);
});

test("a failed load says so and tries again", async ({ mount, page }) => {
  const { state } = await mockApi(page, { fail: true });
  const view = await mount(<GlossaryMapHarness />, MODEL);
  await expect(view.getByTestId("load-failed")).toBeVisible();
  state.fail = false;
  await view.getByTestId("load-failed").getByRole("button").click();
  await expect(view.getByTestId("model-object-order")).toBeVisible();
});

test("the tab lists own, inherited and proposed properties", async ({
  mount,
  page,
}) => {
  const { calls } = await mockApi(page);
  const tab = await mount(<TermPropertiesHarness />, {
    hooksConfig: { pathname: "/shop/glossary/terms/customer" },
  });
  await expect(tab.getByTestId("property-number")).toContainText(
    "Always there",
  );
  // Inherited: changed where it comes from.
  const inherited = tab.getByTestId("property-birthday");
  await expect(inherited).toContainText("Person");
  await expect(inherited.getByRole("button")).toHaveCount(0);
  await expect(tab.getByTestId("held-by")).toContainText(
    "Number → customer_id",
  );
  await tab
    .getByTestId("property-region")
    .getByRole("button", { name: /Accept|Approve/ })
    .click();
  await expect.poll(() => calls.length).toBe(1);
  // As the review queue names it.
  expect(calls[0]).toMatchObject({
    method: "POST",
    path: "/glossary/proposals/decide",
    body: { kind: "PROPERTY", id: "draft:p-region", decision: "accept" },
  });
  // What a file brought and nobody runs.
  await expect(tab.getByTestId("property-region")).toContainText(
    "Region != null",
  );
  await expect(tab.getByTestId("term-rules")).toContainText(
    "{Customer} is active",
  );
});

test("a new business object says what tells one from another", async ({
  mount,
  page,
}) => {
  const { calls } = await mockApi(page);
  await mount(<TermEditorHarness />, {
    hooksConfig: { pathname: "/shop/glossary" },
  });
  const dialog = page.getByRole("dialog");
  await dialog.locator("#term-name").fill("Shop");
  await dialog.getByTestId("term-model-OBJECT").click();
  await dialog.getByTestId("term-identity").getByRole("textbox").fill("Code");
  await dialog.getByTestId("property-value").click();
  await page.getByRole("option", { name: "Text", exact: true }).click();
  await dialog.getByRole("button", { name: /^(Save|Add|Create)/ }).click();
  await expect.poll(() => calls.length).toBe(1);
  expect(calls[0]!.body).toMatchObject({
    term: "Shop",
    modelKind: "OBJECT",
    properties: [
      { label: "Code", baseType: "TEXT", valueTerm: null, identifies: true },
    ],
  });
});

test("a scheme can be taken along as Ossie, if something is approved", async ({
  mount,
  page,
}) => {
  await signedInAs(page, ["glossary.view"]);
  await page.route("**/glossary/schemes", (route) =>
    route.fulfill(json([SCHEME, { ...SCHEME, id: "s2", name: "Old" }])),
  );
  await page.route("**/glossary/export**", (route) => {
    const scheme = new URL(route.request().url()).searchParams.get("schemeId");
    return scheme === "s2"
      ? route.fulfill(
          json({ message: "nothing", code: "NO_BUSINESS_OBJECTS" }, 409),
        )
      : route.fulfill({
          contentType: "application/yaml",
          body: `name: ${scheme ?? "glossary"}\n`,
        });
  });
  await mount(<OssieExportHarness />);
  await expect(page.getByTestId("file-preview")).toHaveText("name: glossary");
  await page.getByLabel("Scheme").click();
  await page.getByRole("option", { name: "Shop" }).click();
  await expect(page.getByTestId("file-preview")).toHaveText("name: s1");
  const download = page.waitForEvent("download");
  await page.getByTestId("file-download").click();
  expect((await download).suggestedFilename()).toBe("shop.ontology.yaml");
  await page.getByLabel("Scheme").click();
  await page.getByRole("option", { name: "Old" }).click();
  await expect(page.getByRole("status")).toContainText(
    "no approved business object",
  );
  await expect(page.getByTestId("file-download")).toBeDisabled();
});
