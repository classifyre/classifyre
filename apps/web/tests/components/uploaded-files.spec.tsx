import { test, expect } from "@playwright/experimental-ct-react";
import { UploadedFilesHarness } from "./fixtures/uploaded-files-harness";

const existingFile = {
  id: "file-1",
  sourceId: "src-1",
  fileName: "customers.csv",
  declaredMimeType: "text/csv",
  fileExtension: ".csv",
  fileSizeBytes: 1024,
  contentHash: "a".repeat(64),
  createdAt: "2026-12-23T00:00:00.000Z",
  updatedAt: "2026-12-23T00:00:00.000Z",
};

test("keeps upload dropzone visible but disabled with S3 reason when object storage is not configured", async ({
  mount,
}) => {
  const component = await mount(
    <UploadedFilesHarness
      fileUploadsEnabled={false}
      fileUploadsDisabledReason="s3_not_configured"
      existingFiles={[existingFile]}
    />,
  );

  const dropzone = component.getByTestId("uploaded-files-dropzone");
  await expect(dropzone).toBeVisible();
  await expect(dropzone).toHaveAttribute("aria-disabled", "true");

  const notice = component.getByTestId("uploaded-files-disabled-notice");
  await expect(notice).toBeVisible();
  await expect(notice).toContainText(/S3-compatible object storage/i);

  await expect(component.getByRole("button", { name: /choose files/i })).toBeDisabled();
  await expect(component.getByTestId("uploaded-file-customers.csv")).toBeVisible();
});

test("explains unwritable directory when all-in-one local upload storage is unavailable", async ({
  mount,
}) => {
  const component = await mount(
    <UploadedFilesHarness
      fileUploadsEnabled={false}
      fileUploadsDisabledReason="local_dir_unwritable"
    />,
  );

  await expect(component.getByTestId("uploaded-files-dropzone")).toBeVisible();
  const notice = component.getByTestId("uploaded-files-disabled-notice");
  await expect(notice).toBeVisible();
  await expect(notice).toContainText(/not writable/i);
  await expect(component.getByRole("button", { name: /choose files/i })).toBeDisabled();
});

test("enables uploads without a disabled notice when storage is configured", async ({
  mount,
}) => {
  const component = await mount(
    <UploadedFilesHarness fileUploadsEnabled={true} />,
  );

  const dropzone = component.getByTestId("uploaded-files-dropzone");
  await expect(dropzone).toBeVisible();
  await expect(dropzone).toHaveAttribute("aria-disabled", "false");
  await expect(component.getByTestId("uploaded-files-disabled-notice")).toHaveCount(0);
  await expect(component.getByRole("button", { name: /choose files/i })).toBeEnabled();
});
