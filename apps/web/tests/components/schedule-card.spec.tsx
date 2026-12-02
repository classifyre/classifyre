import * as React from "react";
import { expect, test } from "@playwright/experimental-ct-react";
import { ScheduleCardHarness } from "./fixtures/schedule-card-harness";

test("a new source starts enabled on a randomized daily cron with no mode selector", async ({
  mount,
}) => {
  const component = await mount(<ScheduleCardHarness />);

  await expect(component.getByRole("switch")).toBeChecked();
  await expect(
    component.getByRole("button", { name: /Automatic/ }),
  ).toHaveCount(0);
  await expect(
    component.getByRole("button", { name: /Fixed schedule/ }),
  ).toHaveCount(0);

  await expect(component.getByText("Frequency")).toBeVisible();
  await expect(
    component.getByRole("button", { name: /Daily/ }),
  ).toBeVisible();
  await expect(
    component.getByRole("button", { name: /Nightly/ }),
  ).toBeVisible();

  const cronInput = component.getByPlaceholder("e.g. 30 6 * * 1-5");
  await expect(cronInput).toBeVisible();
  await expect(cronInput).toHaveValue(/^\d{1,2} \d{1,2} \* \* \*$/);
});

test("switching the schedule off hides the presets and cron controls", async ({
  mount,
}) => {
  const component = await mount(<ScheduleCardHarness />);

  await component.getByRole("switch").click();

  await expect(component.getByText("Frequency")).toBeHidden();
  await expect(component.getByPlaceholder("e.g. 30 6 * * 1-5")).toBeHidden();
  await expect(
    component.getByText("Toggle on to enable automated ingestion"),
  ).toBeVisible();
});

test("switching the schedule back on generates a randomized daily cron", async ({
  mount,
}) => {
  const component = await mount(<ScheduleCardHarness />);

  await component.getByRole("switch").click();
  await component.getByRole("switch").click();

  await expect(component.getByText("Frequency")).toBeVisible();
  await expect(component.getByPlaceholder("e.g. 30 6 * * 1-5")).toHaveValue(
    /^\d{1,2} \d{1,2} \* \* \*$/,
  );
});
