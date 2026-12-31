import {
  expect,
  type APIRequestContext,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
import {
  BASE_URL,
  requireEnv,
  RUN,
  S3_ENDPOINT,
  SEMANTIC_QUERY,
  SLUG,
  type Credentials,
} from "./env";

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface CatalogTable {
  assetId: string;
  name: string;
  sqlName: string;
  canQuery: boolean;
}

export interface QueryRun {
  id: string;
  status: string;
  rowCount: number | null;
  error: { code: string; message?: string } | null;
}

export interface Workflow {
  id: string;
  revision: number;
  canKeepResults: boolean;
}

export interface WorkflowRun {
  id: string;
  status: string;
  error: { code: string; message: string } | null;
}

export interface Session {
  context: BrowserContext;
  page: Page;
  api: Api;
}

/**
 * Shared state across the serial P0 flows so every feature reuses one
 * workspace, one folder scan, one database scan, and one storage place instead
 * of multiplying scans on resource-constrained CI runners.
 */
export interface P0State {
  admin: Session;
  viewer?: Session;
  workspaceId: string;
  sourceId: string;
  salesSourceId: string;
  storagePlace: () => Promise<string | null>;
}

/** Calls the API through the web app, signed in by the browser's cookies. */
export class Api {
  constructor(private readonly request: APIRequestContext) {}

  async call<T = unknown>(
    method: HttpMethod,
    path: string,
    body?: unknown,
  ): Promise<{ status: number; body: T }> {
    const send = async () => {
      const attempts = method === "GET" ? 4 : 1;
      for (let attempt = 1; ; attempt++) {
        try {
          return await this.request.fetch(`${BASE_URL}/api${path}`, {
            method,
            // Signed-in writes must come from the app's own origin.
            headers: {
              Origin: BASE_URL,
              ...(body === undefined
                ? {}
                : { "Content-Type": "application/json" }),
            },
            data: body === undefined ? undefined : JSON.stringify(body),
          });
        } catch (error) {
          const msg = error instanceof Error ? error.message : String(error);
          const transient =
            /ECONNRESET|ECONNREFUSED|ETIMEDOUT|EPIPE|socket hang up|fetch failed/i.test(
              msg,
            );
          if (!transient || attempt >= attempts) throw error;
          await new Promise((resolve) => setTimeout(resolve, attempt * 1_500));
        }
      }
    };
    let response = await send();
    // Access tokens live five minutes; long polls renew them as the app does.
    if (response.status() === 401) {
      const renewed = await this.request.post(`${BASE_URL}/auth/refresh/`, {
        headers: { Origin: BASE_URL },
      });
      if (renewed.ok()) response = await send();
    }
    const text = await response.text();
    let parsed: unknown = text;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      // Keep raw text for failure messages.
    }
    return { status: response.status(), body: parsed as T };
  }

  async ok<T = unknown>(
    method: HttpMethod,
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

/**
 * The visible Run button. While React streams the page, a second copy can sit
 * briefly in a hidden element and would match too.
 */
export function runButton(page: Page): Locator {
  return page.getByTestId("run-query").filter({ visible: true });
}

export async function signIn(page: Page, who: Credentials): Promise<void> {
  // Go straight to sign-in: with a public tenant "/" opens for visitors.
  await page.goto("/auth/login/?returnTo=%2F");
  // Keycloak asks for username first (organizations), then password.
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

export async function signedIn(
  browser: Browser,
  who: Credentials,
): Promise<Session> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signIn(page, who);
  return { context, page, api: new Api(context.request) };
}

/** Creates a workspace in the UI using data-testid selectors and returns its id. */
export async function createWorkspace(
  { page, api }: Session,
  name: string,
  slug: string,
): Promise<string> {
  await page.goto("/");
  await page
    .locator(
      '[data-testid="workspace-create"], [data-testid="workspace-create-first"]',
    )
    .first()
    .click();
  const dialog = page.getByTestId("workspace-create-dialog");
  await dialog.getByTestId("workspace-create-name").fill(name);
  await dialog.getByTestId("workspace-create-owner").click();
  await page.getByTestId("workspace-create-owner-/admins").click();
  await dialog.getByTestId("workspace-create-submit").click();
  await expect(dialog).toBeHidden({ timeout: 120_000 });

  const workspaces = await api.ok<Array<{ id: string; slug: string }>>(
    "GET",
    "/namespaces",
  );
  const created = workspaces.find((ws) => ws.slug === slug);
  expect(
    created,
    `workspace ${slug} in ${JSON.stringify(workspaces.map((w) => w.slug))}`,
  ).toBeTruthy();
  return created!.id;
}

export async function waitForScan(
  api: Api,
  sourceId: string,
  slug = SLUG,
): Promise<void> {
  await expect
    .poll(
      async () =>
        (
          await api.ok<{ runnerStatus?: string }>(
            "GET",
            `/${slug}/sources/${sourceId}`,
          )
        ).runnerStatus,
      { timeout: 12 * 60_000, intervals: [5_000] },
    )
    .toMatch(/^(COMPLETED|FAILED|ERROR|CANCELLED)$/);
  const finished = await api.ok<{
    runnerStatus?: string;
    lastErrorMessage?: string | null;
  }>("GET", `/${slug}/sources/${sourceId}`);
  expect(
    finished.runnerStatus,
    finished.lastErrorMessage ?? undefined,
  ).toBe("COMPLETED");
}

export async function assertSemanticSearchFindsDeployNotes(
  api: Api,
  slug = SLUG,
): Promise<void> {
  await expect
    .poll(
      async () => {
        const res = await api.call<{
          items?: Array<{ asset?: { name?: string } }>;
          ranking?: { mode?: string };
        }>("POST", `/${slug}/search/assets`, {
          semantic: { query: SEMANTIC_QUERY, mode: "vector" },
          options: { includeAssetsWithoutFindings: true },
        });
        const names = (res.body?.items ?? []).map(
          (item) => item.asset?.name ?? "",
        );
        return {
          status: res.status,
          mode: res.body?.ranking?.mode ?? null,
          found: names.some((name) => name.includes("deploy-notes")),
          names,
        };
      },
      { timeout: 3 * 60_000, intervals: [5_000] },
    )
    .toMatchObject({ status: 200, mode: "vector", found: true });
}

export async function catalogTable(
  api: Api,
  fileOrTable: string,
  schema?: string,
  slug = SLUG,
): Promise<CatalogTable> {
  const catalog = await api.ok<{
    sources: Array<{ tables: CatalogTable[] }>;
  }>("GET", `/${slug}/data-query/catalog`);
  const table = catalog.sources
    .flatMap((s) => s.tables)
    .find((t) =>
      schema
        ? t.sqlName.endsWith(`.${schema}.${fileOrTable}`)
        : t.name === fileOrTable,
    );
  expect(table, `${fileOrTable} in the SQL catalog`).toBeTruthy();
  return table!;
}

export const ordersTable = (api: Api, slug = SLUG) =>
  catalogTable(api, "orders.csv", undefined, slug);

export async function waitForQuery(
  api: Api,
  runId: string,
  slug = SLUG,
): Promise<QueryRun> {
  await expect
    .poll(
      async () =>
        (await api.ok<QueryRun>("GET", `/${slug}/query-runs/${runId}`)).status,
      { timeout: 5 * 60_000, intervals: [2_000] },
    )
    .toMatch(/^(SUCCESS|ERROR|TIMEOUT|CANCELLED)$/);
  return api.ok<QueryRun>("GET", `/${slug}/query-runs/${runId}`);
}

/** Runs a SQL query as CSV and returns the non-empty lines (header first). */
export async function queryCsv(
  session: Session,
  sql: string,
  slug = SLUG,
): Promise<string[]> {
  const run = await session.api.ok<QueryRun>("POST", `/${slug}/query-runs`, {
    sql,
    format: "csv",
  });
  const done = await waitForQuery(session.api, run.id, slug);
  expect(done.status, JSON.stringify(done.error)).toBe("SUCCESS");
  const file = await session.page.request.fetch(
    `${BASE_URL}/api/${slug}/query-runs/${run.id}/result`,
  );
  return (await file.text()).trim().split(/\r?\n/);
}

/** Runs a workflow and waits until execution + result checks finish. */
export async function runWorkflow(
  api: Api,
  id: string,
  kind: "RUN" | "TEST",
  slug = SLUG,
): Promise<WorkflowRun> {
  const run = await api.ok<{ id: string }>(
    "POST",
    `/${slug}/workflows/${id}/runs`,
    { kind },
  );
  const state = () =>
    api.ok<WorkflowRun>("GET", `/${slug}/workflow-runs/${run.id}`);
  await expect
    .poll(async () => (await state()).status, {
      timeout: 12 * 60_000,
      intervals: [3_000],
    })
    .toMatch(/^(SUCCESS|ERROR|CANCELLED)$/);
  return state();
}

/** Polls the SQL catalog for a workflow or Data Product result table. */
export async function resultEntry(
  api: Api,
  name: string,
  types: string[] = ["WORKFLOW", "DATA_PRODUCT"],
  slug = SLUG,
): Promise<CatalogTable> {
  let found: CatalogTable | undefined;
  await expect
    .poll(
      async () => {
        const { sources } = await api.ok<{
          sources: Array<{ type: string; tables: CatalogTable[] }>;
        }>("GET", `/${slug}/data-query/catalog`);
        found = sources
          .filter(({ type }) => types.includes(type))
          .flatMap(({ tables }) => tables)
          .find((t) => t.sqlName.endsWith(`.${name}`) && t.canQuery);
        return Boolean(found);
      },
      { timeout: 60_000, intervals: [2_000] },
    )
    .toBe(true);
  return found!;
}

export const resultTable = async (api: Api, name: string, slug = SLUG) =>
  (await resultEntry(api, name, ["WORKFLOW", "DATA_PRODUCT"], slug)).sqlName;

export const resultAsset = async (api: Api, name: string, slug = SLUG) =>
  (await resultEntry(api, name, ["WORKFLOW"], slug)).assetId;

/** Returns a domain + owning group for creating Data Products. */
export async function productBasics(api: Api, slug = SLUG) {
  const { domains, groups } = await api.ok<{
    domains: Array<{ id: string }>;
    groups: Array<{ id: string }>;
  }>("GET", `/${slug}/data-products/options`);
  const domain =
    domains[0] ??
    (await api.ok<{ id: string }>("POST", `/${slug}/data-products/domains`, {
      name: "Smoke",
    }));
  return { domainIds: [domain.id], owningGroupId: groups[0]!.id };
}

/**
 * Memoized factory for the workflow result storage place: on Kubernetes /
 * OpenShift, sets up the install's S3 source (`SMOKE_S3_*`) and verifies both
 * a missing bucket (rejected) and the real bucket (succeeds). On All-in-one,
 * returns null so workflows store results on "This server".
 */
export function createStoragePlaceResolver(
  getAdmin: () => Session,
  slug = SLUG,
): () => Promise<string | null> {
  let promise: Promise<string | null> | undefined;
  return () =>
    (promise ??= (async () => {
      if (!S3_ENDPOINT) return null;
      const { api } = getAdmin();
      const bucket = requireEnv("SMOKE_S3_BUCKET");
      const source = await api.ok<{ id: string }>("POST", `/${slug}/sources`, {
        type: "S3_COMPATIBLE_STORAGE",
        name: `Storage ${RUN}`,
        config: {
          type: "S3_COMPATIBLE_STORAGE",
          required: { bucket },
          masked: {
            aws_access_key_id: requireEnv("SMOKE_S3_KEY"),
            aws_secret_access_key: requireEnv("SMOKE_S3_SECRET"),
          },
          optional: {
            connection: {
              endpoint_url: S3_ENDPOINT,
              region_name: "us-east-1",
            },
          },
        },
      });
      type Place = { id: string; test: { status: string; message?: string } };
      const testBucket = async (name: string) => {
        const { id } = await api.ok<Place>("POST", `/${slug}/storage/places`, {
          sourceId: source.id,
          container: name,
        });
        const state = async () =>
          (await api.ok<Place>("GET", `/${slug}/storage/places/${id}`)).test;
        await expect
          .poll(async () => (await state()).status, {
            timeout: 6 * 60_000,
            intervals: [2_000],
          })
          .not.toBe("RUNNING");
        return { id, ...(await state()) };
      };
      expect((await testBucket(`${bucket}-not-there`)).status).not.toBe(
        "SUCCESS",
      );
      const good = await testBucket(bucket);
      expect(good.status, good.message).toBe("SUCCESS");
      return good.id;
    })());
}
