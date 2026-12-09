import {
  expect,
  request as playwrightRequest,
  test,
  type APIRequestContext,
  type Browser,
  type Page,
} from "@playwright/test";

/**
 * Tenant MCP (docs/prd/IAM-access-management.md §8.3): one endpoint, `/mcp/`,
 * one token per person and client, every tool routed by its `workspace`
 * argument, and what a call may do decided by the token person's
 * permissions in that workspace, as they are at each call.
 *
 * Uses the people scripts/smoke/seed.sh made: smoke-admin (tenant admin) and
 * smoke-viewer (in /smoke-viewers, which this spec grants roles to).
 * Selectors are data-testid or the identity server's own form ids.
 */

const env = (name: string, fallback?: string): string => {
  const value = process.env[name] ?? fallback;
  if (!value)
    throw new Error(`${name} is not set; run scripts/smoke/seed.sh first`);
  return value;
};

const BASE_URL = env("BASE_URL", "http://localhost:3000").replace(/\/$/, "");
const ADMIN = {
  user: env("SMOKE_ADMIN_USER"),
  password: env("SMOKE_ADMIN_PASSWORD"),
};
const VIEWER = {
  user: env("SMOKE_VIEWER_USER"),
  password: env("SMOKE_VIEWER_PASSWORD"),
};
const VIEWERS_GROUP = env("SMOKE_VIEWERS_GROUP", "/smoke-viewers");
const FOLDER = env("SMOKE_FOLDER", "/mnt/corpora/smoke");

const RUN = process.env.SMOKE_RUN || Date.now().toString(36);
const A = `mcp-a-${RUN}`;
const B = `mcp-b-${RUN}`;
const C = `mcp-c-${RUN}`;

type Method = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

class Api {
  constructor(private readonly request: APIRequestContext) {}

  async call<T = unknown>(
    method: Method,
    path: string,
    body?: unknown,
  ): Promise<{ status: number; body: T }> {
    const response = await this.request.fetch(`${BASE_URL}/api${path}`, {
      method,
      headers: {
        Origin: BASE_URL,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      data: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    let parsed: unknown = text;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      // keep the text
    }
    return { status: response.status(), body: parsed as T };
  }

  async ok<T = unknown>(
    method: Method,
    path: string,
    body?: unknown,
  ): Promise<T> {
    const result = await this.call<T>(method, path, body);
    expect(
      result.status,
      `${method} ${path}: ${JSON.stringify(result.body)}`,
    ).toBeLessThan(300);
    return result.body;
  }
}

async function signIn(
  page: Page,
  who: { user: string; password: string },
): Promise<void> {
  await page.goto("/auth/login/?returnTo=%2F");
  await page.locator("#username").fill(who.user);
  const password = page.locator("#password");
  if (!(await password.isVisible())) await page.locator("#kc-login").click();
  await password.fill(who.password);
  await page.locator("#kc-login").click();
  await expect(
    page
      .locator(
        '[data-testid="workspace-directory"], [data-testid="workspace-empty-state"]',
      )
      .first(),
  ).toBeVisible({ timeout: 60_000 });
}

async function signedIn(
  browser: Browser,
  who: { user: string; password: string },
) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signIn(page, who);
  return { context, page, api: new Api(context.request) };
}

type ToolResult = {
  isError?: boolean;
  content?: Array<{ text?: string }>;
  structuredContent?: unknown;
};
type ListedWorkspaces = {
  workspaces: Array<{ slug: string; permissions: string[] }>;
  default: string | null;
};

/** A stateless MCP client over plain HTTP, as any MCP client talks to `/mcp/`. */
class Mcp {
  private id = 0;
  constructor(
    private readonly http: APIRequestContext,
    readonly token: string,
    private readonly url = `${BASE_URL}/mcp/`,
  ) {}

  async raw(method: string, params: unknown = {}) {
    return this.http.post(this.url, {
      headers: {
        Authorization: `Bearer ${this.token}`,
        Accept: "application/json, text/event-stream",
        "Content-Type": "application/json",
      },
      data: JSON.stringify({ jsonrpc: "2.0", id: ++this.id, method, params }),
      maxRedirects: 0,
    });
  }

