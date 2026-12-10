import * as React from "react";
import { expect, test } from "@playwright/experimental-ct-react";
import { AiProvidersCard } from "@/components/ai-providers-card";
import { AiProviderForm } from "@/components/ai-provider-form";
import type { AiProviderConfigResponseDto } from "@workspace/api-client";

// Derive the page fixture type from the component-test `test` so this helper
// stays in sync with the playwright-core version the fixtures use.
type CtPage = Parameters<Parameters<typeof test>[2]>[0]["page"];

type StoredProvider = {
  id: string;
  name: string;
  provider: "OPENAI_COMPATIBLE" | "CLAUDE" | "GEMINI";
  model: string;
  hasApiKey: boolean;
  apiKeyPreview: string | null;
  baseUrl: string | null;
  contextSize: number | null;
  createdAt: string;
  updatedAt: string;
};

function baseSettings(
  aiProviderConfigId: string | null,
  agentAiProviderConfigId: string | null,
) {
  return {
    id: 1,
    mcpEnabled: true,
    language: "ENGLISH",
    timezone: "UTC",
    timeFormat: "TWELVE_HOUR",
    aiProviderConfigId,
    agentAiProviderConfigId,
    createdAt: "2026-03-10T00:00:00.000Z",
    updatedAt: "2026-03-10T00:00:00.000Z",
  };
}

async function mockApi(page: CtPage, initial: StoredProvider[]) {
  const providers = [...initial];
  let assistantId: string | null = null;
  let agentsId: string | null = null;
  const createPayloads: Array<Record<string, unknown>> = [];
  let testCalls = 0;

  await page.route("**/instance-settings", async (route) => {
    if (route.request().method() === "PUT") {
      const payload = (route.request().postDataJSON() ?? {}) as {
        aiProviderConfigId?: string | null;
        agentAiProviderConfigId?: string | null;
      };
      if ("aiProviderConfigId" in payload) {
        assistantId = payload.aiProviderConfigId ?? null;
      }
      if ("agentAiProviderConfigId" in payload) {
        agentsId = payload.agentAiProviderConfigId ?? null;
      }
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(
        baseSettings(assistantId, agentsId),
      ),
    });
  });

  await page.route("**/ai-provider-configs", async (route) => {
    const method = route.request().method();
    if (method === "POST") {
      const payload = (route.request().postDataJSON() ?? {}) as Record<
        string,
        unknown
      >;
      createPayloads.push(payload);
      const created: StoredProvider = {
        id: `cfg-${providers.length + 1}`,
        name: String(payload.name ?? ""),
        provider: (payload.provider as StoredProvider["provider"]) ?? "CLAUDE",
        model: typeof payload.model === "string" ? payload.model : "",
        hasApiKey:
          typeof payload.apiKey === "string" && payload.apiKey.length > 0,
        apiKeyPreview:
          typeof payload.apiKey === "string" && payload.apiKey.length > 0
            ? "sk-t...1234"
            : null,
        baseUrl: typeof payload.baseUrl === "string" ? payload.baseUrl : null,
        contextSize:
          typeof payload.contextSize === "number" ? payload.contextSize : null,
        createdAt: "2026-03-10T00:00:00.000Z",
        updatedAt: "2026-03-10T00:00:00.000Z",
      };
      providers.push(created);
      await route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify(created),
      });
      return;
    }
    // GET list
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(providers),
    });
  });

  await page.route("**/ai-provider-configs/*", async (route) => {
    const id = route.request().url().split("/").pop() ?? "";
    const idx = providers.findIndex((p) => p.id === id);
    if (route.request().method() === "DELETE") {
      if (idx >= 0) providers.splice(idx, 1);
      await route.fulfill({
        status: 204,
        contentType: "application/json",
        body: "",
      });
      return;
    }
    // PUT update
    const payload = (route.request().postDataJSON() ?? {}) as Record<
      string,
      unknown
    >;
    const existing = providers[idx];
    const updated: StoredProvider = {
      id,
      name:
        typeof payload.name === "string"
          ? payload.name
          : (existing?.name ?? ""),
      provider:
        (payload.provider as StoredProvider["provider"]) ??
        existing?.provider ??
        "CLAUDE",
      model:
        typeof payload.model === "string"
          ? payload.model
          : (existing?.model ?? ""),
      hasApiKey:
        typeof payload.apiKey === "string"
          ? payload.apiKey.length > 0
          : (existing?.hasApiKey ?? false),
      apiKeyPreview: existing?.apiKeyPreview ?? null,
      baseUrl:
        typeof payload.baseUrl === "string"
          ? payload.baseUrl || null
          : (existing?.baseUrl ?? null),
      contextSize:
        typeof payload.contextSize === "number"
          ? payload.contextSize
          : (existing?.contextSize ?? null),
      createdAt: existing?.createdAt ?? "2026-03-10T00:00:00.000Z",
      updatedAt: "2026-03-10T12:00:00.000Z",
    };
    if (idx >= 0) providers[idx] = updated;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(updated),
    });
  });

  await page.route("**/custom-detectors", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([]),
    });
  });

  await page.route("**/ai-provider-configs/*/test", async (route) => {
    testCalls += 1;
    const id = route.request().url().split("/").slice(-2, -1)[0];
    const found = providers.find((p) => p.id === id) ?? providers[0];
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        status: "PASS",
        category: "CONNECTION",
        provider: found?.provider ?? "CLAUDE",
        model: found?.model ?? "",
        message: "Prod Claude connected successfully and returned a response.",
        details: [
          "The provider accepted a real completion request.",
          "The configured model returned content before the timeout.",
        ],
        durationMs: 84,
        inputTokens: 12,
        outputTokens: 7,
        responsePreview: '{"status":"ok"}',
      }),
    });
  });

  return {
    getCreatePayloads: () => createPayloads,
    getAssistantId: () => assistantId,
    getAgentsId: () => agentsId,
    getTestCalls: () => testCalls,
  };
}

