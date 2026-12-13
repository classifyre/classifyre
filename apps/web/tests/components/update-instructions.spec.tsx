import * as React from "react";
import { expect, test } from "@playwright/experimental-ct-react";
import { UpdateInstructionsDialog } from "@/components/update-instructions-dialog";

test("a Docker install gets one command to copy", async ({ mount, page }) => {
  await page.route("**/auth/deployment/", (route) =>
    route.fulfill({ json: { kind: "docker" } }),
  );
  await mount(
    <UpdateInstructionsDialog
      releaseTag="v0.9.10"
      open
      onOpenChange={() => {}}
    />,
  );

  await expect(page.getByTestId("update-command")).toHaveText(
    "docker run --rm --pull always -v /var/run/docker.sock:/var/run/docker.sock classifyre/all-in-one:0.9.10 upgrade",
  );
  await expect(page.getByRole("dialog")).toContainText(
    "Your data and your settings stay",
  );
  await expect(
    page.getByRole("link", { name: "Update guide" }),
  ).toHaveAttribute(
    "href",
    "https://docs.classifyre.com/deployment/docker/#update",
  );
  await page.screenshot({ path: test.info().outputPath("docker.png") });
});

test("a cluster install gets the Helm command for its release", async ({
  mount,
  page,
}) => {
  await page.route("**/auth/deployment/", (route) =>
    route.fulfill({
      json: {
        kind: "kubernetes",
        release: "classifyre",
        namespace: "governance",
        pinnedImageTags: [],
      },
    }),
  );
  await mount(
    <UpdateInstructionsDialog
      releaseTag="v0.9.10"
      open
      onOpenChange={() => {}}
    />,
  );

  await expect(page.getByTestId("update-command")).toContainText(
    "helm upgrade classifyre oci://registry-1.docker.io/classifyre/classifyre-core --version 0.9.10 -n governance --reset-then-reuse-values",
  );
  await expect(page.getByRole("dialog")).toContainText(
    "Back up the database first",
  );
});

test("the command copies over plain http, where browsers offer no clipboard", async ({
  mount,
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: undefined });
  });
  await page.reload();
  await page.route("**/auth/deployment/", (route) =>
    route.fulfill({ json: { kind: "docker" } }),
  );
  await mount(
    <UpdateInstructionsDialog
      releaseTag="v0.9.10"
      open
      onOpenChange={() => {}}
    />,
  );
  // What the browser would put on the clipboard.
  await page.evaluate(() => {
    document.addEventListener("copy", (event) => {
      const area = event.target as HTMLTextAreaElement;
      document.body.dataset.copied = area.value?.slice(
        area.selectionStart,
        area.selectionEnd,
      );
    });
  });

  await page.getByRole("button", { name: "Copy command" }).click();

  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  await expect(page.locator("body")).toHaveAttribute(
    "data-copied",
    /^docker run .* upgrade$/,
  );
});
