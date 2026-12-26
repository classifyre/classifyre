import * as React from "react";
import { expect, test } from "@playwright/experimental-ct-react";
import {
  EngineSourceHarness,
  MakeDataProductHarness,
  SourcesTableHarness,
  WorkflowFactsHarness,
} from "./fixtures/engine-source-harness";

type CtPage = Parameters<Parameters<typeof test>[2]>[0]["page"];

const SPARK = {
  id: "spark-1",
  name: "Analytics",
  type: "SPARK_CONNECT",
  runnerStatus: "PENDING",
  latestRunner: null,
  engineConnection: { address: "spark.company.com:443", version: "4.0" },
  createdAt: "2026-12-01T10:00:00Z",
  updatedAt: "2026-12-01T10:00:00Z",
  scheduleEnabled: false,
};
const SHOP = {
  ...SPARK,
  id: "db-1",
  name: "Shop database",
  type: "POSTGRESQL",
  engineConnection: null,
};

/** `failures`: how often the list of workflows is refused before it answers. */
async function mockApi(page: CtPage, { failures = 0 } = {}) {
  const lists: string[] = [];
  const bulk: unknown[] = [];
  await page.route(/\/api\//, (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const json = (body: unknown, status = 200) =>
      route.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    if (/\/me$/.test(url.pathname))
      return json({ capabilities: ["source.view", "workflow.view"] });
    if (/\/workflows$/.test(url.pathname)) {
      lists.push(url.search);
      if (lists.length <= failures) return json({ message: "Not now" }, 500);
      return json([
        {
          id: "w-1",
          name: "Totals",
          inputs: [],
          outputs: [{ name: "totals" }],
          owner: {},
          sourceId: "r-1",
          publishedAt: "2026-12-24T10:00:00Z",
          updatedAt: "2026-12-24T10:00:00Z",
        },
      ]);
    }
    if (/\/bulk-run$|\/bulk\/run$|run/.test(url.pathname)) {
      bulk.push(request.postDataJSON());
      return json({ startedCount: 1, ids: ["db-1"], skipped: [] });
    }
    if (/sources/.test(url.pathname) && request.method() === "POST")
      return json({
        items: [SHOP, SPARK],
        total: 2,
        scannedTotal: 1,
        skip: 0,
        limit: 25,
        totals: { total: 1, healthy: 0, errors: 0, running: 0 },
      });
    return json({ items: [], total: 0, skip: 0, limit: 20 });
  });
  return { lists, bulk };
}

const ON_SOURCE = { hooksConfig: { pathname: "/shop/sources/spark-1" } };

test("asks the server for the workflows on this Spark, and again after a failure", async ({
  mount,
  page,
}) => {
  const { lists } = await mockApi(page, { failures: 1 });
  const component = await mount(
    <EngineSourceHarness address="spark.company.com:443" />,
    ON_SOURCE,
  );
  const workflows = component.getByTestId("engine-workflows");
  await expect(workflows.getByTestId("load-failed")).toBeVisible();
  await workflows.getByRole("button", { name: "Retry" }).click();
  await expect(workflows.getByRole("link", { name: "Totals" })).toBeVisible();
  // It holds nothing itself: the way to the tables leads to where they are.
  await expect(
    workflows.getByRole("link", { name: "Results" }),
  ).toHaveAttribute("href", "/shop/sources/r-1?tab=assets");
  await expect(component.getByRole("tab")).toHaveText(["Overview"]);
  expect(new Set(lists)).toEqual(new Set(["?engineSourceId=spark-1"]));
  await expect(component.getByTestId("source-configuration")).toContainText(
    "spark.company.com:443",
  );
});

test("tells a viewer when it was created, and that the address is not for them", async ({
  mount,
  page,
}) => {
  await mockApi(page);
  const component = await mount(<EngineSourceHarness />, ON_SOURCE);
  const settings = component.getByTestId("source-configuration");
  await expect(settings).toContainText("Created");
  await expect(settings).toContainText(
    "shown to people who can change this source",
  );
  await expect(settings).not.toContainText("Encrypted");
});

test("a Spark source is listed with its address, and is not part of a selection", async ({
  mount,
  page,
}) => {
  const { bulk } = await mockApi(page);
  const component = await mount(<SourcesTableHarness />, {
    hooksConfig: { pathname: "/shop/sources" },
  });
  const cell = component.getByTestId("source-engine-connection");
  await expect(cell).toContainText("spark.company.com:443");
  await expect(cell).toContainText("4.0");
  await expect(
    component.getByRole("checkbox", { name: "Select source Shop database" }),
  ).toBeVisible();
  await expect(
    component.getByRole("checkbox", { name: "Select source Analytics" }),
  ).toHaveCount(0);

  await component.getByRole("checkbox", { name: /Select all sources/ }).click();
  await expect(component).toContainText("All 1 matching sources selected");
  await component.getByRole("button", { name: /run/i }).first().click();
  await expect
    .poll(() => bulk.at(-1))
    .toMatchObject({
      filters: { scanned: true },
    });
});

test("a workflow says what it runs on and leads to its results", async ({
  mount,
  page,
}) => {
  await mockApi(page);
  const component = await mount(<WorkflowFactsHarness onSpark />, {
    hooksConfig: { pathname: "/shop/workflows/w-1" },
  });
  await expect(
    component.getByRole("link", { name: "Analytics" }),
  ).toHaveAttribute("href", "/shop/sources/spark-1");
  for (const [name, tab] of [
    ["Assets", "assets"],
    ["Findings", "findings"],
    ["Connections", "connections"],
  ] as const)
    await expect(component.getByRole("link", { name })).toHaveAttribute(
      "href",
      `/shop/sources/s-1?tab=${tab}`,
    );
  await component.update(<WorkflowFactsHarness onSpark={false} />);
  await expect(component.getByTestId("workflow-engine")).toHaveText(
    "Runs on: Classifyre",
  );
  await expect(component.getByTestId("workflow-results-links")).toHaveCount(0);
});

test("a workflow becomes a Data Product, or more of one it builds", async ({
  mount,
  page,
}) => {
  await page.route(/\/api\//, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        editableProducts: [
          { id: "p-1", name: "Sales", buildKind: "workflow", domains: [] },
          { id: "p-2", name: "By SQL", buildKind: "live_sql", domains: [] },
        ],
        groups: [],
        domains: [],
      }),
    }),
  );
  const component = await mount(<MakeDataProductHarness builds={null} />);
  await component.getByTestId("workflow-make-product").click();
  await expect(page.getByTestId("workflow-new-product")).toHaveAttribute(
    "href",
    "/shop/data-products/new?kind=workflow&workflow=w-1",
  );
  await expect(page.getByTestId("workflow-add-to-p-1")).toHaveAttribute(
    "href",
    "/shop/data-products/new?product=p-1&workflow=w-1",
  );
  await expect(page.getByTestId("workflow-add-to-p-2")).toHaveCount(0);
  await component.update(
    <MakeDataProductHarness builds={{ id: "p-1", name: "Sales" }} />,
  );
  await expect(page.getByTestId("workflow-share-more")).toHaveAttribute(
    "href",
    "/shop/data-products/new?product=p-1&workflow=w-1",
  );
});