test("provider creation uses a dedicated Settings AI page", async ({
  mount,
  page,
}) => {
  await mockApi(page, []);
  const component = await mount(<AiProvidersCard />);
  await expect(component.getByText("No AI providers yet.")).toBeVisible();
  await expect(
    component.getByRole("link", { name: "Add provider" }),
  ).toHaveAttribute("href", "/settings/ai/providers/new");
});

test("provider editing uses its dedicated page", async ({ mount, page }) => {
  await mockApi(page, [
    {
      id: "cfg-1",
      name: "Prod Claude",
      provider: "CLAUDE",
      model: "claude-sonnet-4-5",
      hasApiKey: true,
      apiKeyPreview: "sk-c...9999",
      baseUrl: null,
      contextSize: 200000,
      createdAt: "2026-03-10T00:00:00.000Z",
      updatedAt: "2026-03-10T00:00:00.000Z",
    },
  ]);

  const component = await mount(<AiProvidersCard />);
  await expect(component.getByTitle("Edit")).toHaveAttribute(
    "href",
    "/settings/ai/providers/cfg-1/edit",
  );
});

test("provider assignments enable and disable Assistant and Automated agents independently", async ({
  mount,
  page,
}) => {
  const mock = await mockApi(page, [
    {
      id: "cfg-1",
      name: "Shared Claude",
      provider: "CLAUDE",
      model: "claude-sonnet-4-5",
      hasApiKey: true,
      apiKeyPreview: "sk-c...9999",
      baseUrl: null,
      contextSize: 200000,
      createdAt: "2026-03-10T00:00:00.000Z",
      updatedAt: "2026-03-10T00:00:00.000Z",
    },
  ]);

  const component = await mount(<AiProvidersCard />);

  await expect(
    component.getByRole("switch", { name: "AI Assistant", exact: true }),
  ).toHaveCount(0);
  await expect(
    component.getByRole("switch", { name: "Automated agents", exact: true }),
  ).toHaveCount(0);

  const assistant = component.getByRole("switch", {
    name: "Use for AI Assistant — Shared Claude",
  });
  await assistant.click();
  await component
    .getByRole("switch", { name: "Default for automated agents — Shared Claude" })
    .click();

  await expect.poll(() => mock.getAssistantId()).toBe("cfg-1");
  await expect.poll(() => mock.getAgentsId()).toBe("cfg-1");

  await assistant.click();
  await expect.poll(() => mock.getAssistantId()).toBeNull();
  expect(mock.getAgentsId()).toBe("cfg-1");
});

