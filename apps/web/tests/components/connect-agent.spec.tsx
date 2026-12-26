import * as React from "react";
import { expect, test } from "@playwright/experimental-ct-react";
import { ConnectAgentHarness } from "./fixtures/connect-agent-harness";

type CtPage = Parameters<Parameters<typeof test>[2]>[0]["page"];

const IN_WORKSPACE = { hooksConfig: { pathname: "/shop/workflows/w-1" } };
const PLAIN = "cfmcp_11111111-1111-4111-8111-111111111111.0123456789abcdef";

const token = (id: string, over: object = {}) => ({
  id,
  name: id,
  tokenPreview: "cfmcp_1111...cdef",
  owner: "user:ann",
  mine: true,
  isActive: true,
  workspaceIds: null,
  lastUsedAt: null,
  createdAt: "2026-12-01T09:00:00.000Z",
  updatedAt: "2026-12-01T09:00:00.000Z",
  ...over,
});

/** Answers the token routes from a list, and returns what was sent to them. */
async function mockMcp(page: CtPage, tokens: ReturnType<typeof token>[]) {
  const sent: { method: string; body: unknown }[] = [];
  const json = (body: unknown) => ({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify(body),
  });
  await page.route(/\/tenant\/mcp(\/|$)/, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/workspaces")) {
      return route.fulfill(
        json([
          {
            id: "ws-1",
            slug: "shop",
            name: "Shop",
            mcpEnabled: true,
            paused: false,
          },
        ]),
      );
    }
    if (!path.includes("/tokens")) {
      return route.fulfill(
        json({
          endpointPath: "/mcp/",
          transport: "http",
          authScheme: "Bearer",
          tokenPrefix: "cfmcp",
          authHeaderExample: "",
          bestPractices: [],
          capabilityGroups: [],
          prompts: [],
        }),
      );
    }
    const method = route.request().method();
    if (method === "GET") return route.fulfill(json(tokens));
    const body = route.request().postDataJSON();
    sent.push({ method, body });
    if (method === "POST") {
      const made = token("made", { workspaceIds: ["ws-1"] });
      tokens.unshift(made);
      return route.fulfill(json({ ...made, plainTextToken: PLAIN }));
    }
    const one = tokens.find((entry) => path.endsWith(entry.id))!;
    Object.assign(one, body);
    return route.fulfill(json(one));
  });
  return sent;
}

test("starts with a new connection, and shows its token in full", async ({
  mount,
  page,
}) => {
  const sent = await mockMcp(page, []);
  await mount(<ConnectAgentHarness />, IN_WORKSPACE);
  await page.getByTestId("workflow-connect-agent").click();
  // Nothing to go on with yet.
  await expect(page.getByTestId("agent-connection-existing")).toBeDisabled();

  await page.getByTestId("agent-create-token").click();
  await expect(page.getByTestId("agent-token")).toHaveText(PLAIN);
  // The command to paste holds the token too: what is shown is what is copied.
  await expect(
    page.getByText(`--header "Authorization: Bearer ${PLAIN}"`),
  ).toBeVisible();
  expect(sent).toEqual([
    { method: "POST", body: { name: "Claude Code", workspaceIds: ["ws-1"] } },
  ]);

  // Where the token is a step by itself it is not there twice.
  await page.getByTestId("agent-client-claude").click();
  await expect(page.getByText(PLAIN)).toHaveCount(1);
});

test("goes on with a connection somebody has, and lets one in", async ({
  mount,
  page,
}) => {
  const sent = await mockMcp(page, [
    token("Elsewhere", { workspaceIds: ["ws-2"] }),
    token("Laptop", { lastUsedAt: "2026-12-20T09:00:00.000Z" }),
    token("Revoked", { isActive: false }),
    token("Somebody else's", { mine: false }),
  ]);
  await mount(<ConnectAgentHarness />, IN_WORKSPACE);
  await page.getByTestId("workflow-connect-agent").click();
  await page.getByTestId("agent-connection-existing").click();

  const choices = page.getByTestId("agent-connections").getByRole("radio");
  await expect(choices).toHaveCount(2);
  await expect(choices.first()).toContainText("Laptop");
  await expect(choices.first()).toBeChecked();
  await expect(page.getByTestId("agent-connected")).toBeVisible();

  await choices.nth(1).click();
  await expect(page.getByTestId("agent-connected")).toBeHidden();
  await page.getByTestId("agent-let-in").click();
  await expect(page.getByTestId("agent-connected")).toBeVisible();
  // What it reached before stays.
  expect(sent).toEqual([
    { method: "PATCH", body: { workspaceIds: ["ws-2", "ws-1"] } },
  ]);
});

test("lets agents in with the first step, not by opening the panel", async ({
  mount,
  page,
}) => {
  await mockMcp(page, []);
  const stored: unknown[] = [];
  await page.route("**/workflows/w-1/agent-access", (route) => {
    const body = route.request().postDataJSON();
    stored.push(body);
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        id: "w-1",
        name: "Totals",
        agentAccess: body.enabled,
        inputs: [],
        outputs: [],
        cells: [],
        results: [],
        dataProducts: [],
        updatedAt: "2026-12-24T09:00:00.000Z",
      }),
    });
  });
  await mount(<ConnectAgentHarness agentAccess={false} />, IN_WORKSPACE);
  await page.getByTestId("workflow-connect-agent").click();
  const allowed = page.getByTestId("workflow-agent-access");
  await expect(allowed).toBeChecked();
  await expect(page.getByTestId("agent-create-token")).toBeEnabled();
  expect(stored).toEqual([]);

  // Switched off first: connecting does not switch it on again.
  await allowed.click();
  await page.getByTestId("agent-copy-prompt").click();
  await expect(allowed).not.toBeChecked();
  expect(stored).toEqual([]);

  // As it opens: the first step saves it.
  await page.keyboard.press("Escape");
  await page.getByTestId("workflow-connect-agent").click();
  await page.getByTestId("agent-create-token").click();
  await expect(page.getByTestId("agent-token")).toHaveText(PLAIN);
  await expect(allowed).toBeChecked();
  expect(stored).toEqual([{ enabled: true }]);
});
