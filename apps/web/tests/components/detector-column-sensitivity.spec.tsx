import * as React from "react";
import { expect, test } from "@playwright/experimental-ct-react";
import { signedInAs } from "./fixtures/signed-in";
import { ColumnSensitivityHarness } from "./fixtures/column-sensitivity-harness";

type CtPage = Parameters<Parameters<typeof test>[2]>[0]["page"];

/** Answers saves as the API does, and returns what was sent. */
async function recordSaves(page: CtPage) {
  const saves: Record<string, unknown>[] = [];
  await page.route("**/custom-detectors/d-1", async (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    saves.push(body);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ id: "d-1", classifiedColumns: [], ...body }),
    });
  });
  return saves;
}

test("a detector that judges whole tables saves its level and columns together", async ({
  mount,
  page,
}) => {
  await signedInAs(page, ["detector.manage"]);
  const saves = await recordSaves(page);
  const field = await mount(<ColumnSensitivityHarness wholeTable />);

  await expect(field.getByLabel(/Only these columns/)).toHaveCount(0);
  await field.getByRole("combobox").click();
  await page.getByRole("option", { name: "Sensitive" }).click();
  await field.getByLabel(/Only these columns/).fill("Email, Phone, ");
  // A level of its own first would protect every column, and choosing some
  // after that takes data.unmask, which this person does not have.
  expect(saves).toEqual([]);

  await field.getByRole("button", { name: "Save" }).click();
  await expect(field.getByRole("button", { name: "Save" })).toHaveCount(0);
  expect(saves).toEqual([
    {
      columnClassification: "sensitive",
      classifiedColumns: ["Email", "Phone"],
    },
  ]);
});

test("one that finds its own columns has none to choose, and saves at once", async ({
  mount,
  page,
}) => {
  await signedInAs(page, ["detector.manage"]);
  const saves = await recordSaves(page);
  const field = await mount(<ColumnSensitivityHarness wholeTable={false} />);

  await field.getByRole("combobox").click();
  await page.getByRole("option", { name: "Sensitive" }).click();
  await expect.poll(() => saves).toEqual([{ columnClassification: "sensitive" }]);
  await expect(field.getByLabel(/Only these columns/)).toHaveCount(0);
  await expect(field.getByRole("button", { name: "Save" })).toHaveCount(0);
});

test("syncs the input when the API normalizes columns on save", async ({
  mount,
  page,
}) => {
  await signedInAs(page, ["detector.manage"]);
  await page.route("**/custom-detectors/d-1", async (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        id: "d-1",
        columnClassification: body.columnClassification,
        classifiedColumns: ["Notes", "Salary"],
      }),
    });
  });
  const field = await mount(<ColumnSensitivityHarness wholeTable />);

  await field.getByRole("combobox").click();
  await page.getByRole("option", { name: "Secret" }).click();
  await field.getByLabel(/Only these columns/).fill(" Notes , notes, Salary");
  await field.getByRole("button", { name: "Save" }).click();

  await expect(field.getByRole("button", { name: "Save" })).toHaveCount(0);
  await expect(field.getByLabel(/Only these columns/)).toHaveValue(
    "Notes, Salary",
  );
});

test("syncs draft and columns when the detector reloads externally", async ({
  mount,
  page,
}) => {
  await signedInAs(page, ["detector.manage", "data.unmask"]);
  const field = await mount(
    <ColumnSensitivityHarness
      wholeTable
      saved={{ level: "personal" as never, columns: ["Email"] }}
      reloaded={{ level: "secret" as never, columns: ["Salary", "Notes"] }}
    />,
  );

  await expect(field.getByLabel(/Only these columns/)).toHaveValue("Email");
  await field.getByRole("button", { name: "Reload from server" }).click();

  await expect(field.getByRole("combobox")).toContainText("Secret");
  await expect(field.getByLabel(/Only these columns/)).toHaveValue(
    "Salary, Notes",
  );
  await expect(field.getByRole("button", { name: "Save" })).toHaveCount(0);
});
