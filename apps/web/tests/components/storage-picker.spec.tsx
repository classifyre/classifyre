import * as React from "react";
import { expect, test } from "@playwright/experimental-ct-react";
import {
  NewWorkflowHarness,
  StoragePickerHarness,
} from "./fixtures/uploaded-files-harness";
import { mockStorage } from "./fixtures/storage-api";

test("the only S3 source is preselected, and its bucket counts once tested", async ({
  mount,
  page,
}) => {
  const { calls } = await mockStorage(page);
  const component = await mount(<StoragePickerHarness />);
  await expect(component.getByTestId("storage-source")).toContainText("Lake");
  const bucket = component.getByTestId("storage-bucket");
  await expect(bucket).toHaveValue("raw");
  await bucket.fill("results");
  await expect(component.getByTestId("chosen")).toHaveText("none");
  await component.getByTestId("storage-test").click();
  await expect(component.getByTestId("chosen")).toHaveText("p-1");
  await expect(component.getByTestId("storage-state")).toContainText(
    "Bucket exists · 12 files",
  );
  expect(calls).toEqual([
    { what: "test", body: { sourceId: "s3-1", bucket: "results" } },
  ]);
});

test("a bucket that does not work is not taken, and says why", async ({
  mount,
  page,
}) => {
  await mockStorage(page, { works: false });
  const component = await mount(<StoragePickerHarness />);
  await component.getByTestId("storage-test").click();
  await expect(page.getByRole("dialog")).toContainText("No bucket called raw");
  await expect(component.getByTestId("chosen")).toHaveText("none");
});

test("without an S3 source it leads to one, and sees it on the way back", async ({
  mount,
  page,
}) => {
  const { answer } = await mockStorage(page, { sources: [] });
  const component = await mount(<StoragePickerHarness />);
  await expect(component.getByTestId("storage-add-source")).toHaveAttribute(
    "target",
    "_blank",
  );
  answer.options.sources = [
    { id: "s3-1", name: "Lake", bucket: "raw", reason: null },
  ];
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(component.getByTestId("storage-bucket")).toHaveValue("raw");
});

test("without the right to use one, it says whom to ask", async ({
  mount,
  page,
}) => {
  await mockStorage(page, {
    capabilities: ["workflow.manage"],
    sources: [],
    closed: 1,
  });
  const component = await mount(<StoragePickerHarness />);
  await expect(component).toContainText("allow it for workflows");
  await expect(component.getByTestId("storage-add-source")).toHaveCount(0);
});

test("the all-in-one image keeps files itself until told otherwise", async ({
  mount,
  page,
}) => {
  await mockStorage(page, { localWorkflows: true });
  const component = await mount(<StoragePickerHarness />);
  const source = component.getByTestId("storage-source");
  await expect(source).toContainText("This server");
  await expect(component.getByTestId("storage-bucket")).toHaveCount(0);
  await source.click();
  await page.getByRole("option", { name: "Lake" }).click();
  await component.getByTestId("storage-test").click();
  await expect(component.getByTestId("chosen")).toHaveText("p-1");
  await source.click();
  await page.getByRole("option", { name: "This server" }).click();
  await expect(component.getByTestId("chosen")).toHaveText("none");
});

test("storage in use stays shown to someone without access to it", async ({
  mount,
  page,
}) => {
  await mockStorage(page, { sources: [], closed: 1 });
  const component = await mount(
    <StoragePickerHarness
      value={{
        id: "p-9",
        sourceId: "s3-9",
        sourceName: "Finance lake",
        bucket: "closed",
      }}
    />,
  );
  await expect(component.getByTestId("storage-source")).toContainText(
    "Finance lake",
  );
  await expect(component.getByTestId("storage-bucket")).toBeDisabled();
  await expect(component.getByTestId("storage-state")).toContainText(
    "no access",
  );
});

test("a new workflow asks for storage only once it builds a table", async ({
  mount,
  page,
}) => {
  const { calls } = await mockStorage(page);
  const component = await mount(<NewWorkflowHarness />);
  await component.getByLabel("Name *").fill("Totals");
  await expect(component.getByTestId("workflow-create")).toBeEnabled();
  await expect(component.getByTestId("workflow-storage")).toHaveCount(0);
  await component.getByTestId("workflow-add-output").click();
  await component.getByTestId("workflow-output-name").fill("totals");
  await expect(component.getByTestId("workflow-storage")).toBeVisible();
  await component.getByTestId("workflow-create").click();
  await expect
    .poll(() => calls.map(({ what }) => what))
    .toEqual(["test", "create", "save"]);
  expect(calls[2]!.body).toMatchObject({ storagePlaceId: "p-1" });
});