  async rpc<T>(method: string, params: unknown = {}): Promise<T> {
    const response = await this.raw(method, params);
    const text = await response.text();
    expect(response.status(), `${method}: ${text.slice(0, 300)}`).toBe(200);
    const json = text.trimStart().startsWith("{")
      ? text
      : text
          .split("\n")
          .find((line) => line.startsWith("data:"))!
          .slice(5);
    const parsed = JSON.parse(json) as { result?: T; error?: unknown };
    expect(parsed.error, `${method}: ${json.slice(0, 300)}`).toBeUndefined();
    return parsed.result as T;
  }

  async tools(): Promise<string[]> {
    return (
      await this.rpc<{ tools: Array<{ name: string }> }>("tools/list")
    ).tools.map((t) => t.name);
  }

  call(name: string, args: Record<string, unknown> = {}): Promise<ToolResult> {
    return this.rpc<ToolResult>("tools/call", { name, arguments: args });
  }

  async workspaces(): Promise<string[]> {
    const result = await this.call("list_workspaces");
    return (result.structuredContent as ListedWorkspaces).workspaces.map(
      (w) => w.slug,
    );
  }
}

const text = (result: ToolResult) => result.content?.[0]?.text ?? "";

test.describe.serial("tenant MCP: one token, permissions per workspace", () => {
  let admin: Awaited<ReturnType<typeof signedIn>>;
  let viewer: Awaited<ReturnType<typeof signedIn>>;
  let http: APIRequestContext;
  const ids: Record<string, string> = {};
  let adminToken = "";
  let adminAll: Mcp;
  let adminOnlyA: Mcp;
  let viewerMcp: Mcp;
  let viewerTokenId = "";
  let viewersGroupId = "";
  const tokenIds: string[] = [];

  const createWorkspace = async (slug: string) => {
    const groups = await admin.api.ok<Array<{ id: string; path: string }>>(
      "GET",
      "/namespaces/owning-groups",
    );
    const owner = groups.find((g) => g.path === "/admins") ?? groups[0]!;
    const created = await admin.api.ok<{ id: string; slug: string }>(
      "POST",
      "/namespaces",
      {
        name: slug,
        slug,
        ownerGroupId: owner.id,
      },
    );
    ids[slug] = created.id;
  };

  const grant = (slug: string, roleKey: string) =>
    admin.api.ok<{ id: string }>("POST", `/${slug}/access/grants`, {
      subjectType: "group",
      subjectId: viewersGroupId,
      roleKey,
    });

  const createToken = async (
    api: Api,
    name: string,
    workspaceIds: string[] | null = null,
  ) => {
    const made = await api.ok<{ id: string; plainTextToken: string }>(
      "POST",
      "/tenant/mcp/tokens",
      {
        name,
        workspaceIds,
      },
    );
    tokenIds.push(made.id);
    return made;
  };

  test.beforeAll(async ({ browser }) => {
    admin = await signedIn(browser, ADMIN);
    viewer = await signedIn(browser, VIEWER);
    http = await playwrightRequest.newContext();
  });

  test.afterAll(async () => {
    for (const id of tokenIds)
      await admin?.api.call("DELETE", `/tenant/mcp/tokens/${id}`);
    for (const id of Object.values(ids))
      await admin?.api.call("DELETE", `/namespaces/${id}`);
    await http?.dispose();
    await viewer?.context.close();
    await admin?.context.close();
  });

  test("the admin makes two workspaces", async () => {
    await createWorkspace(A);
    await createWorkspace(B);
    const groups = await admin.api.ok<Array<{ id: string; path: string }>>(
      "GET",
      `/${A}/access/groups`,
    );
    viewersGroupId = groups.find((g) => g.path === VIEWERS_GROUP)!.id;
    expect(viewersGroupId).toBeTruthy();
  });

  test("the account menu leads to MCP connections, where a token is made once and shown once", async () => {
    const { page } = admin;
    // Already on the directory since sign-in; the app may move on by itself
    // (aborting a second navigation), so wait for the menu instead.
    await page.goto("/").catch(() => undefined);
    await page.getByTestId("account-menu").click();
    await page.getByTestId("account-mcp").click();
    await expect(page.getByTestId("account-mcp-page")).toBeVisible({
      timeout: 60_000,
    });
    await expect(page.getByTestId("mcp-endpoint")).toContainText("/mcp/");

    await page.getByTestId("mcp-create-token").click();
    await page.getByTestId("mcp-token-name").fill(`All workspaces ${RUN}`);
    // Nothing ticked: every workspace, later ones included.
    await page.getByTestId("mcp-create-submit").click();
    await expect(page.getByTestId("mcp-token-reveal")).toBeVisible();
    adminToken = (await page
      .getByTestId("mcp-token-value")
      .textContent())!.trim();
    expect(adminToken).toMatch(/^cfmcp_[0-9a-f-]{36}\.[0-9a-f]{64}$/);
    const listed = await admin.api.ok<
      Array<{ id: string; name: string; workspaceIds: string[] | null }>
    >("GET", "/tenant/mcp/tokens");
    const mine = listed.find((t) => t.name === `All workspaces ${RUN}`)!;
    expect(mine.workspaceIds).toBeNull();
    tokenIds.push(mine.id);
    adminAll = new Mcp(http, adminToken);
  });

  test("the admin's token reaches every workspace and asks which one when none is named", async () => {
    const reached = await adminAll.workspaces();
    expect(reached).toEqual(expect.arrayContaining([A, B]));
    const tools = await adminAll.tools();
    expect(tools).toEqual(
      expect.arrayContaining([
        "list_workspaces",
        "search_sources",
        "create_source",
      ]),
    );

    const unnamed = await adminAll.call("search_sources");
    expect(unnamed.isError).toBe(true);
    expect(text(unnamed)).toContain("Several workspaces are available");

    const named = await adminAll.call("search_sources", { workspace: A });
    expect(named.isError, text(named)).toBeFalsy();
    const made = await adminAll.call("create_source", {
      workspace: A,
      type: "LOCAL_FOLDER",
      name: `MCP folder ${RUN}`,
      config: { type: "LOCAL_FOLDER", required: { path: FOLDER } },
    });
    expect(made.isError, text(made)).toBeFalsy();
    // Activity names the channel: an agent over MCP, not the app or the API.
    const activity = await admin.api.ok<{
      items: Array<{
        channel: string;
        via: string;
        operation: string;
        actor: string;
      }>;
    }>("GET", `/${A}/audit-events?limit=5`);
    expect(activity.items[0]).toMatchObject({
      channel: "mcp",
      via: "mcp-token",
      operation: "create_source",
    });
    expect(activity.items[0]!.actor).toMatch(/@mcp:/);
    const inA = await adminAll.call("search_sources", { workspace: A });
    expect(text(inA)).toContain(`MCP folder ${RUN}`);
    const inB = await adminAll.call("search_sources", { workspace: B });
    expect(text(inB)).not.toContain(`MCP folder ${RUN}`);
  });

  test("a token limited to one workspace reaches only it, and uses it by default", async () => {
    const made = await createToken(admin.api, `Only A ${RUN}`, [ids[A]!]);
    adminOnlyA = new Mcp(http, made.plainTextToken);
    expect(await adminOnlyA.workspaces()).toEqual([A]);
    const byDefault = await adminOnlyA.call("search_sources");
    expect(byDefault.isError, text(byDefault)).toBeFalsy();
    expect(text(byDefault)).toContain(`MCP folder ${RUN}`);
    const elsewhere = await adminOnlyA.call("search_sources", { workspace: B });
    expect(elsewhere.isError).toBe(true);
    expect(text(elsewhere)).toContain(`"${B}" is not available`);
  });

  test("a workspace made later is reached by the all-workspaces token, not the limited one", async () => {
    await createWorkspace(C);
    expect(await adminAll.workspaces()).toContain(C);
    expect(await adminOnlyA.workspaces()).not.toContain(C);
  });

  test("a viewer's token reaches only where they were given access, and only reads", async () => {
    const before = await createToken(viewer.api, `Viewer ${RUN}`);
    viewerTokenId = before.id;
    viewerMcp = new Mcp(http, before.plainTextToken);
    expect(await viewerMcp.workspaces()).not.toContain(A);

    await grant(A, "viewer");
    await expect
      .poll(() => viewerMcp.workspaces(), {
        timeout: 90_000,
        intervals: [3_000],
      })
      .toContain(A);
    expect(await viewerMcp.workspaces()).not.toContain(B);

    const read = await viewerMcp.call("search_sources", { workspace: A });
    expect(read.isError, text(read)).toBeFalsy();
    expect(text(read)).toContain(`MCP folder ${RUN}`);

    const write = await viewerMcp.call("create_source", {
      workspace: A,
      type: "LOCAL_FOLDER",
      name: "Not allowed",
      config: { type: "LOCAL_FOLDER", required: { path: FOLDER } },
    });
    expect(write.isError).toBe(true);
    expect(text(write)).toContain("needs the source.manage permission");
    expect(text(write)).toContain(`workspace ${A}`);

    const other = await viewerMcp.call("search_sources", { workspace: B });
    expect(other.isError).toBe(true);
  });

  test("a new role on another workspace opens its tools there, the same token, no edit", async () => {
    await grant(B, "source-manager");
    await expect
      .poll(() => viewerMcp.workspaces(), {
        timeout: 90_000,
        intervals: [3_000],
      })
      .toContain(B);
    expect(await viewerMcp.tools()).toContain("create_source");

    const inB = await viewerMcp.call("create_source", {
      workspace: B,
      type: "LOCAL_FOLDER",
      name: `Viewer folder ${RUN}`,
      config: { type: "LOCAL_FOLDER", required: { path: FOLDER } },
    });
    expect(inB.isError, text(inB)).toBeFalsy();
    // Still only a viewer in A.
    const inA = await viewerMcp.call("create_source", {
      workspace: A,
      type: "LOCAL_FOLDER",
      name: "Still not allowed",
      config: { type: "LOCAL_FOLDER", required: { path: FOLDER } },
    });
    expect(text(inA)).toContain("needs the source.manage permission");
    // Two workspaces now, so nothing is chosen for them.
    expect(text(await viewerMcp.call("search_sources"))).toContain(
      "Several workspaces are available",
    );
  });

  test("a paused workspace can be read, not changed, over MCP", async () => {
    await admin.api.ok("PATCH", `/namespaces/${ids[B]}`, { paused: true });
    try {
      await expect
        .poll(
          async () =>
            text(
              await adminAll.call("create_source", {
                workspace: B,
                type: "LOCAL_FOLDER",
                name: "Paused",
                config: { type: "LOCAL_FOLDER", required: { path: FOLDER } },
              }),
            ),
          { timeout: 60_000, intervals: [3_000] },
        )
        .toContain("paused");
      const read = await adminAll.call("search_sources", { workspace: B });
      expect(read.isError, text(read)).toBeFalsy();
    } finally {
      await admin.api.ok("PATCH", `/namespaces/${ids[B]}`, { paused: false });
    }
  });

  test("a workspace that switches MCP off drops out of every token", async () => {
    await admin.api.ok("PUT", `/${C}/instance-settings`, { mcpEnabled: false });
    await expect
      .poll(() => adminAll.workspaces(), {
        timeout: 60_000,
        intervals: [3_000],
      })
      .not.toContain(C);
    const refused = await adminAll.call("search_sources", { workspace: C });
    expect(refused.isError).toBe(true);
  });

  test("a workspace's MCP connections list who connects there and what they may do, own first", async () => {
    const { page } = admin;
    await page.goto(`/${B}/settings/?tab=mcp`);
    await expect(page.getByTestId("mcp-connections")).toBeVisible({
      timeout: 60_000,
    });
    const rows = page.getByTestId("mcp-connection-row");
    await expect(rows.first()).toHaveAttribute("data-mine", "true");
    // Only tokens that reach B: the all-workspaces one, not the one limited to A.
    await expect(
      page.locator(
        `[data-testid="mcp-connection-row"][data-token-name="All workspaces ${RUN}"]`,
      ),
    ).toBeVisible();
    await expect(
      page.locator(
        `[data-testid="mcp-connection-row"][data-token-name="Only A ${RUN}"]`,
      ),
    ).toHaveCount(0);
    // The viewer's token, with the role their group holds in B.
    const theirs = page.locator(
      `[data-testid="mcp-connection-row"][data-token-name="Viewer ${RUN}"]`,
    );
    await expect(theirs).toHaveAttribute("data-mine", "false");
    await expect(theirs.getByTestId("mcp-connection-roles")).toContainText(
      "Source manager",
    );
    // Nothing to manage here: no token buttons, one way to your own page.
    await expect(page.getByTestId("mcp-token-edit")).toHaveCount(0);
    await expect(page.getByTestId("mcp-create-token")).toHaveCount(0);

    await page.getByTestId("mcp-manage-own").click();
    await expect(page.getByTestId("account-mcp-page")).toBeVisible({
      timeout: 60_000,
    });
    const back = page.getByTestId("account-mcp-back");
    await expect(back).toContainText(B);
    await back.click();
    await expect(page.getByTestId("mcp-connections")).toBeVisible({
      timeout: 60_000,
    });
    expect(new URL(page.url()).pathname).toContain(`/${B}/settings`);
  });

  test("a token for chosen workspaces is made with the drop-down", async () => {
    const { page } = admin;
    await page.goto("/account/mcp/");
    await page.getByTestId("mcp-create-token").click();
    await page.getByTestId("mcp-token-name").fill(`Chosen ${RUN}`);
    await page.getByTestId("mcp-workspace-picker").click();
    await page
      .locator(`[data-testid="mcp-workspace-option-${B}"]:visible`)
      .click();
    await page.keyboard.press("Escape");
    await page.getByTestId("mcp-create-submit").click();
    await expect(page.getByTestId("mcp-token-reveal")).toBeVisible();
    const listed = await admin.api.ok<
      Array<{ id: string; name: string; workspaceIds: string[] | null }>
    >("GET", "/tenant/mcp/tokens");
    const chosen = listed.find((t) => t.name === `Chosen ${RUN}`)!;
    tokenIds.push(chosen.id);
    expect(chosen.workspaceIds).toEqual([ids[B]]);
  });

  test("people see their own tokens; the tenant admin sees everyone's", async () => {
    const own = await viewer.api.ok<Array<{ name: string }>>(
      "GET",
      "/tenant/mcp/tokens",
    );
    expect(own.map((t) => t.name)).toEqual([`Viewer ${RUN}`]);
    const everyone = await admin.api.ok<Array<{ name: string; mine: boolean }>>(
      "GET",
      "/tenant/mcp/tokens",
    );
    expect(everyone.find((t) => t.name === `Viewer ${RUN}`)?.mine).toBe(false);
    // The tenant admin may stop someone else's token, never change or
    // restore it: that would act for its owner unasked.
    const viewersToken = everyone.find(
      (t) => t.name === `Viewer ${RUN}`,
    ) as unknown as { id: string };
    for (const change of [
      { name: "renamed" },
      { isActive: true },
      { workspaceIds: null },
    ]) {
      const refused = await admin.api.call(
        "PATCH",
        `/tenant/mcp/tokens/${viewersToken.id}`,
        change,
      );
      expect(refused.status).toBe(403);
    }
    // Tokens show up in the tenant's activity.
    const events = await admin.api.ok<{
      items: Array<{
        action: string;
        actor: string;
        detail: { name?: string };
      }>;
    }>(
      "GET",
      `/tenant/audit-events?action=mcp.token.created&search=${encodeURIComponent(`Viewer ${RUN}`)}`,
    );
    expect(events.items.map((e) => e.detail.name)).toContain(`Viewer ${RUN}`);
    // Someone else's token is not theirs to change.
    const adminOnly = everyone.find(
      (t) => t.name === `Only A ${RUN}`,
    ) as unknown as { id: string };
    const foreign = await viewer.api.call(
      "PATCH",
      `/tenant/mcp/tokens/${adminOnly.id}`,
      { isActive: false },
    );
    expect(foreign.status).toBe(404);
  });

  test("taking access away and revoking a token stop it at the next call", async () => {
    const grants = await admin.api.ok<
      Array<{ id: string; subjectId: string; scopeType: string }>
    >("GET", `/${A}/access/grants`);
    for (const g of grants.filter(
      (g) => g.subjectId === viewersGroupId && g.scopeType === "workspace",
    )) {
      await admin.api.ok("DELETE", `/${A}/access/grants/${g.id}`);
    }
    await expect
      .poll(() => viewerMcp.workspaces(), {
        timeout: 90_000,
        intervals: [3_000],
      })
      .not.toContain(A);

    await viewer.api.ok("PATCH", `/tenant/mcp/tokens/${viewerTokenId}`, {
      isActive: false,
    });
    const revoked = await viewerMcp.raw("tools/list");
    expect(revoked.status()).toBe(401);
    expect(revoked.headers()["www-authenticate"]).toContain("classifyre-mcp");
  });

  test("the old per-workspace URL answers with a pointer, and a wrong token gets 401", async () => {
    const old = await new Mcp(http, adminToken, `${BASE_URL}/${A}/mcp/`).raw(
      "tools/list",
    );
    expect(old.status()).toBe(404);
    // No SSE stream to open: 405, which stops clients probing for legacy SSE.
    const get = await http.get(`${BASE_URL}/mcp/`, { maxRedirects: 0 });
    expect(get.status()).toBe(405);
    expect(get.headers()["allow"]).toBe("POST");
    const wrong = await new Mcp(
      http,
      "cfmcp_00000000-0000-4000-8000-000000000000.deadbeefdeadbeefdeadbeefdeadbeef",
    ).raw("tools/list");
    expect(wrong.status()).toBe(401);
  });
});
