import * as React from "react";
import { expect, test } from "@playwright/experimental-ct-react";
import { json } from "./fixtures/data-products";
import {
  SourcesPageHarness,
  SourceScansHarness,
} from "./fixtures/sources-harness";

type CtPage = Parameters<Parameters<typeof test>[2]>[0]["page"];
type Body = { filters?: Record<string, unknown> };

const scan = {
  id: "5a2c0000-0000-4000-8000-000000000001",
  sourceId: "crm",
  source: { id: "crm", name: "CRM", type: "POSTGRESQL" },
  status: "ERROR",
  triggerType: "MANUAL",
  triggeredBy: "ada",
  triggeredAt: "2026-12-24T08:00:00Z",
  startedAt: "2026-12-24T08:00:00Z",
  completedAt: "2026-12-24T08:03:00Z",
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
};

/** Answers the page's requests; returns the filters each list was asked with. */
async function serve(page: CtPage) {
  const asked = { scans: [] as Body[], sources: [] as Body[] };
  await page.route("**/socket.io/**", (route) => route.abort());
  await page.route(/\/sources(\?|$)/, (route) => route.fulfill(json([])));
  await page.route("**/search/sources", (route) => {
    asked.sources.push(route.request().postDataJSON());
    return route.fulfill(
      json({
        items: [],
        total: 0,
        skip: 0,
        limit: 20,
        totals: { total: 12, healthy: 9, errors: 2, running: 1 },
      }),
    );
  });
  await page.route("**/search/runners", (route) => {
    asked.scans.push(route.request().postDataJSON());
    return route.fulfill(json({ items: [scan], total: 1, skip: 0, limit: 20 }));
  });
  await page.route("**/search/runners/charts", (route) =>
    route.fulfill(
      json({
        totals: {
          totalRuns: 340,
          running: 3,
          queued: 4,
          completed: 320,
          warning: 6,
          failed: 7,
        },
        timeline: [
          {
            date: "2026-12-24",
            total: 1,
            running: 0,
            queued: 0,
            completed: 0,
            warning: 0,
            failed: 1,
          },
        ],
        topSources: [],
      }),
    ),
  );
  return asked;
}

test("the cards count sources and scans, and a switch keeps the filters", async ({
  mount,
  page,
}) => {
  await serve(page);
  await mount(<SourcesPageHarness />, {
    hooksConfig: { pathname: "/shop/sources", search: "q=crm&status=ERROR" },
  });

  const sources = page.getByTestId("sources-tab-sources");
  const scans = page.getByTestId("sources-tab-scans");
  await expect(sources).toHaveAttribute("aria-selected", "true");
  await expect(sources).toContainText("12");
  await expect(sources).toContainText("9 healthy · 2 with errors · 1 running");
  await expect(scans).toContainText("340");
  await expect(scans).toContainText("3 running · 4 queued · 7 failed");
  await expect(page.getByRole("button", { name: "Add Source" })).toBeVisible();

  await scans.click();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as { __ctReplaced?: string }).__ctReplaced ?? "",
      ),
    )
    .toBe("/shop/sources?q=crm&status=ERROR&tab=scans");
});

test("the scans tab filters by what the address says", async ({
  mount,
  page,
}) => {
  const asked = await serve(page);
  await mount(<SourcesPageHarness />, {
    hooksConfig: {
      pathname: "/shop/sources",
      search: "tab=scans&q=crm&status=ERROR&status=NONSENSE&trigger=MANUAL",
    },
  });

  await expect(page.getByTestId("sources-tab-scans")).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByRole("cell", { name: "CRM" })).toBeVisible();
  await expect(page.getByTestId("scans-status-filter")).toContainText("Error");
  expect(asked.scans[0]?.filters).toEqual({
    search: "crm",
    status: ["ERROR"],
    triggerType: ["MANUAL"],
  });
  // Scans are started from a source; adding one is always at hand.
  await expect(page.getByRole("button", { name: "Add Source" })).toBeVisible();
  await expect(page.getByText("Create Scan")).toHaveCount(0);
});

test("a source's scans stay with that source, whatever the address says", async ({
  mount,
  page,
}) => {
  const asked = await serve(page);
  await mount(<SourceScansHarness sourceId="crm" />, {
    hooksConfig: { pathname: "/shop/sources/crm", search: "source=other" },
  });

  await expect(page.getByTestId("scans-status-filter")).toBeVisible();
  await expect(page.getByRole("row")).toHaveCount(2);
  for (const body of asked.scans)
    expect(body.filters).toEqual({ sourceId: ["crm"] });
  await expect(page.getByRole("columnheader", { name: "Source" })).toHaveCount(
    0,
  );
  await expect(page.getByText("Top sources by number of scans")).toHaveCount(0);
  await expect(page.getByText("Scan trend")).toBeVisible();
});
