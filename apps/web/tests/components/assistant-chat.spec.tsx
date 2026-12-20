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
  const suggestions = log.getByTestId("assistant-suggestions");
  await expect(suggestions).toBeVisible();
  // Questions and changes are offered apart, each under its own name.
  await expect(
    suggestions.locator('[data-kind="question"]').first(),
  ).toContainText("Ask next");
  await expect(
    suggestions.locator('[data-kind="change"]').first(),
  ).toContainText("Ask for a change");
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

test("types in the conversation, then folds the steps under the answer", async ({
  mount,
}) => {
  const component = await mount(<AssistantChatHarness />);
  await component.getByTestId("assistant-suggestion-find").click();

  // Nothing to choose while an answer is on its way.
  await expect(component.getByTestId("assistant-suggestions")).toHaveCount(0);
  const working = component
    .getByTestId("assistant-log")
    .getByTestId("assistant-working");
  await expect(working).toBeVisible();
  await expect(component.getByTestId("assistant-stop")).toBeVisible();
  await expect(working.getByTestId("assistant-step")).toContainText(
    "Checking the SQL",
  );

  const proposal = component.getByTestId("assistant-proposal");
  await expect(proposal).toBeVisible();
  await expect(component.getByTestId("assistant-working")).toHaveCount(0);

  // What it did sits under the answer, closed, with the calls inside.
  const toggle = component.getByTestId("assistant-steps-toggle");
  await expect(toggle).toHaveText(/2 steps/);
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(component.getByTestId("assistant-step")).toHaveCount(0);
  await toggle.click();
  await expect(component.getByTestId("assistant-step")).toHaveCount(2);
  await expect(
    component.getByText("suggest_data_product_inputs · orders"),
  ).toBeVisible();

  // The answer offers where to go next.
  await expect(
    component.getByTestId("assistant-suggestion-months"),
  ).toHaveAttribute("data-kind", "question");
  await expect(
    component.getByTestId("assistant-suggestion-sort"),
  ).toHaveAttribute("data-kind", "change");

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
