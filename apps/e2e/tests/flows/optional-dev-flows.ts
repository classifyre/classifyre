import { expect, request as playwrightRequest, test } from "@playwright/test";
import {
  ADMIN,
  LINEAGE_PG_HOST,
  MAILPIT_URL,
  requireEnv,
  RUN,
  SLUG,
  SPARK_ADDRESS,
  VIEWER,
  VIEWERS_GROUP,
} from "../../helpers/env";
import {
  catalogTable,
  ordersTable,
  queryCsv,
  resultEntry,
  resultTable,
  runWorkflow,
  type P0State,
  type Workflow,
} from "../../helpers/api";

/**
 * Optional dev-stack flows (Skaffold only):
 * - Spark Connect workflow execution with masked inputs & RBAC checks
 *   (`SMOKE_SPARK_*`)
 * - Email delivery & follow/mute preferences via Mailpit (`SMOKE_MAILPIT_URL`)
 */
export function registerOptionalDevFlows(state: P0State): void {
  test("a workflow runs on Spark, with masked rows and only for who may use it", async () => {
    test.skip(
      !SPARK_ADDRESS || !LINEAGE_PG_HOST,
      "needs the dev stack's Spark and sales database (SMOKE_SPARK_*, set by seed.sh)",
    );
    const { page, api } = state.admin;
    const viewer = state.viewer!;

    const config = (token: string) => ({
      type: "SPARK_CONNECT",
      required: {
        address: SPARK_ADDRESS,
        spark_version: requireEnv("SMOKE_SPARK_VERSION"),
      },
      masked: { token },
      optional: {
        connection: {
          ca_certificate: Buffer.from(
            requireEnv("SMOKE_SPARK_CA_BASE64"),
            "base64",
          ).toString(),
        },
      },
    });

    // 1. Wrong token fails connection test; valid token succeeds.
    const spark = await api.ok<{ id: string }>("POST", `/${SLUG}/sources`, {
      type: "SPARK_CONNECT",
      name: `Spark ${RUN}`,
      config: config("not-the-token"),
    });
    await page.goto(`/${SLUG}/sources/${spark.id}`);
    await expect(page.getByTestId("engine-workflows")).toBeVisible({
      timeout: 60_000,
    });
    const status = page.locator("[data-test-status]");
    const testConnection = async () => {
      await page.getByTestId("btn-test-source").click();
      await expect(status).toHaveAttribute(
        "data-test-status",
        /^(success|error)$/,
        { timeout: 5 * 60_000 },
      );
      const answer = await status.getAttribute("data-test-status");
      await page.keyboard.press("Escape");
      return answer;
    };
    expect(await testConnection()).toBe("error");
    await api.ok("PUT", `/${SLUG}/sources/${spark.id}`, {
      config: config(requireEnv("SMOKE_SPARK_TOKEN")),
    });
    expect(await testConnection()).toBe("success");
    expect(
      (await api.call("POST", `/${SLUG}/sources/${spark.id}/runs`)).status,
    ).toBe(400);

    // 2. Choose Spark under "Runs on" while creating the workflow.
    await page.goto(`/${SLUG}/workflows/new`);
    await page.getByTestId("workflow-name").fill(`On Spark ${RUN}`);
    await page.getByTestId(`runs-on-${spark.id}`).click();
    await page.getByTestId("workflow-create").click();
    await expect(page.getByTestId("workflow-page")).toBeVisible({
      timeout: 60_000,
    });
    const id = /\/workflows\/([0-9a-f-]{36})/.exec(page.url())![1]!;
    const workflow = await api.ok<Workflow & { engineSourceId: string | null }>(
      "GET",
      `/${SLUG}/workflows/${id}`,
    );
    expect(workflow.engineSourceId).toBe(spark.id);

    // 3. Personal data is masked before Spark sees it.
    const customers = await catalogTable(api, "customers", "sales");
    await api.ok("PUT", `/${SLUG}/assets/${customers.assetId}/columns/email`, {
      classification: "personal",
    });
    const storagePlaceId = await state.storagePlace();
    await api.ok("PATCH", `/${SLUG}/workflows/${id}`, {
      revision: workflow.revision,
      ...(storagePlaceId ? { storagePlaceId } : {}),
      inputs: [{ name: "customers", assetId: customers.assetId }],
      outputs: [{ name: "smoke_on_spark" }],
      cells: [
        {
          id: "main",
          type: "code",
          source: [
            'customers = ctx.spark_read("customers")',
            'clear = customers.filter(customers.email.contains("@example.test")).count()',
            'print("clear addresses on Spark:", clear)',
            'ctx.write("smoke_on_spark", ctx.spark.createDataFrame([(customers.count(), clear)], "customers long, clear long"))',
          ].join("\n"),
        },
      ],
    });
    const run = await runWorkflow(api, id, "RUN");
    expect(run.status, JSON.stringify(run.error)).toBe("SUCCESS");
    expect(
      (
        await queryCsv(
          state.admin,
          `SELECT customers, clear FROM ${await resultTable(api, "smoke_on_spark")}`,
        )
      )[1],
    ).toBe("40,0");
    expect(JSON.stringify(run)).not.toContain(requireEnv("SMOKE_SPARK_TOKEN"));

    const sparkResult = await resultEntry(api, "smoke_on_spark", ["WORKFLOW"]);
    await page.goto(`/${SLUG}/sources/${spark.id}`);
    await page.getByTestId("engine-workflow-results").first().click();
    await page.waitForURL((url) => !url.pathname.includes(spark.id));
    await expect(
      page.locator(
        `[data-testid="asset-row"][data-asset-id="${sparkResult.assetId}"]`,
      ),
    ).toBeVisible({ timeout: 60_000 });

    const results = /\/sources\/([0-9a-f-]{36})/.exec(page.url())![1]!;
    expect(results).not.toBe(spark.id);
    await page.goto(`/${SLUG}/sources/${results}?tab=connections`);
    await expect(
      page.locator(
        `[data-testid="explore-table"][data-asset-id="${customers.assetId}"]`,
      ),
    ).toBeVisible({ timeout: 60_000 });

    // 4. Engine in use cannot be deleted and logs audit events.
    expect(
      (await api.call("DELETE", `/${SLUG}/sources/${spark.id}`)).status,
    ).toBe(409);
    await page.goto(`/${SLUG}/sources/${spark.id}`);
    await expect(page.getByTestId("engine-workflows")).toContainText(
      `On Spark ${RUN}`,
      { timeout: 60_000 },
    );
    const used = await api.ok<{ items: Array<{ operation: string }> }>(
      "GET",
      `/${SLUG}/audit-events?entityType=sources&entityId=${spark.id}`,
    );
    expect(used.items.map((event) => event.operation)).toContain(
      "sources.run-workflow",
    );

    // 5. A code-author not granted the Spark source is refused.
    const groups = await api.ok<Array<{ id: string; path: string }>>(
      "GET",
      `/${SLUG}/access/groups`,
    );
    const grant = await api.ok<{ id: string }>(
      "POST",
      `/${SLUG}/access/grants`,
      {
        subjectType: "group",
        subjectId: groups.find((g) => g.path === VIEWERS_GROUP)!.id,
        roleKey: "code-author",
      },
    );
    try {
      await expect
        .poll(
          async () =>
            (await viewer.api.call("GET", `/${SLUG}/workflow-engines`)).status,
          { timeout: 90_000, intervals: [5_000] },
        )
        .toBe(200);
      expect(await viewer.api.ok("GET", `/${SLUG}/workflow-engines`)).toEqual(
        [],
      );
      const own = await viewer.api.ok<Workflow>("POST", `/${SLUG}/workflows`, {
        name: `Viewer's ${RUN}`,
      });
      const refused = await viewer.api.call(
        "PATCH",
        `/${SLUG}/workflows/${own.id}`,
        { revision: own.revision, engineSourceId: spark.id },
      );
      expect(refused.status).toBe(400);
      await viewer.api.ok("DELETE", `/${SLUG}/workflows/${own.id}`);
    } finally {
      await api.ok("DELETE", `/${SLUG}/access/grants/${grant.id}`);
    }
  });

  test("a request reaches who decides it by email, and the answer who asked; a bell and a switch turn it off", async () => {
    test.skip(
      !MAILPIT_URL,
      "needs the dev stack's mail catcher (SMOKE_MAILPIT_URL, set by seed.sh)",
    );
    const viewer = state.viewer!;

    type Mail = {
      ID: string;
      Subject: string;
      To: Array<{ Address: string }>;
      Cc: unknown[] | null;
      Bcc: unknown[] | null;
      Text: string;
      HTML: string;
    };
    const inbox = await playwrightRequest.newContext();
    const mailTo = async (user: string, subject: RegExp): Promise<Mail> => {
      let found: Mail | undefined;
      await expect
        .poll(
          async () => {
            const list = (await (
              await inbox.get(`${MAILPIT_URL}/api/v1/search`, {
                params: { query: `to:${user}@example.test`, limit: 50 },
              })
            ).json()) as { messages: Mail[] };
            for (const { ID, Subject } of list.messages) {
              if (!subject.test(Subject)) continue;
              const mail = (await (
                await inbox.get(`${MAILPIT_URL}/api/v1/message/${ID}`)
              ).json()) as Mail;
              if (mail.Text.includes(`/${SLUG}/`)) found = mail;
            }
            return Boolean(found);
          },
          { timeout: 90_000, intervals: [2_000] },
        )
        .toBe(true);
      return found!;
    };

    try {
      const table = await ordersTable(state.admin.api);
      const groups = await state.admin.api.ok<
        Array<{ id: string; path: string }>
      >("GET", `/${SLUG}/access/groups`);
      const request = await viewer.api.ok<{ id: string }>(
        "POST",
        `/${SLUG}/data-access-requests`,
        {
          scopeType: "asset",
          scopeId: table.assetId,
          groupId: groups.find((g) => g.path === VIEWERS_GROUP)!.id,
          roleKey: "data-reader-unmasked",
          reason: `Checking the emails of ${RUN}`,
        },
      );

      const asked = await mailTo(ADMIN.user, /asks to query/);
      expect(asked.To.map((to) => to.Address)).toEqual([
        `${ADMIN.user}@example.test`,
      ]);
      expect([...(asked.Cc ?? []), ...(asked.Bcc ?? [])]).toEqual([]);
      expect(asked.Text).toContain("Hi Smoke,");
      expect(asked.HTML).not.toMatch(/<img[^>]+src="https?:/);

      const link = asked.Text.split(/\s+/).find((word) =>
        word.includes(request.id),
      )!;
      expect(link.startsWith("http")).toBe(true);
      const { pathname, search } = new URL(link);
      await state.admin.page.goto(`${pathname}${search}`);
      await expect(
        state.admin.page.getByTestId("access-request-row").first(),
      ).toBeVisible({ timeout: 60_000 });

      const waiting = await state.admin.api.ok<{
        needsActionCount: number;
      }>("GET", `/${SLUG}/notifications?needsAction=true`);
      expect(waiting.needsActionCount).toBeGreaterThan(0);

      await state.admin.api.ok(
        "POST",
        `/${SLUG}/data-access-requests/${request.id}/deny`,
        { note: "Masked rows are enough." },
      );
      await mailTo(VIEWER.user, /.*/);

      const { page } = viewer;
      await page.goto(`/${SLUG}/sources/${state.sourceId}`);
      const bell = page.getByTestId("follow-button");
      await expect(bell).toHaveAttribute("data-state", "follow", {
        timeout: 60_000,
      });
      await bell.click();
      await expect(bell).toHaveAttribute("data-state", "following");

      await page.goto(`/${SLUG}/notifications/?tab=preferences`);
      const email = page.getByTestId("notify-email-source_changes");
      await expect(email).toHaveAttribute("data-state", "checked", {
        timeout: 60_000,
      });
      await email.click();
      await expect(email).toHaveAttribute("data-state", "unchecked");
      await page.reload();
      await expect(email).toHaveAttribute("data-state", "unchecked", {
        timeout: 60_000,
      });
    } finally {
      await inbox.dispose();
    }
  });
}
