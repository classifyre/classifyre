import * as React from "react";
import { expect, test } from "@playwright/experimental-ct-react";
import { NotificationPreferences } from "@/components/notifications/notification-preferences";

const PREFERENCES = {
  emailEnabled: true,
  email: "ines@example.com",
  kinds: [
    {
      kind: "source_scans",
      topic: "sources",
      needsAction: false,
      app: true,
      email: true,
    },
    {
      kind: "source_changes",
      topic: "sources",
      needsAction: false,
      app: true,
      email: true,
    },
  ],
  follows: [],
};

test("a choice that was not saved is taken back, and no other", async ({
  mount,
  page,
}) => {
  const answers: Record<string, () => void> = {};
  await page.route("**/notifications/preferences**", async (route) => {
    const request = route.request();
    if (request.method() === "GET") return route.fulfill({ json: PREFERENCES });
    const kind = request.url().split("/").at(-1)!;
    await new Promise<void>((resolve) => (answers[kind] = resolve));
    return kind === "source_scans"
      ? route.fulfill({ status: 500, json: { message: "No database." } })
      : route.fulfill({ json: PREFERENCES });
  });
  const component = await mount(<NotificationPreferences />);
  const scans = component.getByTestId("notify-email-source_scans");
  const changes = component.getByTestId("notify-email-source_changes");
  await scans.click();
  await changes.click();
  // Both show the choice before anything is saved.
  await expect(scans).not.toBeChecked();
  await expect(changes).not.toBeChecked();
  await expect.poll(() => Object.keys(answers)).toEqual(["source_scans"]);
  answers.source_scans!();
  await expect.poll(() => Object.keys(answers)).toHaveLength(2);
  answers.source_changes!();
  await expect(scans).toBeChecked();
  await expect(changes).not.toBeChecked();
});
