import * as React from "react";
import { expect, test } from "@playwright/experimental-ct-react";
import { SourceFilesHarness } from "./fixtures/uploaded-files-harness";
import { FILE, mockStorage } from "./fixtures/storage-api";

const CSV = {
  name: "customers.csv",
  mimeType: "text/csv",
  buffer: Buffer.from("id\n1\n"),
};

test("files wait for storage, and those already there stay listed", async ({
  mount,
  page,
}) => {
  await mockStorage(page, { sources: [] });
  const component = await mount(<SourceFilesHarness files={[FILE]} />);
  await expect(
    component.getByTestId("uploaded-files-disabled-notice"),
  ).toContainText("Choose storage above first");
  await expect(
    component.getByTestId("uploaded-files-dropzone"),
  ).toHaveAttribute("aria-disabled", "true");
  await expect(
    component.getByRole("button", { name: /choose files/i }),
  ).toBeDisabled();
  await expect(
    component.getByTestId("uploaded-file-customers.csv"),
  ).toBeVisible();
});

test("the first file tests the bucket, saves the choice, then uploads", async ({
  mount,
  page,
}) => {
  const { calls } = await mockStorage(page);
  const component = await mount(<SourceFilesHarness />);
  await expect(component.getByTestId("storage-container")).toHaveValue("raw");
  await component.locator("input[type=file]").setInputFiles(CSV);
  await expect(
    component.getByTestId("uploaded-file-customers.csv"),
  ).toBeVisible();
  expect(calls.map(({ what }) => what)).toEqual(["test", "source", "upload"]);
  expect(calls[1]!.body).toEqual({ storagePlaceId: "p-1" });
});

test("nothing is sent to a bucket that failed its test", async ({
  mount,
  page,
}) => {
  const { calls } = await mockStorage(page, { works: false });
  const component = await mount(<SourceFilesHarness />);
  await expect(component.getByTestId("storage-container")).toHaveValue("raw");
  await component.locator("input[type=file]").setInputFiles(CSV);
  await expect(page.getByRole("dialog")).toContainText("No bucket called raw");
  expect(calls.map(({ what }) => what)).toEqual(["test"]);
});

test("the all-in-one image takes files right away", async ({ mount, page }) => {
  const { calls } = await mockStorage(page, { localUploads: true });
  const component = await mount(<SourceFilesHarness />);
  await expect(component.getByTestId("storage-source")).toContainText(
    "This server",
  );
  await component.locator("input[type=file]").setInputFiles(CSV);
  await expect(
    component.getByTestId("uploaded-file-customers.csv"),
  ).toBeVisible();
  expect(calls.map(({ what }) => what)).toEqual(["upload"]);
});
