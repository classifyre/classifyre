import * as React from "react";
import { expect, test } from "@playwright/experimental-ct-react";
import { signedInAs } from "./fixtures/signed-in";
import { DuplicateSettingsHarness } from "./fixtures/duplicate-settings-harness";

type CtPage = Parameters<Parameters<typeof test>[2]>[0]["page"];

const MANAGER = ["workspace.view", "workspace.settings", "settings.view", "correlation.manage"];

const json = (body: unknown) => ({
  status: 200,
  contentType: "application/json",
  body: JSON.stringify(body),
});

const feature = (key: string, enabled: boolean) => ({
  key,
  enabled,
  disabledMode: enabled ? null : "kept",
  changedAt: null,
  deploymentDefault: null,
  dataset: key,
  dataRows: 10,
  dataBytes: 1024,
  tables: [],
  heldQueues: [],
  cleanupRunId: null,
});

/** The settings, from mutable state so a save is what the next read returns. */
async function mockApi(
  page: CtPage,
  { duplicates = true, embeddings = true }: { duplicates?: boolean; embeddings?: boolean } = {},
) {
  let config: Record<string, unknown> = {
    enabled: duplicates,
    relatedMin: 0.3,
    duplicateMin: 0.6,
    matchIdentical: true,
    matchValues: true,
    matchSpelling: true,
    matchRepeatedText: true,
    commonValueMax: 2000,
    defaultWeight: 5,
    labels: [
      { label: "iban", weight: 20, isDefault: true, inUse: true },
      { label: "old_label", weight: 3, isDefault: false, inUse: false },
    ],
    exclusions: [{ id: "1", mode: "value", label: null, value: "null" }],
  };
  const saves: Array<Record<string, unknown>> = [];
  let checks = 0;
  let lastCheckedAt = "2026-12-20T10:00:00.000Z";
  await page.route("**/instance-settings", (r) => r.fulfill(json({ id: 1, language: "ENGLISH", timezone: "UTC", timeFormat: "TWELVE_HOUR" })));
  await page.route("**/namespaces**", (r) => r.fulfill(json([])));
  await page.route("**/maintenance/features", (r) =>
    r.fulfill(json({ features: [feature("embeddings", embeddings), feature("duplicates", duplicates)] })),
  );
  await page.route("**/correlation/status", (r) =>
    r.fulfill(json({ enabled: duplicates, pairs: 1204, groups: 310, lastCheckedAt })),
  );
  await page.route("**/correlation/recompute", (r) => {
    checks += 1;
    lastCheckedAt = new Date().toISOString();
    return r.fulfill(json({ scheduled: true }));
  });
  await page.route("**/correlation/config", (r) => {
    if (r.request().method() !== "GET") {
      const body = r.request().postDataJSON() as Record<string, unknown>;
      saves.push(body);
      config = { ...config, ...body };
    }
    return r.fulfill(json(config));
  });
  return { saves, checks: () => checks };
}

test("a preset fills the thresholds, and own thresholds are called custom", async ({ mount, page }) => {
  await signedInAs(page, MANAGER);
  const { saves } = await mockApi(page);
  const component = await mount(<DuplicateSettingsHarness />);

  await expect(component.getByRole("radio", { name: /Balanced/ })).toBeChecked();
  await expect(component.getByText("Matching pairs: 1,204", { exact: false })).toBeVisible();
  await expect(component.getByTestId("duplicate-save")).toBeDisabled();

  await component.getByRole("radio", { name: /Strict/ }).check();
  await component.getByTestId("duplicate-advanced").click();
  await expect(component.getByTestId("duplicate-min").getByText("80%")).toBeVisible();
  await expect(component.getByTestId("related-min").getByText("50%")).toBeVisible();

  await component.getByTestId("duplicate-min").getByRole("slider").press("ArrowLeft");
  await expect(component.getByTestId("duplicate-strictness-custom")).toContainText("duplicate from 75%");

  await component.getByTestId("duplicate-save").click();
  await expect.poll(() => saves.length).toBe(1);
  expect(saves[0]?.duplicateMin).toBeCloseTo(0.75);
  expect(saves[0]).toMatchObject({ relatedMin: 0.5, commonValueMax: 2000, matchIdentical: true });
  await expect(component.getByTestId("duplicate-save")).toBeDisabled();
});

test("similar spelling waits for shared values, and ignored values are added and removed", async ({ mount, page }) => {
  await signedInAs(page, MANAGER);
  const { saves } = await mockApi(page);
  const component = await mount(<DuplicateSettingsHarness />);

  await component.getByTestId("duplicate-matchValues").click();
  await expect(component.getByTestId("duplicate-matchSpelling")).toBeDisabled();
  await expect(component.getByText("Needs shared values.")).toBeVisible();
  // Its own choice survives: turning values back on brings it back.
  await component.getByTestId("duplicate-matchValues").click();
  await expect(component.getByTestId("duplicate-matchSpelling")).toBeChecked();
  await component.getByTestId("duplicate-matchValues").click();

  await component.getByRole("button", { name: "Stop ignoring null" }).click();
  await component.getByRole("textbox", { name: "Exact value" }).fill("Acme GmbH");
  await component.getByRole("button", { name: "Add" }).click();
  await component.getByTestId("duplicate-save").click();

  await expect.poll(() => saves.length).toBe(1);
  expect(saves[0]).toMatchObject({
    matchValues: false,
    matchSpelling: true,
    exclusions: [{ mode: "value", label: null, value: "Acme GmbH" }],
  });
});

test("checks again on request, and says when it is done", async ({ mount, page }) => {
  await signedInAs(page, MANAGER);
  const { checks } = await mockApi(page);
  const component = await mount(<DuplicateSettingsHarness />);

  await component.getByTestId("duplicate-check").click();
  await expect(component.getByRole("button", { name: "Checking…" })).toBeDisabled();
  expect(checks()).toBe(1);
  await expect(component.getByRole("button", { name: "Check again now" })).toBeEnabled({ timeout: 10_000 });
});

test("without the right to change them the settings are only shown", async ({ mount, page }) => {
  await signedInAs(page, ["workspace.view", "settings.view"]);
  await mockApi(page, { embeddings: false });
  const component = await mount(<DuplicateSettingsHarness />);

  await expect(component.getByText("You can see these settings but not change them.")).toBeVisible();
  await expect(component.getByRole("radio", { name: /Strict/ })).toBeDisabled();
  await expect(component.getByTestId("duplicate-matchIdentical")).toBeDisabled();
  await expect(component.getByTestId("duplicate-ignore")).toHaveCount(0);
  await expect(component.getByTestId("duplicate-check")).toBeDisabled();
  // Repeated text is read from embeddings.
  await expect(component.getByRole("link", { name: /while embeddings are off/ })).toBeVisible();
});

test("while detection is off, saving waits and nothing can be checked", async ({ mount, page }) => {
  await signedInAs(page, MANAGER);
  const { saves } = await mockApi(page, { duplicates: false });
  const component = await mount(<DuplicateSettingsHarness />);

  await expect(component.getByTestId("duplicate-check")).toBeDisabled();
  await component.getByRole("radio", { name: /Loose/ }).check();
  await component.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(() => saves.length).toBe(1);
  await expect(component.getByText("changes wait until it is turned back on", { exact: false })).toBeVisible();
});
