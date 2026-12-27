import * as React from "react";
import { expect, test } from "@playwright/experimental-ct-react";
import { DataProductDetailHarness } from "./fixtures/data-product-pages-harness";
import {
  CATALOG,
  consent,
  input,
  json,
  livePort,
  NOW,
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

const version = (id: string, number: string, state: string, over = {}) => ({
  id,
  version: number,
  state,
  changeSummary: `About ${number}`,
  ports: [
    {
      id: "port-1",
      portName: "main",
      displayName: "Main",
      sqlName:
        state === "available"
          ? `products.revenue.main_v${number.replaceAll(".", "_")}`
          : null,
      assetId: state === "available" ? "a-kept" : null,
      sql: `SELECT '${number}' AS v`,
      columns: [{ name: "id", type: "BIGINT" }],
      inputs: [{ assetId: "a-orders", sqlName: "shop.public.orders" }],
    },
  ],
  metricChanges: [],
  canServe: true,
  mainSince: NOW,
  mainUntil: state === "main" ? null : NOW,
  usage: { days: 30, reads: 7, readers: 2, previous: 0, perDay: [3, 4] },
  lastReadAt: NOW,
  publishedBy: null,
  publishedAt: NOW,
  ...over,
});
const VERSIONS = [
  version("v-3", "1.2.0", "main"),
  version("v-2", "1.1.0", "available"),
  version("v-1", "1.0.0", "retired", { canServe: false, lastReadAt: null }),
];
const NEXT = {
  version: "2.0.0",
  bump: "major",
  breaking: true,
  brokenMetrics: [],
  brokenLinks: [],
  ports: [
    {
      id: "port-1",
      portName: "main",
      isNew: false,
      changes: {
        breaking: true,
        removedColumns: ["amount"],
        typeChangedColumns: [],
        addedColumns: [],
        recommendedBump: "major",
      },
      problems: [],
      waitingFor: [],
    },
  ],
};
const VERSIONED = {
  currentVersion: "1.2.0",
  versions: VERSIONS,
  outputPorts: [
    {
      ...MAIN,
      hasUnpublishedChanges: true,
      draft: {
        ...(DRAFT.draft as unknown as object),
        sql: "SELECT id FROM shop.public.orders",
      },
    },
  ],
};

/** Answers every call; the resources asked for in the audit log are kept. */
async function mockApi(
  page: CtPage,
  grants: object[] = [],
  overrides: object = {},
  visitor = false,
) {
  const audited: string[][] = [];
  const lifecycle: object[] = [];
  const queries: string[] = [];
  const calls: { path: string; body: unknown }[] = [];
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
              ...overrides,
            },
          ),
        ),
      );
    }
    if (has("/tenant")) return route.fulfill(json({ visitor }));
    if (has("/data-query/catalog")) return route.fulfill(json(CATALOG));
    if (url.pathname.includes("/audit")) {
      audited.push(url.searchParams.getAll("resource"));
      return route.fulfill(json({ items: [], events: [], nextCursor: null }));
    }
    if (has("/query-runs") && route.request().method() === "POST") {
      queries.push(route.request().postData() ?? "");
      return route.fulfill(json({ message: "no rows here" }, 500));
    }
    if (has("/versions/next")) return route.fulfill(json(NEXT));
    if (
      has("/publish-version") ||
      /\/versions\/v-\d\/\w+$/.test(url.pathname)
    ) {
      calls.push({
        path: url.pathname.split("/dp-1/")[1]!,
        body: route.request().postDataJSON(),
      });
      const after = product({}, { lifecycleStatus: "active", ...overrides });
      return route.fulfill(
        json(
          has("/publish-version")
            ? { published: true, waitingFor: [], product: after }
            : after,
        ),
      );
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
  return { audited, lifecycle, queries, calls };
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
  await expect
    .poll(() => new URL(page.url()).search)
    .toBe("?tab=ports&port=main&view=overview");
  // The same views as a table in Query data, but access is on the product.
  const views = page.locator('[data-testid^="asset-subtab-"]');
  await expect(views.first()).toHaveText("Overview");
  await expect(views.last()).toHaveText("Data");
  await expect(page.getByTestId("asset-subtab-activity-a-own")).toBeVisible();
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

test("live ports come first, every tab is in the URL, and rows load only on Data", async ({
  mount,
  page,
}) => {
  const { queries } = await mockApi(page);
  await mount(<DataProductDetailHarness />, {
    hooksConfig: { search: "tab=ports" },
  });
  const search = () => new URL(page.url()).search;
  const strip = page.getByTestId("dp-port-tabs");
  await expect(strip.getByRole("tab")).toHaveText([
    "main",
    "regions",
    "by_month (draft)",
  ]);
  // Also the tab that opened by itself.
  await expect.poll(search).toBe("?tab=ports&port=main&view=overview");
  await strip.getByRole("tab", { name: "regions" }).click();
  await expect.poll(search).toBe("?tab=ports&port=regions&view=overview");
  await page.getByTestId("asset-subtab-activity-a-regions").click();
  await expect.poll(search).toBe("?tab=ports&port=regions&view=activity");
  await expect(page.getByTestId("asset-activity")).toBeVisible();
  expect(queries).toHaveLength(0);

  await page.getByTestId("asset-subtab-data-a-regions").click();
  await expect.poll(() => queries.length).toBe(1);
  // Coming back does not read them again.
  await page.getByTestId("asset-subtab-overview-a-regions").click();
  await page.getByTestId("asset-subtab-data-a-regions").click();
  expect(queries).toHaveLength(1);

  await strip.getByRole("tab", { name: "by_month" }).click();
  await expect.poll(search).toBe("?tab=ports&port=by_month&view=definition");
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

test("a visitor looks, and is offered nothing that needs an account", async ({
  mount,
  page,
}) => {
  await mockApi(page, [], {}, true);
  await mount(<DataProductDetailHarness />, {
    hooksConfig: { search: "tab=access" },
  });
  // A link to the access tab opens the overview instead.
  await expect(page.getByRole("tab", { name: "Overview" })).toHaveAttribute(
    "data-state",
    "active",
  );
  await expect(page.getByTestId("dp-tab-ports")).toBeVisible();
  await expect(page.getByTestId("dp-tab-access")).toHaveCount(0);
  await expect(page.getByTestId("dp-export-odps-btn")).toHaveCount(0);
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
  // Retiring is a stage of the product, not a button of its own.
  await expect(page.getByTestId("dp-retire-btn")).toHaveCount(0);
  await page.getByTestId("dp-lifecycle-btn").click();
  const dialog = page.getByTestId("dp-lifecycle-dialog");
  await expect(dialog.getByRole("combobox")).toHaveCount(0);
  await expect(dialog.getByRole("radio", { name: /Active/ })).toBeChecked();
  await expect(page.getByTestId("dp-lifecycle-save")).toBeDisabled();
  await dialog.getByRole("radio", { name: /Retired/ }).click();
  await expect(page.getByTestId("dp-retire-note")).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  expect(lifecycle).toHaveLength(0);

  await page.getByTestId("dp-lifecycle-btn").click();
  // Closing it forgot the choice.
  await expect(dialog.getByRole("radio", { name: /Active/ })).toBeChecked();
  await dialog.getByRole("radio", { name: /Retired/ }).click();
  await page.getByTestId("dp-lifecycle-save").click();
  await expect.poll(() => lifecycle).toEqual([{ lifecycleStatus: "retired" }]);
  await expect(page.getByTestId("dp-edit-btn")).toHaveCount(0);
});

test("the checks for certifying are on the overview, and say why the badge is closed", async ({
  mount,
  page,
}) => {
  await mockApi(page, [], {
    certificationGate: {
      passed: false,
      checks: [
        { key: "owner", passed: true, message: "Has an owner." },
        { key: "docs", passed: false, message: "Needs a description." },
      ],
    },
  });
  await mount(<DataProductDetailHarness />);
  const card = page.getByTestId("dp-certification");
  await expect(card).toContainText("1 of 2 checks passed");
  await expect(card).toContainText("Needs a description.");
  // The tables it reads, as a table.
  await expect(
    page.getByTestId("dp-inputs").getByRole("columnheader"),
  ).toHaveText(["Table", "Kind", "Read by port", "Approval", "Why"]);
  await page.getByTestId("dp-lifecycle-btn").click();
  await expect(page.getByTestId("dp-trust-certified")).toBeDisabled();
  await expect(page.getByTestId("dp-trust-blocked")).toContainText(
    "Certified: Open checks: 1",
  );
});

test("a draft whose workflow has made its table can be published right there", async ({
  mount,
  page,
}) => {
  const [port] = VERSIONED.outputPorts;
  await mockApi(page, [], {
    ...VERSIONED,
    lifecycleStatus: "draft",
    currentVersion: "0.0.0",
    versions: [],
    outputPorts: [
      {
        ...port,
        isPublished: false,
        workflow: {
          id: "w-1",
          name: "Nightly",
          output: "orders",
          engineName: null,
          hasResult: true,
          lastRunStatus: "SUCCESS",
          lastRunAt: "2026-12-26T08:00:00Z",
          publishOnFirstRun: false,
          heldBecause: null,
        },
      },
    ],
  });
  await mount(<DataProductDetailHarness />);
  await expect(page.getByTestId("dp-unpublished")).toContainText(
    "The table of main is ready. Readers get it once you publish it.",
  );
  await page.getByTestId("dp-unpublished-publish").click();
  await expect(page.getByTestId("dp-publish-version-dialog")).toBeVisible();
});

test("people who may not see workflows read which tables one builds, not which one", async ({
  mount,
  page,
}) => {
  const [port] = VERSIONED.outputPorts;
  await mockApi(page, [], {
    ...VERSIONED,
    outputPorts: ["orders", "customers"].map((output) => ({
      ...port,
      id: `op-${output}`,
      portName: output,
      workflow: {
        id: null,
        name: null,
        output,
        engineName: null,
        hasResult: true,
        lastRunStatus: "SUCCESS",
        lastRunAt: "2026-12-26T08:00:00Z",
        publishOnFirstRun: false,
        heldBecause: null,
      },
    })),
  });
  await mount(<DataProductDetailHarness />);
  const notes = page.getByTestId("dp-port-workflow");
  await expect(notes.filter({ hasText: "orders" })).toHaveCount(1);
  await expect(notes.filter({ hasText: "customers" })).toHaveCount(1);
  await expect(page.getByTestId("dp-port-workflow-link")).toHaveCount(0);
});

test("versions are one table: the draft, the main one, and what was in each", async ({
  mount,
  page,
}) => {
  const { audited } = await mockApi(page, [], VERSIONED);
  await mount(<DataProductDetailHarness />);
  await expect(page.getByTestId("dp-unpublished")).toContainText(
    "Unpublished changes in main. Readers still get v1.2.0.",
  );
  await page.getByRole("button", { name: "See changes" }).click();
  const sheet = page.getByTestId("dp-version-sheet");
  await expect(sheet).toContainText("SELECT id FROM shop.public.orders");
  await page.keyboard.press("Escape");

  const rows = page.getByTestId("dp-versions").locator("tbody tr");
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(0)).toContainText("Unpublished changes in main");
  await expect(rows.nth(1)).toContainText("v1.2.0");
  await expect(rows.nth(1).getByTestId("dp-version-state-main")).toBeVisible();

  await page.getByTestId("dp-version-open-1.1.0").click();
  await expect
    .poll(() => new URL(page.url()).search)
    .toBe("?tab=versions&version=1.1.0");
  await expect(sheet).toContainText("SELECT '1.1.0' AS v");
  await expect(sheet).toContainText("products.revenue.main_v1_1_0");
  const before = audited.length;
  await page.getByTestId("dp-version-activity-tab").click();
  // At its own address, and while it was the main version.
  await expect
    .poll(() => audited.slice(before).map((one) => one.join()))
    .toEqual(
      expect.arrayContaining([
        "asset:a-kept,output_port:a-kept",
        "asset:a-own,output_port:a-own",
      ]),
    );
});

test("a breaking version is served beside the main one unless told otherwise", async ({
  mount,
  page,
}) => {
  const { calls } = await mockApi(page, [], VERSIONED);
  await mount(<DataProductDetailHarness />, {
    hooksConfig: { search: "tab=versions" },
  });
  await page.getByTestId("dp-publish-version-btn").click();
  const dialog = page.getByTestId("dp-publish-version-dialog");
  await expect(dialog).toContainText("Publish v2.0.0");
  await expect(dialog).toContainText("Removed columns: amount.");
  await expect(dialog).toContainText("in the last 30 days: 7. People: 2.");
  // Nobody's dashboard breaks today: readers stay on the main version.
  await expect(dialog.getByTestId("dp-breaking-beside-note")).toBeVisible();
  await expect(
    dialog.getByTestId("dp-previous-beside").getByRole("radio"),
  ).toBeChecked();
  await page.getByTestId("dp-publish-version-confirm").click();
  await expect
    .poll(() => calls)
    .toEqual([
      {
        path: "publish-version",
        body: { portIds: ["port-1"], makeMain: false, previous: "retire" },
      },
    ]);

  await page.getByTestId("dp-publish-version-btn").click();
  await dialog.getByTestId("dp-previous-retire").getByRole("radio").check();
  await page.getByTestId("dp-publish-version-confirm").click();
  await expect.poll(() => calls.length).toBe(2);
  expect(calls[1]!.body).toMatchObject({ makeMain: true, previous: "retire" });
});

test("an older version can be made main or retired; one without its SQL cannot", async ({
  mount,
  page,
}) => {
  const { calls } = await mockApi(page, [], VERSIONED);
  await mount(<DataProductDetailHarness />, {
    hooksConfig: { search: "tab=versions" },
  });
  await page.getByTestId("dp-version-menu-1.0.0").click();
  await expect(page.getByTestId("dp-version-make-main")).toBeDisabled();
  await page.keyboard.press("Escape");
  await page.getByTestId("dp-version-menu-1.2.0").click();
  // The main one is not retired on its own.
  await expect(page.getByTestId("dp-version-retire")).toHaveCount(0);
  await page.keyboard.press("Escape");

  await page.getByTestId("dp-version-menu-1.1.0").click();
  await page.getByTestId("dp-version-make-main").click();
  await page.getByTestId("dp-previous-keep").getByRole("radio").check();
  await page.getByTestId("dp-make-main-confirm").click();
  await expect
    .poll(() => calls)
    .toEqual([{ path: "versions/v-2/main", body: { previous: "keep" } }]);

  await page.getByTestId("dp-version-menu-1.1.0").click();
  await page.getByTestId("dp-version-retire").click();
  await expect(page.getByRole("alertdialog")).toContainText("Reads of v1.1.0");
  await page.getByTestId("dp-version-retire-confirm").click();
  await expect.poll(() => calls.at(-1)?.path).toBe("versions/v-2/retire");
});
