import { expect, test } from "@playwright/test";
import {
  BASE_URL,
  LINEAGE_PG_HOST,
  RUN,
  SALES_SOURCE_NAME,
  SLUG,
  TARGET,
  VIEWERS_GROUP,
  WORKFLOW_TEST_PACKAGE,
} from "../../helpers/env";
import {
  ordersTable,
  productBasics,
  queryCsv,
  resultAsset,
  resultTable,
  runWorkflow,
  waitForQuery,
  type P0State,
  type QueryRun,
  type Workflow,
} from "../../helpers/api";

/**
 * Core P0:
 * - Workflow creation, adding a pinned Python library (`packages`) via UI
 *   Settings (`uv pip install`), running Python + `ctx.sql` → `ctx.write`,
 *   verifying the library output in SQL.
 * - Workflow-backed Data Product (`publishOnFirstRun`), ODPS v1.1 export.
 * - Workflows storing results in PostgreSQL + multi-workflow Data Product.
 * - Owner consent hold & approval before publishing a Data Product.
 * - Viewer-proposed Data Product → admin claims & publishes from visual builder
 *   → viewer queries port → column masking propagation through Data Product
 *   → Apache Ossie Metrics (key, metric, check, publish, evaluate, Ossie export).
 */
export function registerWorkflowsAndProductsFlows(state: P0State): void {
  test("a workflow installs a Python library, builds tables, publishes a Data Product, and exports ODPS", async () => {
    const { page, api } = state.admin;

    // 1. Create workflow in UI.
    await page.goto(`/${SLUG}/workflows/new`);
    await page.getByTestId("workflow-name").fill(`Regions ${RUN}`);
    await page.getByTestId("workflow-create").click();
    await expect(page.getByTestId("workflow-page")).toBeVisible({
      timeout: 60_000,
    });
    const id = /\/workflows\/([0-9a-f-]{36})/.exec(page.url())![1]!;

    // 2. Add a pinned pure-Python library via the Settings UI (`PackageTable`).
    await page.getByTestId("workflow-tab-settings").click();
    await expect(page.getByTestId("notebook-packages")).toBeVisible({
      timeout: 60_000,
    });
    await page.getByTestId("package-add").click();
    await page.getByTestId("package-name-0").fill(WORKFLOW_TEST_PACKAGE.name);
    await page
      .getByTestId("package-version-0")
      .fill(WORKFLOW_TEST_PACKAGE.version);
    await page.getByTestId("workflow-save").click();
    await expect(page.getByTestId("workflow-save")).toBeDisabled({
      timeout: 30_000,
    });

    const expectedSpec = `${WORKFLOW_TEST_PACKAGE.name}==${WORKFLOW_TEST_PACKAGE.version}`;
    const orders = await ordersTable(api);
    const storagePlaceId = await state.storagePlace();
    const made = await api.ok<Workflow & { packages?: string[] }>(
      "GET",
      `/${SLUG}/workflows/${id}`,
    );
    expect(made.packages ?? []).toContain(expectedSpec);

    // 3. Configure Python cell that imports the installed library + ctx.sql.
    const workflow = await api.ok<Workflow>("PATCH", `/${SLUG}/workflows/${id}`, {
      revision: made.revision,
      ...(storagePlaceId ? { storagePlaceId } : {}),
      packages: made.packages,
      inputs: [{ name: "orders", assetId: orders.assetId }],
      outputs: [{ name: "smoke_regions" }],
      cells: [
        {
          id: "main",
          type: "code",
          source: [
            "import humanize",
            'regions = ctx.sql("SELECT region, count(*) AS orders FROM orders GROUP BY region")',
            "rows = [",
            '    {"region": r["region"], "orders": int(r["orders"]), "rank": humanize.ordinal(int(r["orders"]))}',
            "    for r in regions.to_pylist()",
            "]",
            'ctx.write("smoke_regions", rows)',
          ].join("\n"),
        },
      ],
    });

    // Without storage, the code + library install are still verified via TEST.
    const run = await runWorkflow(
      api,
      id,
      workflow.canKeepResults ? "RUN" : "TEST",
    );
    expect(run.status, JSON.stringify(run.error)).toBe("SUCCESS");
    if (!workflow.canKeepResults) return;

    const rows = await queryCsv(
      state.admin,
      `SELECT region, orders, rank FROM ${await resultTable(api, "smoke_regions")} ORDER BY region`,
    );
    expect(rows).toHaveLength(4);
    expect(rows[1]).toBe("north,2,2nd");

    // 4. Link a Data Product to a second output, run, and verify publish + ODPS export.
    const next = await api.ok<Workflow & { packages?: string[] }>(
      "GET",
      `/${SLUG}/workflows/${id}`,
    );
    await api.ok("PATCH", `/${SLUG}/workflows/${id}`, {
      revision: next.revision,
      packages: next.packages,
      outputs: [{ name: "smoke_regions" }, { name: "smoke_totals" }],
      cells: [
        {
          id: "main",
          type: "code",
          source: [
            "import humanize",
            'regions = ctx.sql("SELECT region, count(*) AS orders FROM orders GROUP BY region")',
            "rows = [",
            '    {"region": r["region"], "orders": int(r["orders"]), "rank": humanize.ordinal(int(r["orders"]))}',
            "    for r in regions.to_pylist()",
            "]",
            'ctx.write("smoke_regions", rows)',
            'ctx.write("smoke_totals", ctx.sql("SELECT count(*) AS orders FROM orders"))',
          ].join("\n"),
        },
      ],
    });

    const slug = `smoke_${RUN}`.replace(/[^a-z0-9_]/g, "_");
    const product = await api.ok<{ id: string }>(
      "POST",
      `/${SLUG}/data-products`,
      {
        ...(await productBasics(api)),
        name: `Totals ${RUN}`,
        slug,
        description: "Orders, counted by a workflow.",
        buildKind: "workflow",
        initialPort: {
          portName: "main",
          workflow: {
            workflowId: id,
            output: "smoke_totals",
            publishOnFirstRun: true,
          },
        },
      },
    );
    expect((await api.call("DELETE", `/${SLUG}/workflows/${id}`)).status).toBe(
      409,
    );

    await page.goto(`/${SLUG}/data-products/${product.id}`);
    await expect(page.getByTestId("dp-port-workflow").first()).toBeVisible({
      timeout: 60_000,
    });

    const again = await runWorkflow(api, id, "RUN");
    expect(again.status, JSON.stringify(again.error)).toBe("SUCCESS");
    expect(
      await queryCsv(
        state.admin,
        `SELECT orders FROM ${await resultTable(api, `${slug}.main`)}`,
      ),
    ).toEqual(["orders", "6"]);

    // Verify ODPS v1.1 export (API + UI dialog).
    const odps = await api.ok<{
      odps?: { apiVersion?: string; kind?: string; outputPorts?: unknown[] };
      yaml?: string;
    }>("GET", `/${SLUG}/data-products/${product.id}/odps`);
    expect(JSON.stringify(odps)).toContain(slug);

    await page.reload();
    await page.getByTestId("dp-export-odps-btn").click({ timeout: 60_000 });
    await expect(page.getByTestId("dp-odps-export-dialog")).toBeVisible();
    await page.keyboard.press("Escape");
  });

  test("workflows keep tables in PostgreSQL, and one Data Product shares several", async () => {
    test.skip(
      !LINEAGE_PG_HOST,
      "needs the sales PostgreSQL fixture (SMOKE_LINEAGE_PG_HOST, set by seed.sh)",
    );
    const { page, api } = state.admin;
    const orders = await ordersTable(api);

    const { sources } = await api.ok<{
      sources: Array<{ id: string; name: string; containerKind: string }>;
    }>("GET", `/${SLUG}/storage/options`);
    const sales = sources.find(({ name }) => name === SALES_SOURCE_NAME)!;
    expect(sales, `storage source ${SALES_SOURCE_NAME}`).toBeTruthy();
    expect(sales.containerKind).toBe("database");

    // 1. Choose, test, and bind PostgreSQL storage while creating the workflow.
    await page.goto(`/${SLUG}/workflows/new`);
    await page.getByTestId("workflow-name").fill(`By region ${RUN}`);
    await page.getByTestId("workflow-add-output").click();
    await page.getByTestId("workflow-output-name").fill("pg_regions");
    await page.getByTestId("storage-source").click();
    await page.getByTestId(`storage-source-option-${sales.id}`).click();
    await expect(page.getByTestId("storage-container")).toHaveValue(
      "warehouse",
    );
    await page.getByTestId("storage-test").click();
    await expect(page.getByTestId("workflow-create")).toBeEnabled({
      timeout: 6 * 60_000,
    });
    await page.getByTestId("workflow-create").click();
    await expect(page.getByTestId("workflow-page")).toBeVisible({
      timeout: 60_000,
    });
    const first = /\/workflows\/([0-9a-f-]{36})/.exec(page.url())![1]!;

    type Stored = Workflow & {
      storage: { id: string; sourceId: string; container: string };
      builds: { id: string } | null;
    };
    const made = await api.ok<Stored>("GET", `/${SLUG}/workflows/${first}`);
    expect(made.storage).toMatchObject({
      sourceId: sales.id,
      container: "warehouse",
    });

    const write = (output: string, sql: string) => ({
      inputs: [{ name: "orders", assetId: orders.assetId }],
      outputs: [{ name: output }],
      cells: [
        {
          id: "main",
          type: "code",
          source: `ctx.write("${output}", ctx.sql("${sql}"))`,
        },
      ],
    });
    await api.ok("PATCH", `/${SLUG}/workflows/${first}`, {
      revision: made.revision,
      ...write(
        "pg_regions",
        "SELECT region, count(*) AS orders FROM orders GROUP BY region",
      ),
    });

    // 2. A second workflow reusing the same PostgreSQL storage place.
    const other = await api.ok<Workflow>("POST", `/${SLUG}/workflows`, {
      name: `In total ${RUN}`,
    });
    const second = other.id;
    await api.ok("PATCH", `/${SLUG}/workflows/${second}`, {
      revision: other.revision,
      storagePlaceId: made.storage.id,
      ...write("pg_total", "SELECT count(*) AS orders FROM orders"),
    });

    // 3. Run the first workflow twice (verifying idempotent overwrite).
    const run = await runWorkflow(api, first, "RUN");
    expect(run.status, JSON.stringify(run.error)).toBe("SUCCESS");
    const regionsSql = `SELECT region, orders FROM ${await resultTable(api, "pg_regions")} ORDER BY region`;
    const rows = await queryCsv(state.admin, regionsSql);
    expect(rows).toHaveLength(4);
    expect((await runWorkflow(api, first, "RUN")).status).toBe("SUCCESS");
    expect(await queryCsv(state.admin, regionsSql)).toEqual(rows);

    // Build one Data Product spanning both workflows via the UI.
    const basics = await productBasics(api);
    await page.goto(`/${SLUG}/workflows/${first}`);
    await page.getByTestId("workflow-make-product").click();
    await page.getByTestId("workflow-new-product").click();
    await expect(page.getByTestId(`dp-workflow-${first}`)).toBeChecked({
      timeout: 60_000,
    });
    await page.getByTestId(`dp-workflow-${second}`).click();
    await expect(
      page
        .getByTestId("dp-workflow-designer")
        .getByTestId("dp-workflow-ports")
        .getByTestId("dp-workflow-port-item"),
    ).toHaveCount(2);

    const name = `Shop figures ${RUN}`;
    await page.getByTestId("dp-name").fill(name);
    await page.getByTestId("dp-domain").click();
    await page.locator('[data-testid^="dp-domain-option-"]').first().click();
    await page.keyboard.press("Escape");
    await page.getByTestId("dp-submit").click();
    await page.waitForURL(/\/data-products\/[0-9a-f-]{36}/, {
      timeout: 60_000,
    });
    const product = /\/data-products\/([0-9a-f-]{36})/.exec(page.url())![1]!;

    type Ports = {
      slug: string;
      outputPorts: Array<{ id: string; portName: string }>;
    };
    const { slug, outputPorts } = await api.ok<Ports>(
      "GET",
      `/${SLUG}/data-products/${product}`,
    );
    expect(outputPorts.map(({ portName }) => portName).sort()).toEqual([
      "pg_regions",
      "pg_total",
    ]);
    expect(
      await queryCsv(
        state.admin,
        `SELECT region, orders FROM ${await resultTable(api, `${slug}.pg_regions`)} ORDER BY region`,
      ),
    ).toEqual(rows);

    // 4. Workflow ownership exclusivity (one active Data Product per workflow).
    const another = await api.call("POST", `/${SLUG}/data-products`, {
      ...basics,
      name: `Second ${RUN}`,
      buildKind: "workflow",
      initialPort: {
        portName: "main",
        publish: false,
        workflow: { workflowId: second, output: "pg_total" },
      },
    });
    expect(another.status, JSON.stringify(another.body)).toBe(409);

    const regionsTable = await resultAsset(api, "pg_regions");
    const asExternal = (suffix: string) => ({
      ...basics,
      name: `${suffix} ${RUN}`,
      buildKind: "external",
      initialPort: {
        portName: "main",
        external: {
          targetAssetId: regionsTable,
          columns: ["region", "orders"],
        },
      },
    });
    expect(
      (
        await api.call(
          "POST",
          `/${SLUG}/data-products`,
          asExternal("Past the rule"),
        )
      ).status,
    ).toBe(409);

    await page.goto(`/${SLUG}/data-products/new?kind=workflow`);
    await page.getByTestId("dp-workflow-existing").click();
    await expect(page.getByTestId(`dp-workflow-${second}`)).toBeDisabled();
    await expect(page.getByTestId(`dp-workflow-${second}-taken`)).toContainText(
      name,
    );

    // 5. Running the second workflow fills and publishes its port.
    const later = await runWorkflow(api, second, "RUN");
    expect(later.status, JSON.stringify(later.error)).toBe("SUCCESS");
    expect(
      await queryCsv(
        state.admin,
        `SELECT orders FROM ${await resultTable(api, `${slug}.pg_total`)}`,
      ),
    ).toEqual(["orders", "6"]);

    // 6. Storage source in use cannot be deleted or repointed to another host.
    expect(
      (await api.call("DELETE", `/${SLUG}/sources/${sales.id}`)).status,
    ).toBe(409);
    await page.goto(`/${SLUG}/sources/${sales.id}`);
    await expect(page.getByTestId("source-storage")).toContainText(
      `By region ${RUN}`,
      { timeout: 60_000 },
    );

    const connect = (host: string) =>
      api.call("PUT", `/${SLUG}/sources/${sales.id}`, {
        type: "POSTGRESQL",
        name: SALES_SOURCE_NAME,
        config: {
          type: "POSTGRESQL",
          required: { host, port: 5432 },
          masked: { username: "admin", password: "admin" },
          optional: {
            scope: { database: "warehouse" },
            connection: { connect_timeout_seconds: 30 },
          },
          sampling: { strategy: "ALL", rows_per_page: 50 },
          detectors: [{ type: "PII", enabled: true }],
        },
      });
    expect((await connect("another-database.example.com")).status).toBe(409);
    expect((await connect(LINEAGE_PG_HOST!)).status).toBe(200);

    // 7. Published port cannot swap its table; retiring frees the workflow.
    const port = outputPorts.find(({ portName }) => portName === "pg_regions")!;
    expect(
      (
        await api.call(
          "PATCH",
          `/${SLUG}/data-products/${product}/output-ports/${port.id}`,
          {
            external: {
              targetAssetId: await resultAsset(api, "pg_total"),
              columns: ["orders"],
            },
          },
        )
      ).status,
    ).toBe(400);

    const lifecycle = (lifecycleStatus: string) =>
      api.call("POST", `/${SLUG}/data-products/${product}/lifecycle`, {
        lifecycleStatus,
      });
    expect((await lifecycle("retired")).status).toBeLessThan(300);

    const both = await Promise.all(
      ["One", "Two"].map((suffix) =>
        api.call("POST", `/${SLUG}/data-products`, asExternal(suffix)),
      ),
    );
    expect(
      both.map(({ status }) => status).sort(),
      JSON.stringify(both.map(({ body }) => body)),
    ).toEqual([201, 409]);
    expect((await lifecycle("active")).status).toBe(409);
  });

  test("a run does not publish a Data Product until the owner of its table agrees", async () => {
    const { page, api } = state.admin;
    const viewer = state.viewer!;
    const storagePlaceId = await state.storagePlace();
    test.skip(
      !storagePlaceId && TARGET !== "docker",
      "needs workflow result storage (SMOKE_S3_ENDPOINT or all-in-one local storage)",
    );

    const orders = await ordersTable(api);
    const { actor } = await viewer.api.ok<{ actor: { id: string } }>(
      "GET",
      `/${SLUG}/me`,
    );
    const governance = await api.ok<{
      roles: Array<{ id: string; role: string }>;
    }>("POST", `/${SLUG}/assets/${orders.assetId}/governance/roles`, {
      role: "OWNER",
      principalRef: actor.id,
    });
    const owner = governance.roles.find(({ role }) => role === "OWNER")!;

    try {
      const made = await api.ok<Workflow>("POST", `/${SLUG}/workflows`, {
        name: `Agreed ${RUN}`,
      });
      await api.ok("PATCH", `/${SLUG}/workflows/${made.id}`, {
        revision: made.revision,
        ...(storagePlaceId ? { storagePlaceId } : {}),
        inputs: [{ name: "orders", assetId: orders.assetId }],
        outputs: [{ name: "agreed_total" }],
        cells: [
          {
            id: "main",
            type: "code",
            source:
              'ctx.write("agreed_total", ctx.sql("SELECT count(*) AS orders FROM orders"))',
          },
        ],
      });

      const slug = `agreed_${RUN}`.replace(/[^a-z0-9_]/g, "_");
      type Product = {
        id: string;
        outputPorts: Array<{
          id: string;
          isPublished: boolean;
          workflow: { heldBecause: string | null };
        }>;
      };
      const { id } = await api.ok<Product>("POST", `/${SLUG}/data-products`, {
        ...(await productBasics(api)),
        name: `Agreed ${RUN}`,
        slug,
        description: "Published once the owner of the orders agreed.",
        buildKind: "workflow",
        initialPort: {
          portName: "main",
          workflow: {
            workflowId: made.id,
            output: "agreed_total",
            publishOnFirstRun: true,
          },
        },
      });
      const port = async () =>
        (await api.ok<Product>("GET", `/${SLUG}/data-products/${id}`))
          .outputPorts[0]!;

      // 1. Run produces the table, but holds publishing awaiting owner consent.
      const run = await runWorkflow(api, made.id, "RUN");
      expect(run.status, JSON.stringify(run.error)).toBe("SUCCESS");
      await expect
        .poll(async () => (await port()).workflow.heldBecause, {
          timeout: 60_000,
        })
        .toContain("have to agree first");
      expect((await port()).isPublished).toBe(false);

      const toldOf = async (who: typeof api) =>
        JSON.stringify(await who.ok("GET", `/${SLUG}/notifications?limit=50`));
      await expect
        .poll(() => toldOf(api), { timeout: 60_000 })
        .toContain(`products.${slug}.main was not published`);
      await expect
        .poll(() => toldOf(viewer.api), { timeout: 60_000 })
        .toContain(`Agreed ${RUN} asks to use`);

      await page.goto(`/${SLUG}/data-products/${id}`);
      await expect(page.getByTestId("dp-port-held").first()).toBeVisible({
        timeout: 60_000,
      });

      // 2. Retrying publish still holds; owner cannot publish someone else's product.
      const publish = `/${SLUG}/data-products/${id}/output-ports/${(await port()).id}/publish`;
      await api.ok("POST", publish);
      expect((await port()).isPublished).toBe(false);
      expect((await viewer.api.call("POST", publish)).status).toBe(403);

      // 3. Owner approves on their dashboard.
      await viewer.page.goto(`/${SLUG}/dashboard/`);
      const request = viewer.page.getByTestId(`dp-consent-request-${slug}`);
      await request
        .getByTestId("dp-consent-approve")
        .click({ timeout: 60_000 });
      await viewer.page.getByTestId("dp-consent-approve-confirm").click();
      await expect(
        viewer.page.getByTestId("dp-consent-approve-confirm"),
      ).toBeHidden({ timeout: 60_000 });

      // 4. Now the admin publishes and queries it.
      await page.reload();
      await expect(page.getByTestId("dp-unpublished")).toBeVisible({
        timeout: 60_000,
      });
      await expect(page.getByTestId("dp-port-held")).toHaveCount(0);
      await page.getByTestId("dp-unpublished-publish").click({
        timeout: 60_000,
      });
      await page.getByTestId("dp-publish-version-confirm").click();
      await expect
        .poll(async () => (await port()).isPublished, { timeout: 60_000 })
        .toBe(true);
      expect((await port()).workflow.heldBecause ?? null).toBeNull();
      expect(
        await queryCsv(
          state.admin,
          `SELECT orders FROM ${await resultTable(api, `${slug}.main`)}`,
        ),
      ).toEqual(["orders", "6"]);
    } finally {
      await api.call(
        "DELETE",
        `/${SLUG}/assets/${orders.assetId}/governance/roles/${owner.id}`,
      );
    }
  });

  test("a viewer proposes a Data Product, admin publishes it, masking stays on, and metrics evaluate via Ossie", async () => {
    const { page, api } = state.admin;
    const viewer = state.viewer!;
    const table = await ordersTable(api);

    // 1. Viewer proposes a Data Product over orders.csv.
    const domain = await api.ok<{ id: string }>(
      "POST",
      `/${SLUG}/data-products/domains`,
      { name: "Smoke" },
    );
    const proposal = await viewer.api.ok<{
      id: string;
      lifecycleStatus: string;
      outputPorts: Array<{
        id: string;
        portName: string;
        isPublished: boolean;
      }>;
    }>("POST", `/${SLUG}/data-products`, {
      name: "Orders By Region",
      slug: "orders_by_region",
      domainIds: [domain.id],
      initialPort: {
        portName: "main",
        sqlDefinition: `SELECT order_id, region, amount FROM ${table.sqlName}`,
        spec: {
          tables: [
            {
              id: "t1",
              assetId: table.assetId,
              sqlName: table.sqlName,
              alias: "o",
              x: 60,
              y: 60,
              keep: ["order_id", "region", "amount"],
              filters: [],
            },
          ],
          joins: [],
        },
      },
    });
    expect(proposal.lifecycleStatus).toBe("proposed");
    expect(proposal.outputPorts[0]!.isPublished).toBe(false);

    // 2. Admin finds proposal via data-testid, claims, and publishes from builder.
    await page.goto(`/${SLUG}/dashboard/`);
    await expect(page.getByTestId("waiting-proposals")).toBeVisible({
      timeout: 60_000,
    });
    await page.getByTestId(`waiting-proposal-${proposal.id}`).click();
    await page.getByTestId("dp-claim-btn").click({ timeout: 60_000 });
    await page.getByTestId("dp-claim-confirm").click();
    await page.getByTestId("dp-tab-ports").click({ timeout: 60_000 });
    await page.getByTestId("dp-open-builder-main").click({ timeout: 60_000 });
    await expect(page.getByTestId("edit-data-product")).toBeVisible({
      timeout: 60_000,
    });
    await page
      .getByTestId("visual-schema-workspace")
      .scrollIntoViewIfNeeded({ timeout: 60_000 });
    await expect(
      page.locator('[data-testid^="schema-table-node-"]').first(),
    ).toBeVisible({ timeout: 60_000 });
    await page.getByTestId("dp-builder-publish").click();
    await expect
      .poll(
        async () =>
          (
            await api.ok<{ outputPorts: Array<{ isPublished: boolean }> }>(
              "GET",
              `/${SLUG}/data-products/${proposal.id}`,
            )
          ).outputPorts[0]!.isPublished,
        { timeout: 60_000 },
      )
      .toBe(true);

    // 3. Grant viewer group access and query the published port.
    const groups = await api.ok<Array<{ id: string; path: string }>>(
      "GET",
      `/${SLUG}/access/groups`,
    );
    await api.ok("POST", `/${SLUG}/data-products/${proposal.id}/grants`, {
      groupId: groups.find((g) => g.path === VIEWERS_GROUP)!.id,
    });
    const run = await viewer.api.ok<{ id: string }>(
      "POST",
      `/${SLUG}/query-runs`,
      {
        sql: "SELECT order_id, region, amount FROM products.orders_by_region.main",
      },
    );
    const done = await waitForQuery(viewer.api, run.id);
    expect(done.status).toBe("SUCCESS");
    expect(done.rowCount).toBe(6);

    // 4. Masking stays on through the Data Product when upstream column is classified.
    await api.ok("PUT", `/${SLUG}/assets/${table.assetId}/columns/region`, {
      classification: "personal",
    });
    try {
      const maskedRun = await viewer.api.ok<QueryRun>(
        "POST",
        `/${SLUG}/query-runs`,
        {
          sql: "SELECT order_id, region, amount FROM products.orders_by_region.main ORDER BY order_id",
        },
      );
      const maskedDone = await waitForQuery(viewer.api, maskedRun.id);
      expect(maskedDone.status, JSON.stringify(maskedDone.error)).toBe(
        "SUCCESS",
      );
      const maskedResult = await viewer.api.ok(
        "GET",
        `/${SLUG}/query-runs/${maskedRun.id}/result`,
      );
      const serialized = JSON.stringify(maskedResult);
      expect(serialized).not.toContain("north");
      expect(serialized).toContain("****");
    } finally {
      await api.ok("PUT", `/${SLUG}/assets/${table.assetId}/columns/region`, {
        classification: null,
      });
    }

    // 5. Data Product Metrics (Apache Ossie): define key + SUM(amount), check,
    //    publish, evaluate in API & UI, and verify Ossie export.
    type DraftDto = {
      draftVersion: number;
      tables: Array<{ id: string; name: string }>;
      check: {
        status: string;
        problems: unknown[];
        metrics: Array<{ id: string; value: string | number | null }>;
      } | null;
    };
    const initialDraft = await api.ok<DraftDto>(
      "GET",
      `/${SLUG}/data-products/${proposal.id}/semantics/draft`,
    );
    const mainPort = initialDraft.tables.find((t) => t.name === "main");
    expect(mainPort, "main port in semantics draft").toBeTruthy();

    const saved = await api.ok<DraftDto>(
      "PUT",
      `/${SLUG}/data-products/${proposal.id}/semantics/draft`,
      {
        draftVersion: initialDraft.draftVersion,
        semantics: {
          tables: {
            [mainPort!.id]: {
              key: ["order_id"],
              timeColumn: null,
              columns: {},
              holds: null,
            },
          },
          links: [],
          metrics: [
            {
              id: "m_total_amount",
              name: "total_amount",
              label: "Total amount",
              description: "Sum of all order amounts.",
              table: mainPort!.id,
              calculation: {
                kind: "simple",
                aggregation: "sum",
                column: "amount",
                where: [],
              },
              unit: "EUR",
              format: "number",
              decimals: 2,
              betterWhen: "higher",
              termId: null,
            },
          ],
        },
      },
    );

    await api.ok(
      "POST",
      `/${SLUG}/data-products/${proposal.id}/semantics/check`,
      { draftVersion: saved.draftVersion },
    );

    let checked!: DraftDto;
    await expect
      .poll(
        async () => {
          checked = await api.ok<DraftDto>(
            "GET",
            `/${SLUG}/data-products/${proposal.id}/semantics/draft`,
          );
          return checked.check?.status ?? "pending";
        },
        { timeout: 3 * 60_000, intervals: [2_000] },
      )
      .toBe("passed");
    expect(checked.check?.problems ?? []).toEqual([]);

    await api.ok(
      "POST",
      `/${SLUG}/data-products/${proposal.id}/semantics/publish`,
      { draftVersion: checked.draftVersion },
    );

    // Evaluate the published metric via API (CSV for clean text assertion).
    const metricRun = await api.ok<QueryRun>(
      "POST",
      `/${SLUG}/data-products/${proposal.id}/metrics/query`,
      { metrics: ["main.total_amount"], format: "csv" },
    );
    const metricDone = await waitForQuery(api, metricRun.id);
    expect(metricDone.status, JSON.stringify(metricDone.error)).toBe("SUCCESS");
    const metricResult = await page.request.fetch(
      `${BASE_URL}/api/${SLUG}/query-runs/${metricRun.id}/result`,
    );
    expect(await metricResult.text()).toContain("632.5");

    // Verify Metrics UI ("Try it") using data-testid selectors only.
    await page.goto(`/${SLUG}/data-products/${proposal.id}/?tab=metrics`);
    await expect(page.getByTestId("metrics-tab")).toBeVisible({
      timeout: 60_000,
    });
    await expect(page.getByTestId("metric-row-total_amount")).toBeVisible({
      timeout: 60_000,
    });
    await page.getByTestId("metric-try-total_amount").click();
    await expect(page.getByTestId("metrics-question")).toBeVisible({
      timeout: 60_000,
    });
    const calculate = page.getByTestId("metric-calculate");
    if (await calculate.isVisible()) await calculate.click();
    await expect(page.getByTestId("metric-answer")).toBeVisible({
      timeout: 3 * 60_000,
    });
    await expect(page.getByTestId("metric-answer")).toContainText(/632[.,]5/);

    // Verify Apache Ossie export contains the published metric.
    const ossie = await api.ok<{
      files: Array<{ kind: string; yaml: string }>;
    }>("GET", `/${SLUG}/data-products/${proposal.id}/ossie`);
    expect(ossie.files.length).toBeGreaterThanOrEqual(1);
    expect(ossie.files.map((f) => f.yaml).join("\n")).toContain("total_amount");
  });
}
