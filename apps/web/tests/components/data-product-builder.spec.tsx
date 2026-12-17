import * as React from "react";
import { expect, test } from "@playwright/experimental-ct-react";
import { DataProductBuilderHarness } from "./fixtures/data-product-builder-harness";

type CtPage = Parameters<Parameters<typeof test>[2]>[0]["page"];
type Saved = { spec: { tables: unknown[] }; sql: string; sqlEdited: boolean; baseVersion: number };

const NOW = "2026-12-17T09:00:00.000Z";
const TEAM = { id: "grp-finance", name: "Finance Data" };
const ALICE = { ref: "user:alice", name: "Alice" };

const consent = (status: string, reason: string) => ({
  status,
  reason,
  basisRole: null,
  basis: null,
  deciders: status === "pending" ? [{ ref: "user:olga", name: "Olga" }] : [],
  requestedBy: null,
  requestedAt: null,
  decidedBy: null,
  decidedAt: null,
  note: null,
  canDecide: false,
});

const table = (assetId: string, sqlName: string, sourceId: string) => ({
  assetId,
  sourceId,
  name: sqlName.split(".").pop(),
  schema: sqlName.split(".")[1],
  table: sqlName.split(".")[2],
  sqlName,
  queryable: true,
  canQuery: true,
  columns: [
    { name: "id", type: "BIGINT", isPrimaryKey: true, nullable: false },
    { name: "amount", type: "NUMERIC", nullable: true },
  ],
});

const CATALOG = {
  canQueryAll: true,
  limits: { maxRows: 1000, timeoutSeconds: 60, exportMaxRows: 10000 },
  sources: [
    {
      id: "s-shop",
      name: "Shop",
      type: "POSTGRESQL",
      sqlName: "shop",
      queryable: true,
      tables: [
        table("a-orders", "shop.public.orders", "s-shop"),
        table("a-payroll", "shop.public.payroll", "s-shop"),
      ],
    },
    {
      id: "s-products",
      name: "Data Products",
      type: "DATA_PRODUCT",
      sqlName: "products",
      queryable: true,
      tables: [
        table("a-regions", "products.regions.main", "s-products"),
        table("a-own", "products.revenue.main", "s-products"),
      ],
    },
  ],
  relations: [],
};

const OPTIONS = [
  ["a-orders", "catalog_asset", consent("not_required", "ungoverned")],
  ["a-payroll", "governed_asset", consent("pending", "awaiting_owner")],
  ["a-regions", "upstream_output_port", consent("auto_approved", "group_role")],
].map(([assetId, kind, c]) => ({ assetId, kind, consent: c, blocked: false, problem: null }));

const input = (assetId: string, sqlName: string, c: object) => ({
  id: null,
  outputPortId: "port-1",
  outputPortName: "main",
  inputKind: "governed_asset",
  assetId,
  sqlName,
  name: sqlName,
  sourceId: "s-shop",
  sourceName: "Shop",
  answeredBy: [],
  groupCanQuery: true,
  groupRows: "all",
  youGovern: false,
  blocked: false,
  blockedReason: null,
  consent: c,
});

