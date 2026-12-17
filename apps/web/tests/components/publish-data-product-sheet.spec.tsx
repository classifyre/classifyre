import { expect, test } from "@playwright/experimental-ct-react";
import { PublishDataProductHarness } from "./fixtures/publish-data-product-harness";

test("publishes a new Data Product with live SQL preview and strict-floor tags", async ({
  mount,
  page,
}) => {
  await page.route("**/api/**/data-products/options", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        canPublish: true,
        canPropose: true,
        viaRole: true,
        groups: [{ id: "grp-finance", name: "Finance Data" }],
        domains: ["finance", "sales"],
        editableProducts: [],
      }),
    });
  });

  await page.route("**/api/**/governance/principals*", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([
        { ref: "group:grp-finance", kind: "group", displayName: "Finance Data" },
        { ref: "group:grp-exec", kind: "group", displayName: "Executives" },
      ]),
    });
  });

  await page.route("**/api/**/data-products/preview-port", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        columns: [
          {
            name: "id",
            type: "integer",
            floor: null,
            from: [],
            upstreams: [{ assetId: "a1", table: "shop.public.orders", column: "id" }],
            traced: true,
            transform: null,
          },
          {
            name: "email",
            type: "text",
            floor: "personal",
            from: [{ assetId: "a1", table: "shop.public.orders", column: "email" }],
            upstreams: [{ assetId: "a1", table: "shop.public.orders", column: "email" }],
            traced: true,
            transform: null,
          },
        ],
        inputs: [
          {
            inputKind: "catalog_asset",
            assetId: "a1",
            sqlName: "shop.public.orders",
            name: "orders",
            sourceId: "s1",
            sourceName: "Shop",
            answeredBy: [],
            groupCanQuery: true,
            groupRows: "all",
            youGovern: true,
            blocked: false,
            blockedReason: null,
            consent: {
              status: "auto_approved",
              reason: "group_role",
              basisRole: "OWNING_GROUP",
              basis: { ref: "group:grp-finance", name: "Finance Data" },
              deciders: [],
              requestedBy: null,
              requestedAt: null,
              decidedBy: null,
              decidedAt: null,
              note: null,
              canDecide: false,
            },
          },
        ],
        needsConsent: false,
        untraced: [],
        canPublish: true,
        problems: [],
        breakingChanges: null,
      }),
    });
  });

  const captured: { body: Record<string, unknown> | null } = { body: null };
  await page.route("**/api/**/data-products", async (route) => {
    if (route.request().method() === "POST") {
      captured.body = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({
          id: "dp-1",
          slug: "revenue_summary",
          name: "Revenue Summary",
          domain: "finance",
          description: "",
          intendedAudience: "",
          owner: { ref: "user:alice", name: "Alice" },
          owningGroup: { id: "grp-finance", name: "Finance Data" },
          lifecycleStatus: "active",
          badge: "none",
          currentVersion: "1.0.0",
          healthStatus: "healthy",
          healthSummary: {
            totalPorts: 1,
            healthyPorts: 1,
            failingQualityPorts: 0,
            blockedPorts: 0,
            unavailablePorts: 0,
            updatedAt: new Date().toISOString(),
          },
          sqlGatewayOpen: false,
          tags: [],
          context: {},
          canClaim: false,
          outputPortCount: 1,
          inputPortCount: 1,
          canQuery: true,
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
              backingAssetId: "asset-port-1",
              isPublished: true,
              hasUnpublishedChanges: false,
              draft: null,
              context: {},
              sqlName: "products.revenue_summary.main",
              owningGroup: { id: "grp-finance", name: "Finance Data" },
              sqlDefinition: "SELECT id, email, amount FROM shop.public.orders",
              sourceAssetId: null,
              selectedColumns: [],
              revision: 1,
              isRequiredForHealth: true,
              sqlGatewayOverride: null,
              runtimeStatus: "ok",
              unavailableWhy: null,
              canQuery: true,
              columnCount: 2,
              maskedColumnCount: 1,
              inputCount: 1,
              columns: [],
              inputs: [],
              sampleQueries: [],
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
          ],
          inputPorts: [],
          grants: [],
          accessRequests: [],
          versions: [],
          certificationGate: { passed: false, checks: [] },
          createdBy: { ref: "user:alice", name: "Alice" },
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          canEdit: true,
          canManage: true,
          canCertify: false,
        }),
      });
      return;
    }
    await route.continue();
  });

  await mount(<PublishDataProductHarness />);

  const sheet = page.getByTestId("publish-data-product-sheet");
  await expect(sheet).toBeVisible();

  await sheet.getByTestId("dp-name").fill("Revenue Summary");
  await sheet.getByTestId("dp-domain").fill("finance");

  await expect(sheet.getByTestId("dp-sql-preview")).toHaveText(
    "products.revenue_summary.main",
  );
  await expect(sheet.getByTestId("inherited-floor")).toBeVisible();
  // Why the table may be used, right where it is published.
  await expect(sheet.getByTestId("dp-consent-badge")).toHaveAttribute(
    "data-status",
    "auto_approved",
  );

  await sheet.getByTestId("dp-submit").click();
  await expect(page.getByTestId("published-sql-name")).toHaveText(
    "products.revenue_summary.main",
  );
  expect(captured.body?.slug).toBe("revenue_summary");
  expect(captured.body?.domain).toBe("finance");
});

test("without SQL and without a team it starts a draft as a proposal", async ({
  mount,
  page,
}) => {
  await page.route("**/data-products/options", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        canPublish: false,
        canPropose: true,
        viaRole: false,
        groups: [],
        domains: [],
        editableProducts: [],
      }),
    }),
  );
  await page.route("**/governance/principals*", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "[]" }),
  );
  const sent: Array<Record<string, unknown>> = [];
  await page.route(/\/data-products$/, (route) => {
    sent.push(route.request().postDataJSON() as Record<string, unknown>);
    return route.fulfill({
      status: 403,
      contentType: "application/json",
      body: JSON.stringify({ message: "stopped here by the test" }),
    });
  });
  await mount(<PublishDataProductHarness sql="" />);
  const sheet = page.getByTestId("publish-data-product-sheet");
  await sheet.getByTestId("dp-name").fill("Churn");
  await sheet.getByTestId("dp-domain").fill("sales");
  await expect(sheet.getByTestId("dp-output-preview")).toHaveCount(0);
  await expect(sheet.getByTestId("dp-submit")).toHaveText("Propose");
  await sheet.getByTestId("dp-submit").click();
  await expect(sheet).toContainText("stopped here by the test");
  expect(sent[0]).toMatchObject({ name: "Churn", initialPort: { portName: "main" } });
  expect(sent[0]).not.toHaveProperty("owningGroupId");
  expect(sent[0]!.initialPort).not.toHaveProperty("sqlDefinition");
});
