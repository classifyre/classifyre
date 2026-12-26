import * as React from "react";
import { expect, test } from "@playwright/experimental-ct-react";
import type { SourceStorageDto } from "@workspace/api-client";
import { SourceStorageHarness } from "./fixtures/source-storage-harness";

type CtPage = Parameters<Parameters<typeof test>[2]>[0]["page"];

const USED: SourceStorageDto = {
  workflowStorage: false,
  reason: null,
  workflows: [{ id: "w-1", name: "Revenue", container: "results", now: true }],
  sources: [{ id: "u-1", name: "Contracts", container: "raw", now: false }],
};
const NOTHING: SourceStorageDto = { ...USED, workflows: [], sources: [] };

async function mockApi(
  page: CtPage,
  storage: SourceStorageDto,
  capabilities: string[],
) {
  const saved: unknown[] = [];
  await page.route(/\/api\//, (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const json = (body: unknown) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    if (/\/me$/.test(pathname)) return json({ capabilities });
    if (/\/workflow-storage$/.test(pathname)) {
      saved.push(request.postDataJSON());
      return json({ ...storage, workflowStorage: true });
    }
    return json(storage);
  });
  return saved;
}

test("names what is kept in an S3 source, and lets a manager open it for workflows", async ({
  mount,
  page,
}) => {
  const saved = await mockApi(page, USED, ["source.manage"]);
  const component = await mount(<SourceStorageHarness />);
  const card = component.getByTestId("source-storage");
  await expect(card.getByRole("link", { name: "Revenue" })).toHaveAttribute(
    "href",
    "/shop/workflows/w-1",
  );
  await expect(card.getByRole("link", { name: "Contracts" })).toHaveAttribute(
    "href",
    "/shop/sources/u-1",
  );
  await expect(card).toContainText("Uploaded files · raw · earlier files only");
  const allow = card.getByRole("switch", {
    name: "Workflows may keep results here",
  });
  await expect(allow).not.toBeChecked();
  await allow.click();
  await expect(allow).toBeChecked();
  expect(saved).toEqual([{ enabled: true }]);
});

test("says why it cannot be opened, and nothing to people who cannot act on it", async ({
  mount,
  page,
}) => {
  await mockApi(page, { ...NOTHING, reason: "It has no access key." }, [
    "source.manage",
  ]);
  const component = await mount(<SourceStorageHarness />);
  await expect(component.getByRole("switch")).toBeDisabled();
  await expect(component).toContainText("It has no access key.");
  await expect(component).toContainText("Nothing yet.");
});

test("tries again when it could not load", async ({ mount, page }) => {
  await mockApi(page, USED, ["source.manage"]);
  let down = true;
  await page.route(/\/sources\/s3-1\/storage$/, (route) =>
    down
      ? route.fulfill({
          status: 400,
          contentType: "application/json",
          body: "{}",
        })
      : route.fallback(),
  );
  const component = await mount(<SourceStorageHarness />);
  await expect(component.getByTestId("load-failed")).toBeVisible();
  down = false;
  await component.getByRole("button", { name: "Retry" }).click();
  await expect(component.getByRole("link", { name: "Revenue" })).toBeVisible();
  await expect(component.getByTestId("load-failed")).toHaveCount(0);
});

test("a viewer sees the card only where something is kept", async ({
  mount,
  page,
}) => {
  await mockApi(page, NOTHING, ["source.view"]);
  const answered = page.waitForResponse(/\/sources\/s3-1\/storage$/);
  const component = await mount(<SourceStorageHarness />);
  await answered;
  await expect(component.getByTestId("source-storage")).toHaveCount(0);
});