function product(draft: object, overrides: object = {}) {
  return {
    id: "dp-1",
    slug: "revenue",
    name: "Revenue",
    domain: "finance",
    description: "",
    intendedAudience: "",
    owner: ALICE,
    owningGroup: TEAM,
    lifecycleStatus: "draft",
    badge: "none",
    currentVersion: "0.0.0",
    healthStatus: "healthy",
    healthSummary: {
      totalPorts: 1,
      healthyPorts: 0,
      failingQualityPorts: 0,
      blockedPorts: 0,
      unavailablePorts: 0,
      updatedAt: NOW,
    },
    sqlGatewayOpen: false,
    tags: [],
    outputPortCount: 1,
    inputPortCount: 0,
    canQuery: true,
    canClaim: false,
    context: {},
    glossaryTerms: [],
    slaMetadata: {},
    stewards: [],
    promotedAt: null,
    certifiedAt: null,
    outputPorts: [
      {
        id: "port-1",
        dataProductId: "dp-1",
        portName: "main",
        displayName: "main",
        description: "",
        portType: "live_sql",
        backingAssetId: null,
        isPublished: false,
        hasUnpublishedChanges: true,
        sqlName: "products.revenue.main",
        owningGroup: TEAM,
        sqlDefinition: null,
        sourceAssetId: null,
        selectedColumns: [],
        revision: 0,
        isRequiredForHealth: true,
        sqlGatewayOverride: null,
        runtimeStatus: "draft",
        unavailableWhy: null,
        canQuery: false,
        columnCount: 0,
        maskedColumnCount: 0,
        inputCount: 0,
        columns: [],
        inputs: [],
        sampleQueries: [],
        context: {},
        draft,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ],
    inputPorts: [],
    grants: [],
    accessRequests: [],
    versions: [],
    certificationGate: { passed: false, checks: [] },
    createdBy: ALICE,
    createdAt: NOW,
    updatedAt: NOW,
    canEdit: true,
    canManage: true,
    canCertify: false,
    ...overrides,
  };
}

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
  answer: { product: object; save?: (body: Saved, nth: number) => { status: number; body: object } },
) {
  const saved: Saved[] = [];
  const published: string[] = [];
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
    if (path === "/data-products/dp-1") return route.fulfill(json(answer.product));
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
  return { saved, published };
}

test("pulls a table in, saves the draft and asks its owner on publish", async ({ mount, page }) => {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("console", (message) => {
    if (message.text().includes("while rendering")) errors.push(message.text());
  });
  const { saved, published } = await mockApi(page, { product: product(EMPTY_DRAFT) });
  await mount(<DataProductBuilderHarness />);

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
  const row = page.getByTestId("dp-input-shop.public.payroll");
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
  await mount(<DataProductBuilderHarness />);
  await page.getByTestId("add-table-shop.public.orders").click();
  await expect(page.getByTestId("dp-builder-reload")).toBeVisible();
  await page.getByTestId("add-table-shop.public.payroll").click();
  await page.waitForTimeout(1_200);
  expect(saved).toHaveLength(1);
  await expect(page.getByTestId("dp-builder-publish")).toBeDisabled();

  // Reloading drops the canvas on screen and shows the stored draft.
  await page.getByTestId("dp-builder-reload").click();
  await expect(page.getByTestId("dp-builder-reload")).toHaveCount(0);
  await expect(page.getByTestId("schema-canvas-empty")).toBeVisible();
});

test("SQL written by hand stays until it is rebuilt from the canvas", async ({ mount, page }) => {
  const spec = {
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
  const { saved } = await mockApi(page, {
    product: product({
      ...EMPTY_DRAFT,
      spec,
      sql: "SELECT count(*) AS n FROM shop.public.orders",
      sqlEdited: true,
    }),
  });
  await mount(<DataProductBuilderHarness />);
  await expect(page.getByTestId("dp-builder-hand-sql")).toBeVisible();

  // A canvas change is kept, the SQL is not touched.
  await page.getByTestId("add-table-shop.public.payroll").click();
  await expect.poll(() => saved.length).toBe(1);
  expect(saved[0]).toMatchObject({
    sql: "SELECT count(*) AS n FROM shop.public.orders",
    sqlEdited: true,
  });

  await page.getByTestId("dp-builder-rebuild").click();
  await page.getByTestId("dp-builder-rebuild-confirm").click();
  await expect.poll(() => saved.at(-1)?.sqlEdited).toBe(false);
  // Two tables that are not joined yet: both stay inputs, and the SQL tab
  // says what is missing.
  expect(saved.at(-1)!.spec.tables).toHaveLength(2);
  await expect(page.getByTestId("sql-diagnostic-disconnected_table")).toBeVisible();
  await expect(page.getByTestId("dp-builder-publish")).toBeDisabled();
});

test("a proposal can be drafted but not published", async ({ mount, page }) => {
  await mockApi(page, {
    product: product(EMPTY_DRAFT, { lifecycleStatus: "proposed", owningGroup: null }),
  });
  await mount(<DataProductBuilderHarness />);
  await expect(page.getByTestId("add-table-shop.public.orders")).toBeVisible();
  await expect(page.getByTestId("dp-builder-publish")).toHaveCount(0);
});
