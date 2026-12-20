import { expect, test } from "@playwright/experimental-ct-react";
import { AssistantChatHarness } from "./fixtures/assistant-chat-harness";

test("offers suggestions inside the conversation, not by the composer", async ({
  mount,
}) => {
  const component = await mount(<AssistantChatHarness />);
  const log = component.getByTestId("assistant-log");

  await expect(component.getByTestId("assistant-subject")).toHaveText(
    "Revenue by region · draft",
  );
  await expect(log.getByTestId("assistant-greeting")).toContainText(
    "Nothing is on the canvas yet.",
  );
  await expect(log.getByTestId("assistant-suggestions")).toBeVisible();
  // The composer holds only the text box and its one button.
  await expect(component.getByTestId("assistant-send")).toBeDisabled();
  await expect(component.getByTestId("assistant-stop")).toHaveCount(0);
});

test("a suggestion can start the message instead of sending it", async ({
  mount,
}) => {
  const component = await mount(<AssistantChatHarness />);
  await component.getByTestId("assistant-suggestion-columns").click();
  await expect(component.getByTestId("assistant-input")).toHaveValue(
    "I need these columns: ",
  );
  await expect(component.getByTestId("assistant-message")).toHaveCount(0);
});

test("shows the steps where the answer lands, then the proposal", async ({
  mount,
}) => {
  const component = await mount(<AssistantChatHarness />);
  await component.getByTestId("assistant-suggestion-find").click();

  // The suggestions go once the person has written.
  await expect(component.getByTestId("assistant-suggestions")).toHaveCount(0);
  const working = component
    .getByTestId("assistant-log")
    .getByTestId("assistant-working");
  await expect(working).toBeVisible();
  await expect(component.getByTestId("assistant-stop")).toBeVisible();
  await expect(working.getByTestId("assistant-step").first()).toContainText(
    "orders",
  );
  await expect(working.getByText("Checking the SQL")).toBeVisible();

  const proposal = component.getByTestId("assistant-proposal");
  await expect(proposal).toBeVisible();
  await expect(component.getByTestId("assistant-working")).toHaveCount(0);
  await expect(component.getByText("2 steps")).toBeVisible();
  await expect(proposal.locator('[data-kind="added"]')).toContainText(
    "SELECT region, month",
  );
  await expect(proposal.locator('[data-kind="removed"]')).toContainText(
    "SELECT region",
  );

  await proposal.getByTestId("assistant-proposal-apply").click();
  await expect(proposal).toHaveAttribute("data-status", "applied");
  await proposal.getByTestId("assistant-proposal-undo").click();
  await expect(proposal).toHaveAttribute("data-status", "undone");
  await expect(proposal.getByTestId("assistant-proposal-redo")).toBeVisible();
  await expect(component.getByTestId("harness-log")).toHaveText(
    "apply:answer,undo:answer",
  );
});

test("Stop ends the answer in place", async ({ mount }) => {
  const component = await mount(<AssistantChatHarness />);
  await component.getByTestId("assistant-input").fill("add revenue per month");
  await component.getByTestId("assistant-input").press("Enter");
  await component.getByTestId("assistant-stop").click();
  await expect(component.getByTestId("assistant-working")).toHaveCount(0);
  await expect(component.getByTestId("assistant-send")).toBeVisible();
  await expect(component.getByTestId("harness-log")).toHaveText("stop");
});

test("Not this gives the composer back", async ({ mount }) => {
  const component = await mount(<AssistantChatHarness />);
  await component.getByTestId("assistant-suggestion-find").click();
  await component.getByTestId("assistant-proposal-decline").click();
  await expect(component.getByTestId("assistant-proposal")).toHaveAttribute(
    "data-status",
    "declined",
  );
  await expect(component.getByTestId("assistant-input")).toBeFocused();
});

test("lists earlier chats about the same thing", async ({ mount, page }) => {
  const component = await mount(<AssistantChatHarness />);
  await component.getByTestId("assistant-earlier").click();
  await page.getByTestId("assistant-earlier-old").click();
  await expect(component.getByTestId("harness-log")).toHaveText("open:old");
});
