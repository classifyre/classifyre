import { test } from "@playwright/test";
import {
  ADMIN,
  BEFORE_UPGRADE,
  KEEP_WORKSPACE,
} from "../helpers/env";
import {
  createStoragePlaceResolver,
  signedIn,
  type P0State,
} from "../helpers/api";
import {
  registerCoreScanAndAccessFlows,
  registerPublicWorkspaceFlow,
  registerUpgradeAndRestartFlows,
} from "./flows/core-scan-and-access";
import { registerDatabaseAndJoinFlows } from "./flows/database-and-joins";
import { registerQueryMaskingAndGatewayFlows } from "./flows/query-masking-and-gateway";
import { registerContractsAndQualityFlows } from "./flows/contracts-and-quality";
import { registerWorkflowsAndProductsFlows } from "./flows/workflows-libraries-and-products";
import { registerOptionalDevFlows } from "./flows/optional-dev-flows";

/**
 * Classifyre P0 E2E suite — one modular, resource-conscious spec for every
 * shipping deployment:
 *   - All-in-one Docker image (`docker/scripts/smoke.sh`, `upgrade-smoke.sh`)
 *   - Kubernetes Helm chart (`.github/workflows/preview.yml`, `chart-upgrade-smoke.sh`, local Skaffold)
 *   - OpenShift / MicroShift (`.github/workflows/openshift.yml`)
 *
 * Flows live in `tests/flows/` and share one workspace, one local-folder scan,
 * one PostgreSQL scan, and one storage place so low-resource CI runners never
 * pay for duplicate scans or workspaces.
 *
 * Selector rule: ALWAYS use `data-testid` (or Keycloak form IDs `#username`,
 * `#password`, `#kc-login`). Never rely on translated labels or visible text.
 */
test.describe.serial("P0 E2E with sign-in", () => {
  const state: P0State = {
    admin: undefined as unknown as P0State["admin"],
    viewer: undefined,
    workspaceId: "",
    sourceId: "",
    salesSourceId: "",
    storagePlace: createStoragePlaceResolver(() => state.admin),
  };

  test.beforeAll(async ({ browser }) => {
    state.admin = await signedIn(browser, ADMIN);
  });

  test.afterAll(async () => {
    if (state.workspaceId && !KEEP_WORKSPACE && !BEFORE_UPGRADE) {
      await state.admin.api.call("DELETE", `/namespaces/${state.workspaceId}`);
    }
    await state.viewer?.context.close();
    await state.admin?.context.close();
  });

  // 1. Upgrade & restart probes (skipped unless SMOKE_BEFORE_UPGRADE / SMOKE_AFTER_RESTART = 1)
  registerUpgradeAndRestartFlows(state);

  // 2. Core auth, workspace creation, local folder scan (secrets + vector search), viewer RBAC
  registerCoreScanAndAccessFlows(state);

  // 3. External PostgreSQL source (PII findings), cross-source SQL join, column lineage canvas
  registerDatabaseAndJoinFlows(state);

  // 4. SQL query, exports, Excel join, column masking, per-table data grants, SQL gateway (psql)
  registerQueryMaskingAndGatewayFlows(state);

  // 5. Data Quality rule evaluation & ODCS v3.2 Data Contract export/import round-trip
  registerContractsAndQualityFlows(state);

  // 6. Workflows (adding Python library via uv), Data Products (ODPS, Postgres storage, consent,
  //    proposal/builder, masking propagation), and Apache Ossie Metrics
  registerWorkflowsAndProductsFlows(state);

  // 7. Local dev-stack optional flows (Spark Connect, Mailpit emails)
  registerOptionalDevFlows(state);

  // 8. Public workspace read-only isolation -> back to private
  registerPublicWorkspaceFlow(state);
});
