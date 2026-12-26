import * as React from "react";
import { expect, test } from "@playwright/experimental-ct-react";
import { json } from "./fixtures/data-products";
import {
  SourceScanHarness,
  WorkflowScanHarness,
} from "./fixtures/scan-page-harness";

type CtPage = Parameters<Parameters<typeof test>[2]>[0]["page"];

const scan = (id: string, triggeredAt: string) => ({
  id,
  sourceId: "crm",
  source: { id: "crm", name: "CRM", type: "POSTGRESQL" },
  status: "COMPLETED",
  triggerType: "MANUAL",
  triggeredAt,
  startedAt: triggeredAt,
  completedAt: triggeredAt,
  durationMs: 180000,
  assetsCreated: 1,
  assetsUpdated: 2,
  assetsUnchanged: 3,
  assetsDeleted: 0,
  assetsSkippedCached: 0,
  assetsWithoutText: 0,
  assetsOutOfScope: 0,
  findingsCreated: 0,
  findingsRetained: 0,
  findingsResolved: 0,
  totalFindings: 0,
});
const OPEN = scan("scan-2", "2026-12-24T08:00:00Z");

async function serve(page: CtPage) {
  await page.route("**/socket.io/**", (route) => route.abort());
  await page.route(/\/api\//, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (/\/sources\/crm$/.test(path))
      return route.fulfill(
        json({
          id: "crm",
          name: "CRM",
          type: "POSTGRESQL",
          runnerStatus: "COMPLETED",
        }),
      );
    if (/\/workflows\/w-1$/.test(path))
      return route.fulfill(
        json({
          id: "w-1",
          name: "Totals",
          sourceId: "crm",
          owner: {},
          outputs: [],
          inputs: [],
          cells: [],
          results: [],
          dataProducts: [],
        }),
      );
    if (/\/runners\/scan-2$/.test(path)) return route.fulfill(json(OPEN));
    if (/\/search\/runners$/.test(path)) {
      // As the API does: the moment asked for counts in, so the open scan too.
      const { filters } = route.request().postDataJSON() as {
        filters: { triggeredBefore?: string };
      };
      const items = filters.triggeredBefore
        ? [OPEN, scan("scan-1", "2026-12-23T08:00:00Z")]
        : [OPEN];
      return route.fulfill(
        json({ items, total: items.length, skip: 0, limit: 2 }),
      );
    }
    if (/\/charts$/.test(path)) {
      const none = {
        totalAssets: 0,
        newAssets: 0,
        updatedAssets: 0,
        unchangedAssets: 0,
        total: 0,
        critical: 0,
        high: 0,
        open: 0,
        resolved: 0,
      };
      return route.fulfill(json({ totals: none, timeline: [], topAssets: [] }));
    }
    // Nobody is signed in here: every right counts as given.
    if (/\/(me|progress)$/.test(path)) return route.fulfill({ status: 404 });
    return route.fulfill(json({ items: [], total: 0, skip: 0, limit: 20 }));
  });
}

test("a scan opens inside its source and leads to the scan before it", async ({
  mount,
  page,
}) => {
  await serve(page);
  const component = await mount(<SourceScanHarness />);
  await expect(component.getByRole("heading", { level: 1 })).toHaveText("CRM");
  await expect(component.getByTestId("source-scans-tab")).toHaveAttribute(
    "data-state",
    "active",
  );
  await expect(
    component.getByRole("tab", { name: "Findings" }),
  ).toHaveAttribute("href", /\/shop\/sources\/crm\?tab=findings$/);
  await expect(component.getByTestId("scan-status-badge")).toBeVisible();

  const neighbours = component.getByTestId("scan-neighbours");
  await expect(neighbours.getByRole("link", { name: "Older" })).toHaveAttribute(
    "href",
    /\/shop\/sources\/crm\/scans\/scan-1$/,
  );
  await expect(
    neighbours.getByRole("button", { name: "Newer" }),
  ).toBeDisabled();
});

test("a scan of a workflow's results stays inside the workflow", async ({
  mount,
  page,
}) => {
  await serve(page);
  const component = await mount(<WorkflowScanHarness />);
  await expect(component.getByRole("heading", { level: 1 })).toHaveText(
    "Totals",
  );
  await expect(component.getByRole("tab", { name: "Runs" })).toHaveAttribute(
    "href",
    /\/shop\/workflows\/w-1\?tab=runs$/,
  );
  await expect(
    component
      .getByTestId("scan-neighbours")
      .getByRole("link", { name: "Older" }),
  ).toHaveAttribute("href", /\/shop\/workflows\/w-1\/scans\/scan-1$/);
});
