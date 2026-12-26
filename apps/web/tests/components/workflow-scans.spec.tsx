import * as React from "react";
import { expect, test } from "@playwright/experimental-ct-react";
import { WorkflowScansHarness } from "./fixtures/workflow-scans-harness";

type CtPage = Parameters<Parameters<typeof test>[2]>[0]["page"];

const IN_WORKSPACE = {
  hooksConfig: { pathname: "/shop/workflows/w-1", search: "tab=scans" },
};

/** Answers the scan routes of the workflow; the rest of the page finds nothing. */
async function mockApi(page: CtPage, storage: object | null = null) {
  const sent: { method: string; path: string; body: unknown }[] = [];
  let stored = {
    detectors: [
      { type: "PII", enabled: true },
      { type: "SECRETS", enabled: true },
    ],
    customDetectors: [] as string[],
    rows: 200 as number | null,
  };
  await page.route(/\/api\//, (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const json = (body: unknown) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    if (!/\/workflows\/w-1\/scan$/.test(path)) {
      if (/custom-detectors/.test(path)) return json([]);
      if (/charts/.test(path))
        return json({ totals: {}, timeline: [], topSources: [] });
      return json({ items: [], total: 0, skip: 0, limit: 20 });
    }
    if (request.method() !== "GET")
      sent.push({
        method: request.method(),
        path,
        body: request.postDataJSON() as unknown,
      });
    if (request.method() === "PUT")
      stored = request.postDataJSON() as typeof stored;
    return json(
      request.method() === "POST"
        ? { runnerId: "scan-1" }
        : { ...stored, storage },
    );
  });
  return sent;
}

test("a detector is added, every row is asked for, and the results are scanned", async ({
  mount,
  page,
}) => {
  const sent = await mockApi(page);
  const component = await mount(<WorkflowScansHarness />, IN_WORKSPACE);
  await expect(component.getByTestId("workflow-active-detector")).toHaveText([
    "PII",
    "Secrets",
  ]);
  await expect(component.getByTestId("workflow-results-link")).toHaveAttribute(
    "href",
    "/shop/sources/s-1?tab=findings",
  );

  await component.getByTestId("workflow-choose-detectors").click();
  await component.getByTestId("detector-toggle-BROKEN_LINKS").click();
  await component.getByTestId("workflow-scan-every-row").click();
  await expect(component).toContainText("hours or days");
  await component.getByTestId("workflow-save-scan").click();
  await expect(component.getByTestId("workflow-active-detector")).toHaveText([
    // The API puts PII first; the answer here is what was sent.
    "Secrets",
    "PII",
    "Broken links",
  ]);
  expect(sent[0]).toMatchObject({ method: "PUT", body: { rows: null } });

  await component.getByRole("button", { name: "Run scan" }).click();
  await expect.poll(() => sent.at(-1)?.method).toBe("POST");
});

test("detectors of the storage are shown once, and changed only there", async ({
  mount,
  page,
}) => {
  await mockApi(page, {
    sourceId: "s3-1",
    sourceName: "Lake",
    detectors: ["PII", "YARA"],
    customDetectors: 2,
  });
  const component = await mount(<WorkflowScansHarness />, IN_WORKSPACE);
  const given = component.getByTestId("workflow-storage-detectors");
  await expect(given).toContainText("Custom detectors: 2");
  await expect(given.getByRole("link", { name: "Lake" })).toHaveAttribute(
    "href",
    "/shop/sources/s3-1",
  );
  await expect(component.getByTestId("workflow-active-detector")).toHaveText([
    "Secrets",
  ]);
});

test("a number of rows the scan cannot take is not saved", async ({
  mount,
  page,
}) => {
  await mockApi(page);
  const component = await mount(<WorkflowScansHarness />, IN_WORKSPACE);
  await component.getByRole("spinbutton").fill("5");
  await expect(component).toContainText("Between 10 and 10,000");
  await expect(component.getByTestId("workflow-save-scan")).toBeDisabled();
  await component.getByRole("spinbutton").fill("500");
  await expect(component.getByTestId("workflow-save-scan")).toBeEnabled();
});

test("nothing to scan before the first run, nothing to change for others", async ({
  mount,
  page,
}) => {
  await mockApi(page);
  const component = await mount(
    <WorkflowScansHarness published={false} />,
    IN_WORKSPACE,
  );
  await expect(component.getByTestId("workflow-scan-now")).toBeDisabled();
  await component.update(<WorkflowScansHarness disabled />);
  await expect(component.getByTestId("workflow-scan-settings")).toBeVisible();
  await expect(component.getByTestId("workflow-scan-now")).toHaveCount(0);
  await expect(component.getByTestId("workflow-choose-detectors")).toHaveCount(
    0,
  );
});