test("assigning another provider replaces the previous role assignment", async ({
  mount,
  page,
}) => {
  const mock = await mockApi(page, [
    {
      id: "cfg-1",
      name: "Primary Claude",
      provider: "CLAUDE",
      model: "claude-sonnet-4-5",
      hasApiKey: true,
      apiKeyPreview: "sk-c...1111",
      baseUrl: null,
      contextSize: 200000,
      createdAt: "2026-03-10T00:00:00.000Z",
      updatedAt: "2026-03-10T00:00:00.000Z",
    },
    {
      id: "cfg-2",
      name: "Backup Gemini",
      provider: "GEMINI",
      model: "gemini-2.0-flash",
      hasApiKey: true,
      apiKeyPreview: "AIza...2222",
      baseUrl: null,
      contextSize: 1000000,
      createdAt: "2026-03-10T00:00:00.000Z",
      updatedAt: "2026-03-10T00:00:00.000Z",
    },
  ]);

  const component = await mount(<AiProvidersCard />);
  const primary = component.getByRole("switch", {
    name: "Use for AI Assistant — Primary Claude",
  });
  const backup = component.getByRole("switch", {
    name: "Use for AI Assistant — Backup Gemini",
  });

  await primary.click();
  await expect.poll(() => mock.getAssistantId()).toBe("cfg-1");
  await backup.click();
  await expect.poll(() => mock.getAssistantId()).toBe("cfg-2");
  await expect(primary).not.toBeChecked();
  await expect(backup).toBeChecked();
});

test("connection diagnostics explain a successful provider test", async ({
  mount,
  page,
}) => {
  const mock = await mockApi(page, [
    {
      id: "cfg-1",
      name: "Prod Claude",
      provider: "CLAUDE",
      model: "claude-sonnet-4-5",
      hasApiKey: true,
      apiKeyPreview: "sk-c...9999",
      baseUrl: null,
      contextSize: 200000,
      createdAt: "2026-03-10T00:00:00.000Z",
      updatedAt: "2026-03-10T00:00:00.000Z",
    },
  ]);

  const provider = {
    id: "cfg-1",
    name: "Prod Claude",
    provider: "CLAUDE",
    model: "claude-sonnet-4-5",
    hasApiKey: true,
    apiKeyPreview: "sk-c...9999",
    baseUrl: null,
    contextSize: 200000,
    supportsVision: false,
    inputCostPerMTok: null,
    outputCostPerMTok: null,
    createdAt: new Date("2026-03-10T00:00:00.000Z"),
    updatedAt: new Date("2026-03-10T00:00:00.000Z"),
  } as AiProviderConfigResponseDto;
  await mount(
    <AiProviderForm
      config={provider}
      onSaved={() => undefined}
      onCancel={() => undefined}
    />,
  );
  await page.getByRole("button", { name: "Test connection" }).click();

  await expect.poll(() => mock.getTestCalls()).toBe(1);
  await expect(
    page.getByText(
      "Prod Claude connected successfully and returned a response.",
    ),
  ).toBeVisible();
  await expect(
    page.getByText("The provider accepted a real completion request."),
  ).toBeVisible();
  await expect(page.getByText('{"status":"ok"}')).toBeVisible();
});
