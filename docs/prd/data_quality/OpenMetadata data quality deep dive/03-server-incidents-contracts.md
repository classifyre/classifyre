# OpenMetadata Data Quality — server side and lifecycle (storage, APIs, incidents, alerts, contracts, search, permissions, MCP)

Source: local clone of open-metadata/OpenMetadata at `/Users/andrii.fedorenko/development/onedata/poc-datahub/openmetadata`, commit `156ea637` (Sat Dec 5 2026). All paths are relative to the clone root; `L<n>` = line number at that commit. "Source" links are file paths rather than URLs, because the research was done on local code only. Abbreviations: `svc/` = `openmetadata-service/src/main/java/org/openmetadata/service/`, `spec/` = `openmetadata-spec/src/main/resources/json/schema/`, `ui/` = `openmetadata-ui/src/main/resources/ui/src/`, `mig/` = `bootstrap/sql/migrations/`.

No credentials, secrets or PII were found in the files read. Config files such as `conf/openmetadata.yaml` were not opened.

## REST APIs: test definitions, test cases, suites, results, incidents, failed rows, summaries

### Takeaway
Everything is under `/v1/dataQuality/...`, split across 7 JAX-RS resources. The resources cover CRUD for definitions, cases and suites, plus separate time-series endpoints for results, incident statuses and dimension results. There are failed-row-sample and inspection-query sub-resources, CSV import/export, and search-backed aggregation endpoints. `dataQualityReport` (and its batch variant) replaced the deprecated `executionSummary`.

### Cited Findings
- **Test definitions**: `/v1/dataQuality/testDefinitions` provides list, get by id or name, versions, POST/PUT/PATCH, DELETE (sync, `async/{id}`, by name) and `restore` — [svc/resources/dqtests/TestDefinitionResource.java L61–L560](openmetadata-service/src/main/java/org/openmetadata/service/resources/dqtests/TestDefinitionResource.java)
- **Test cases** (`/v1/dataQuality/testCases`, L109) have these endpoints:
  - `GET` list (L199) and `GET /search/list` (search-backed, L346)
  - versions, by id, `/name/{fqn}`
  - `POST` (L775) and `POST /createMany` (bulk, L821); `PATCH /{id}`; `PUT`
  - `DELETE` (sync, async, by name)
  - logical (bundle) suite management: `DELETE /logicalTestCases/{testSuiteId}/{id}`, `POST /logicalTestCases/bulk/remove`, `PUT /logicalTestCases`, `PUT /logicalTestCases/bulk` (L1082–L1387)
  - `PUT /restore`
  - **failed rows**: `PUT /{id}/failedRowsSample` (L1211), `GET /{id}/failedRowsSample` (L1279), `DELETE /{id}/failedRowsSample` (L1308)
  - **inspection query**: `PUT /{id}/inspectionQuery` (L1251)
  - CSV `GET /name/{name}/export`, `/exportAsync`, `PUT /name/{name}/import`, `/importAsync` (L1445–L1739)
  - Source: [TestCaseResource.java](openmetadata-service/src/main/java/org/openmetadata/service/resources/dqtests/TestCaseResource.java)
- `PUT failedRowsSample` is refused unless the latest result actually has failed rows ("Failed rows can only be added to a test case whose latest result has failed rows"). It takes a `validate` query param (default true) — [TestCaseResource.java L1211–L1249](openmetadata-service/src/main/java/org/openmetadata/service/resources/dqtests/TestCaseResource.java)
- **Test case results** (`/v1/dataQuality/testCases/testCaseResults`, L67):
  - `POST /{fqn}` adds a result (L90)
  - `GET /{fqn}` lists by time range (L138)
  - `GET /search/list` (L194) and `GET /search/latest` (latest result per test case from search, L370)
  - `PATCH /{fqn}/{timestamp}` (L436) and `DELETE /{fqn}/{timestamp}` (L488)
  - Source: [TestCaseResultResource.java](openmetadata-service/src/main/java/org/openmetadata/service/resources/dqtests/TestCaseResultResource.java)
- **Incident statuses** (`/v1/dataQuality/testCases/testCaseIncidentStatus`, L90):
  - `GET` list (L117), with filters for status type, assignee, severity, test case, origin entity, domain and test definition (L259–L267)
  - `GET /incidentGroups` (L278): counts of open incidents grouped by `table`, `testDefinition` or `owner`; never includes resolved incidents (L283–L288)
  - `GET /stateId/{stateId}` (L442) returns every record of one incident; `GET /{id}`
  - `POST` (L523) and `PUT /bulk` (L567); `PATCH /{id}` (L694)
  - `GET /search/list` (L745)
  - Source: [TestCaseResolutionStatusResource.java](openmetadata-service/src/main/java/org/openmetadata/service/resources/dqtests/TestCaseResolutionStatusResource.java)
- **Test suites** (`/v1/dataQuality/testSuites`, L75) have CRUD plus:
  - separate create/upsert/delete paths for "logical" (bundle) suites, `/basic` suites and `/executable` suites (L618–L1035)
  - `GET /executionSummary` (L478), `GET /dataQualityReport` (L512) and `POST /dataQualityReport/batch` (L566)
  - Source: [TestSuiteResource.java](openmetadata-service/src/main/java/org/openmetadata/service/resources/dqtests/TestSuiteResource.java)
- **`executionSummary` is deprecated**. It sets the header `Deprecation: Monday, October 30, 2024` and a `Link` header pointing to `dataQualityReport` as the alternate — [TestSuiteResource.java L497–L502](openmetadata-service/src/main/java/org/openmetadata/service/resources/dqtests/TestSuiteResource.java)
- **`dataQualityReport`** runs an aggregation through the search service:
  - parameters: `q` (filter), `aggregationQuery` in the form `bucketName=<b>:aggType=<t>:field=<f>` (comma-separated for nesting), `index`, and an optional `domain`
  - `aggregationQuery` and `index` are required
  - the batch variant runs several reports at once, keyed by `key`; one failing item does not fail the batch, and the batch size is capped by `MAX_DATA_QUALITY_REPORT_BATCH_SIZE`
  - Source: [TestSuiteResource.java L512–L615](openmetadata-service/src/main/java/org/openmetadata/service/resources/dqtests/TestSuiteResource.java)
- **Data quality dimensions** are a first-class entity at `/v1/dataQuality/dimensions`, with CRUD plus `/testCaseCounts` and `/testDefinitionCounts` — [DataQualityDimensionResource.java L54–L470](openmetadata-service/src/main/java/org/openmetadata/service/resources/dqtests/DataQualityDimensionResource.java)
- **Per-dimension results** have their own endpoints: `/v1/dataQuality/testCases/dimensionResults/{fqn}` and `/{fqn}/dimensions` — [TestCaseDimensionResultResource.java L43–L134](openmetadata-service/src/main/java/org/openmetadata/service/resources/dqtests/TestCaseDimensionResultResource.java)
- **Data-quality lineage** is exposed at `GET /v1/lineage/getDataQualityLineage?fqn=&upstreamDepth=` (operationId `searchDataQualityLineage`) — [svc/resources/lineage/LineageResource.java L636–L666](openmetadata-service/src/main/java/org/openmetadata/service/resources/lineage/LineageResource.java)
- **Test case statuses** are `Success`, `Failed`, `Aborted`, `Queued` — [spec/tests/basic.json L91–L93](openmetadata-spec/src/main/resources/json/schema/tests/basic.json)

### Inferences
- A third-party orchestrator can push results directly with `POST /testCaseResults/{fqn}`. All incident creation then happens server-side (next section), so external engines get Incident Manager behaviour without extra calls.
- Dashboards should use `dataQualityReport` (or its batch variant) against the search indexes, not `executionSummary`.

### Gaps
- `MAX_DATA_QUALITY_REPORT_BATCH_SIZE` was not looked up.
- The full parameter lists of every list endpoint were not enumerated.

## Storage: database tables, search indexes, retention

### Takeaway
Test definitions, cases and suites are JSON entity tables. Results, incident statuses and dimension results live in dedicated JSON time-series tables. Newer releases add denormalized incident tables (`test_case_incident`, `test_case_incident_open_interval`) so group queries scale. Failed-row samples are an entity *extension*, and they are deliberately excluded from search documents. Results, cases, suites, incident statuses and contracts each get an Elasticsearch/OpenSearch index. The DataRetention app purges results older than 1440 days by default.

### Cited Findings
- **Entity tables** `test_definition`, `test_suite` and `test_case` are created in the base Flyway script — [mig/flyway/com.mysql.cj.jdbc.Driver/v004__create_db_connection_info.sql L39, L50, L60](bootstrap/sql/migrations/flyway/com.mysql.cj.jdbc.Driver/v004__create_db_connection_info.sql)
- **`data_quality_data_time_series`**:
  - columns: `entityFQNHash`, `extension`, `jsonSchema`, JSON `json`, and `timestamp` generated from `$.timestamp`
  - unique key `(entityFQNHash, extension, timestamp)`
  - created in 1.1.5, which migrated rows with `extension='testCase.testCaseResult'` out of `entity_extension_time_series`
  - Source: [mig/native/1.1.5/mysql/schemaChanges.sql L57–L73](bootstrap/sql/migrations/native/1.1.5/mysql/schemaChanges.sql)
- Results are written with extension `testCase.testCaseResult`, together with the incident id — [svc/jdbi3/TestCaseResultRepository.java L47, L135–L141](openmetadata-service/src/main/java/org/openmetadata/service/jdbi3/TestCaseResultRepository.java)
- The table is altered again in 1.3.0, 1.6.2 and 1.12.2 (contents not inspected) — [mig/native/1.3.0/mysql/schemaChanges.sql](bootstrap/sql/migrations/native/1.3.0/mysql/schemaChanges.sql), [1.6.2](bootstrap/sql/migrations/native/1.6.2/mysql/schemaChanges.sql), [1.12.2](bootstrap/sql/migrations/native/1.12.2/mysql/schemaChanges.sql)
- **`test_case_resolution_status_time_series`** (added in 1.3.0):
  - generated columns `id`, `stateId`, `assignee` (from `$.testCaseResolutionStatusDetails.assignee.name`), `timestamp`, `testCaseResolutionStatusType`, plus `entityFQNHash`
  - unique key `(id, timestamp, entityFQNHash)`
  - Source: [mig/native/1.3.0/mysql/schemaChanges.sql L1–L17](bootstrap/sql/migrations/native/1.3.0/mysql/schemaChanges.sql)
- **`test_case_dimension_results_time_series`** (added in 1.11.0) stores per-dimension results keyed by `(entityFQNHash, dimensionKey, timestamp)`, with a generated `testCaseStatus` — [mig/native/1.11.0/mysql/schemaChanges.sql L1–L20](bootstrap/sql/migrations/native/1.11.0/mysql/schemaChanges.sql)
- **`test_case_incident`** (added in 2.1.0) is a "state-shaped" denormalization: one row per incident `stateId`, holding status, assignee, severity, `createdAt`, `updatedAt` and `latestRecordId`. Its purpose is that `incidentGroups` costs "O(open incidents) instead of folding full history" — [mig/native/2.1.0/mysql/schemaChanges.sql L40–L57](bootstrap/sql/migrations/native/2.1.0/mysql/schemaChanges.sql)
- The same table also appears in [mig/native/2.0.0/mysql/schemaChanges.sql L595](bootstrap/sql/migrations/native/2.0.0/mysql/schemaChanges.sql)
- **`test_case_incident_open_interval`** (added in 2.1.1) holds `(stateId, openedAt, closedAt)`, with an FK cascade to `test_case_incident`. It is "a compact projection of incident history". The same migration adds the generated column `test_case.incidentTableFqn` and an index for grouping — [mig/native/2.1.1/mysql/schemaChanges.sql L1–L22](bootstrap/sql/migrations/native/2.1.1/mysql/schemaChanges.sql); DAO at [svc/jdbi3/IncidentOpenIntervalDAO.java](openmetadata-service/src/main/java/org/openmetadata/service/jdbi3/IncidentOpenIntervalDAO.java)
- **Severity edits must be synced by hand.** Incident groups read severity from the denormalized incident row, which is only written on create, so a later severity edit has to be copied over explicitly (`syncIncidentSeverity`) — [svc/jdbi3/TestCaseResolutionStatusRepository.java L381–L395](openmetadata-service/src/main/java/org/openmetadata/service/jdbi3/TestCaseResolutionStatusRepository.java)
- **Failed-row samples**:
  - stored in the generic `entity_extension` table under extension `testCase.failedRowsSample` (`FAILED_ROWS_SAMPLE_EXTENSION`) — [svc/jdbi3/TestCaseRepository.java L160, L2030–L2037](openmetadata-service/src/main/java/org/openmetadata/service/jdbi3/TestCaseRepository.java)
  - deleted at L2057, and deleted automatically when a newer result is `Success` — [TestCaseResultRepository.java L117–L120](openmetadata-service/src/main/java/org/openmetadata/service/jdbi3/TestCaseResultRepository.java)
- **`data_contract_entity`** table (added in 1.8.0) — [mig/native/1.8.0/mysql/schemaChanges.sql L8–L25](bootstrap/sql/migrations/native/1.8.0/mysql/schemaChanges.sql)
- **Contract results** go to `entity_extension_time_series` (`timeSeriesDAO.insert(contractFQN, RESULT_EXTENSION, ...)`) — [svc/jdbi3/DataContractRepository.java L1478–L1505](openmetadata-service/src/main/java/org/openmetadata/service/jdbi3/DataContractRepository.java)
- **Search indexes** — [spec ../elasticsearch/indexMapping.json L262–L282, L538–L541, L637–L640](openmetadata-spec/src/main/resources/elasticsearch/indexMapping.json):

  | Index name | Alias | Related aliases |
  | --- | --- | --- |
  | `test_case_search_index` | `testCase` | parents `testSuite`, `all`, `dataAssetEmbeddings`; children `testCaseResolutionStatus`, `testCaseResult` |
  | `test_case_result_search_index` | `testCaseResult` | — |
  | `test_suite_search_index` | `testSuite` | — |
  | `test_case_resolution_status_search_index` | `testCaseResolutionStatus` | — |
  | `data_contract_search_index` | `dataContract` | — |

- **What goes into the search documents**:
  - `TestCaseIndex` and `TestCaseResultIndex` exclude `failedRowsSample` and `changeDescription` from documents — [svc/search/indexes/TestCaseIndex.java L28](openmetadata-service/src/main/java/org/openmetadata/service/search/indexes/TestCaseIndex.java), [TestCaseResultIndex.java L26](openmetadata-service/src/main/java/org/openmetadata/service/search/indexes/TestCaseResultIndex.java)
  - result documents are denormalized with `testCase`, `testSuite(s)`, `testDefinition`, `domains`, `table`, `database`, `databaseSchema`, `service`, `serviceType`, `certification` and `@timestamp` — [TestCaseResultIndex.java L69–L196](openmetadata-service/src/main/java/org/openmetadata/service/search/indexes/TestCaseResultIndex.java)
  - incident status documents carry `testCase`, `testSuite`, `table`, `database`, `service`, `domains` and `certification`; the failure comment (`testCaseResolutionStatusDetails.testCaseFailureComment`) is searchable — [TestCaseResolutionStatusIndex.java L24–L145](openmetadata-service/src/main/java/org/openmetadata/service/search/indexes/TestCaseResolutionStatusIndex.java)
- **Retention**: the DataRetention app config has `testCaseResultsRetentionPeriod`, default **1440 days** — [spec/entity/applications/configuration/internal/dataRetentionConfiguration.json L35–L39](openmetadata-spec/src/main/resources/json/schema/entity/applications/configuration/internal/dataRetentionConfiguration.json)
- The app runs `cleanTestCaseResults(...)` plus clean-ups for orphan test cases, test cases missing their definition or executable suite, orphan resolution statuses and orphan incidents — [svc/apps/bundles/dataRetention/DataRetention.java L152–L157, L190–L249, L540](openmetadata-service/src/main/java/org/openmetadata/service/apps/bundles/dataRetention/DataRetention.java)

### Inferences
- The database is the source of truth. Search indexes serve the aggregations, dashboards and `search/list` endpoints, so dashboards depend on index freshness (reindex is via the SearchIndex app).
- Because failed rows are excluded from search, PII in failing rows never leaks into ES/OS. It sits in the database as plain JSON in `entity_extension`.

### Gaps
- Not verified: whether incident status records or the denormalized incident tables have their own retention beyond orphan clean-up.
- Not verified: the 1.3.0/1.6.2/1.12.2 ALTERs of `data_quality_data_time_series` (likely the `incidentId` column/index).
- Postgres DDL was not inspected (assumed equivalent).

## Incident Manager: failure lifecycle and the governance-workflow migration

### Takeaway
At this commit the incident is a **Task entity** (`TaskCategory.Incident`, `TaskEntityType.TestCaseResolution`) driven by a default governance workflow with stages New → Ack → Assigned → Resolved. The legacy `TestCaseResolutionStatus` (TCRS) records are kept as a mirror. A `Failed` result auto-creates one open incident per test case, or reuses the open one. Owners can be auto-assigned. Resolution is final: a later failure opens a new incident. Auto-close on success exists as a per-test-case `autoCloseIncident` flag. Several ADR "gaps" are therefore already addressed in code, while others (TTL, `AutoResolved`/`Expired` reasons) are not.

### Cited Findings

**How an incident is opened and closed by results**
- **Trigger point**: `addTestCaseResult` only acts if the posted result is the *current* (newest) one; an older, backfilled result must not open or resolve incidents, nor drop the failed-rows sample — [svc/jdbi3/TestCaseResultRepository.java L112–L125](openmetadata-service/src/main/java/org/openmetadata/service/jdbi3/TestCaseResultRepository.java)
- On a current result:
  - **Success** deletes the failed-row sample and calls `autoResolveIncidentOnSuccess` (L117–L121)
  - **Failed** calls `TestCaseResolutionStatusRepository.getOrCreateIncident(testCase, updatedBy, result)` and stamps `incidentId` on the result (L293–L302)
- **Auto-close on success** only runs when the test case JSON has `autoCloseIncident: true`. It finds the open `TestCaseResolution` task and resolves it via the `resolve` transition as `governance-bot` with an auto-resolved comment — [TestCaseResultRepository.java L148–L186](openmetadata-service/src/main/java/org/openmetadata/service/jdbi3/TestCaseResultRepository.java)
- **`getOrCreateIncident`**:
  - looks for an open task of type `TestCaseResolution` for the test case FQN and returns it if found
  - otherwise creates a `Task`: name `"Incident: <testCase>"`, category `Incident`, status `Open`, `about` = the test case, payload `TestCaseResolutionPayload` carrying `failureReason`, domains copied from the test case
  - Source: [svc/jdbi3/TestCaseResolutionStatusRepository.java L920–L977](openmetadata-service/src/main/java/org/openmetadata/service/jdbi3/TestCaseResolutionStatusRepository.java)
- **Auto-assignment**: test case owners become assignees only if the bound workflow has owner auto-assignment on (`TaskWorkflowLifecycleResolver.isOwnerAutoAssignmentEnabled`). The task is then moved from `new` to `assigned` through the same `assign` transition a manual assignment uses. Otherwise the incident waits in New — [TestCaseResolutionStatusRepository.java L970–L1010](openmetadata-service/src/main/java/org/openmetadata/service/jdbi3/TestCaseResolutionStatusRepository.java)

**Lifecycle rules**
- **States**: `New`, `Ack`, `Assigned`, `Resolved`. Severities: `Severity1`–`Severity5`, where Severity1 is the most severe. The record carries `stateId`, `severity`, `failureSummary` and `metrics` — [spec/tests/testCaseResolutionStatus.json](openmetadata-spec/src/main/resources/json/schema/tests/testCaseResolutionStatus.json) (enum L23–L33)
- **Root-cause / resolution reasons** (`testCaseFailureReason`): `FalsePositive`, `MissingData`, `Duplicates`, `OutOfBounds`, `Other`, plus a free-text comment — [spec/tests/resolved.json L13–L25](openmetadata-spec/src/main/resources/json/schema/tests/resolved.json). Assignee details are defined in [spec/tests/assigned.json](openmetadata-spec/src/main/resources/json/schema/tests/assigned.json)
- **Legacy writes go through the task workflow.** Legacy TCRS `POST`s of Ack/Assigned/Resolved are "bridged" onto the task-first workflow (`applyLegacyStatusToIncidentTask`), so "existing clients keep working while Task remains the source of truth". If no workflow task is found, it falls back to a direct TCRS insert — [TestCaseResolutionStatusRepository.java L560–L598, L760–L811](openmetadata-service/src/main/java/org/openmetadata/service/jdbi3/TestCaseResolutionStatusRepository.java)
- Status-to-transition mapping: Ack→`ack`, Assigned→`assign` or `reassign`, New→`new`, Resolved→`resolve`. Resolved carries `testCaseFailureReason` in the payload — [L849–L881](openmetadata-service/src/main/java/org/openmetadata/service/jdbi3/TestCaseResolutionStatusRepository.java)
- **Resolved is final**: Ack or Assigned after Resolved is rejected with "Incident ... is resolved and cannot be reopened; a new test failure opens a new incident" — [L600–L620](openmetadata-service/src/main/java/org/openmetadata/service/jdbi3/TestCaseResolutionStatusRepository.java)
- **Severity**:
  - inherited from the previous record in the same incident when not supplied (L529–L551)
  - otherwise inferred via `inferIncidentSeverity` (L559)
  - the default classifier is a hard-coded logistic regression over the asset's Tier, has-owner, followers and votes, with coefficients "generated using synthetic data"; it returns nothing if the asset has no Tier
  - Source: [svc/util/incidentSeverityClassifier/LogisticRegressionIncidentSeverityClassifier.java L13–L49, L100–L105](openmetadata-service/src/main/java/org/openmetadata/service/util/incidentSeverityClassifier/LogisticRegressionIncidentSeverityClassifier.java)
- **Bulk PUT**: on an open incident it may only change severity; a no-op is rejected — [L401–L445](openmetadata-service/src/main/java/org/openmetadata/service/jdbi3/TestCaseResolutionStatusRepository.java)
- **SLA-style metrics**:
  - `timeToResponse` = time from New to the first non-Resolved status
  - `timeToResolution` = time from the first record of the `stateId` to Resolved
  - both are stored on the record (`metrics`) and charted by the UI via `fetchIncidentTimeMetrics` (index `testCaseResolutionStatus`, nested `metrics.name`)
  - Source: [TestCaseResolutionStatusRepository.java L75–L76, L1040–L1068](openmetadata-service/src/main/java/org/openmetadata/service/jdbi3/TestCaseResolutionStatusRepository.java); [ui/rest/dataQualityDashboardAPI.ts L188–L240](openmetadata-ui/src/main/resources/ui/src/rest/dataQualityDashboardAPI.ts)
- **Incident groups**: `/incidentGroups` reports the most critical severity and the "most actionable" status (Assigned > Ack > New) per group — [spec/tests/testCaseIncidentGroup.json L74–L82](openmetadata-spec/src/main/resources/json/schema/tests/testCaseIncidentGroup.json)

**Default workflows**
- **`TestCaseResolutionTaskWorkflow.json`** is the "Default workflow-driven lifecycle for test case resolution tasks":
  - `userApprovalTask` stages `new` (task Open) → `ack` / `assigned` (InProgress) → end, with transitions `ack`, `assign`, `reassign`, `new` (back) and `resolve`
  - resolve uses `formRef: resolve` and `requiresComment: true` in IncidentLifecycleWorkflow (truncated in the TestCaseResolution dump, presumably the same)
  - `assigneeStrategy: owners-and-assignees`
  - Source: [svc resources json/data/governance/workflows/TestCaseResolutionTaskWorkflow.json](openmetadata-service/src/main/resources/json/data/governance/workflows/TestCaseResolutionTaskWorkflow.json)
- **`IncidentLifecycleWorkflow.json`** is a stricter variant with no transitions back to New — [IncidentLifecycleWorkflow.json](openmetadata-service/src/main/resources/json/data/governance/workflows/IncidentLifecycleWorkflow.json)
- `GenericIncidentTaskWorkflow.json` and `IncidentResolutionTaskWorkflow.json` also exist (not inspected)
- Stage and transition ids are defined in [svc/tasks/IncidentWorkflowStages.java L23–L31](openmetadata-service/src/main/java/org/openmetadata/service/tasks/IncidentWorkflowStages.java)

**The ADR** ([adr-incident-manager-governance-workflows.md](adr-incident-manager-governance-workflows.md))
- Status: **Proposed**, dated Feb 27 2026 (L1–L8). It proposes a "Task Lifecycle Node" in the Flowable-based governance workflow framework.
- The OM Task is the source of truth (not a Flowable UserTask). Each status transition is exposed to the parent graph so users can wire hooks (Slack, Jira) on edges. Non-terminal statuses loop back and terminal ones auto-close (L9, L57–L190).
- Gaps it lists: no auto-close on pass, no auto-assign, no extensibility, hard-coded lifecycle, no TTL (L25–L31).
- Use cases UC-1 to UC-4: auto-close, auto-assign, TTL auto-close with reason `Expired`, user hooks (L41–L53).
- Ownership split: the repository keeps synchronous transitions; Flowable is notified afterwards through task ChangeEvents, so "If Flowable is down, transitions still succeed" (L168–L188).
- Scale estimate: 500K–1.5M test cases and 10K–75K concurrent open incidents. `getOrCreateIncident()` enforces one unresolved incident per test case (L33–L37).
- Planned schema change: add `AutoResolved` and `Expired` reasons (L208–L212). Business key = test case FQN, with `governance-bot` loop prevention (L256–L268).
- Open questions: the message-delivery mechanism, and keeping `getOrCreateIncident()` synchronous so `TestCaseResult.incidentId` links (L270–L276).
- `INCIDENT_RESPONSE.md` is unrelated to DQ. It is the project's *security* incident response plan ([INCIDENT_RESPONSE.md L1–L12](INCIDENT_RESPONSE.md)). `ARCHITECTURE.md` contains no DQ or incident content (grep for "quality|test case|incident manager" returned no hits).

### Inferences
- **The code has gone beyond the ADR.** Auto-assign (UC-2) and auto-close on pass (UC-1, via the opt-in `autoCloseIncident` flag) are implemented, and incidents are already Task entities driven by a default workflow JSON.
- **Still missing**: TTL/Expired (UC-3) and the `AutoResolved`/`Expired` failure reasons; the `resolved.json` enum still has only five values.
- **Configurable lifecycle**: an admin can likely edit the workflow definitions (stages and transitions) to customise the lifecycle. This was not verified end-to-end through the UI.
- **Comments, assignees and audit** now ride on the Task entity (fields `assignees`, `comments`, `resolution`, `availableTransitions` are requested at [L783](openmetadata-service/src/main/java/org/openmetadata/service/jdbi3/TestCaseResolutionStatusRepository.java)). The older activity-feed "Thread" for incidents seems superseded. This was not verified.

### Gaps
- Not inspected: the BPMN compilation of these workflows (`MainWorkflow`/`NodeFactory`), and whether cycle support (the ADR's biggest risk) has landed.
- Not verified: where `autoCloseIncident` is defined in the testCase schema, and its default (code reads it via `JsonUtils.valueToTree(...).path("autoCloseIncident")`).
- Not verified: how `failureSummary` is populated.

## Alerts and notifications on DQ events

### Takeaway
DQ alerts are "Observability" event subscriptions on the `testCase`, `testSuite` and `dataContract` sources. Triggers fire on test-case status updates, test-suite status updates, and data-contract status updates. Destinations are Webhook, Slack, MS Teams, Google Chat, Email and the in-app ActivityFeed, sent to users, teams, admins, owners, followers, assignees or external addresses. The matching hangs off ChangeEvents produced when a result is synced onto the test case entity.

### Cited Findings
- **Event subscription enums** — [spec/events/eventSubscription.json](openmetadata-spec/src/main/resources/json/schema/events/eventSubscription.json) (definitions):
  - `alertType`: `Notification`, `Observability`, `ActivityFeed`, `GovernanceWorkflowChangeEvent`, `Custom`
  - destination `subscriptionType`: `Webhook`, `Slack`, `MsTeams`, `GChat`, `Email`, `ActivityFeed`, `GovernanceWorkflowChangeEvent`
  - `subscriptionCategory` (recipients): `Users`, `Teams`, `Admins`, `Assignees`, `Owners`, `Mentions`, `Followers`, `External`
  - the subscription also has a `notificationTemplate` property
- **Observability sources** in [svc resources json/data/AlertCatalog.json L826–L900](openmetadata-service/src/main/resources/json/data/AlertCatalog.json):

  | Source | Triggers | Filters |
  | --- | --- | --- |
  | `testCase` | `GetTestCaseStatusUpdates`, `GetTestCaseStatusUpdatesUnderSuite` | `filterByFqn`, `filterByDomain`, `filterByOwner`, `filterByTableNameTestCaseBelongsTo`, `filterByUpdaterIsBot` |
  | `testSuite` | `GetTestSuiteStatusUpdates` | — |
  | `dataContract` | `GetDataContractStatusUpdates` | `filterByEntityName` among others |
  | `table` | `GetTableSchemaChanges`, `GetTableMetricsUpdates` | — |

- **Matching functions**:
  - `matchTestResult(statuses)` only fires for `testCase` or `testSuite` change events. It checks a `testCaseResult` field change (new status in the given list) or a `testCaseResultSummary` change (any summary entry status in the list). Statuses are Success/Failed/Aborted/Queued.
  - `filterByTableNameTestCaseBelongsTo` matches on the table of the test case's entity link, so column tests count for their table
  - `getTestCaseStatusIfInTestSuite` scopes by suite
  - Source: [svc/alerting/matching/AlertsRuleEvaluator.java L274–L366](openmetadata-service/src/main/java/org/openmetadata/service/alerting/matching/AlertsRuleEvaluator.java)
- **Where the ChangeEvent comes from**: after storing a result, `syncTestCaseStatus` patches the `TestCase` entity with `testCaseResult` and `testCaseStatus` through the standard `EntityUpdater`. This uses optimistic locking and skips results older than the newest. The ChangeEvent and reindex follow from that update — [svc/jdbi3/TestCaseResultRepository.java L330–L372](openmetadata-service/src/main/java/org/openmetadata/service/jdbi3/TestCaseResultRepository.java)
- **Suite completion and contract events**:
  - on test-suite pipeline completion, `createTestSuiteCompletionChangeEvent` emits a suite event — [svc/jdbi3/TestSuiteRepository.java L1015–L1035](openmetadata-service/src/main/java/org/openmetadata/service/jdbi3/TestSuiteRepository.java)
  - contract DQ updates insert a `dataContractResult` ChangeEvent — [svc/jdbi3/DataContractRepository.java L1540–L1543](openmetadata-service/src/main/java/org/openmetadata/service/jdbi3/DataContractRepository.java)
- **Templates**: the shipped system notification templates are generic (entity created/updated/deleted, task created/resolved/closed, thread …, plus `system-notification-logical-test-case-added.json`). There is no dedicated "test failed" template; DQ alerts render through the generic entity-updated and task templates — [svc resources json/data/notifications/templates/](openmetadata-service/src/main/resources/json/data/notifications/templates/)

### Inferences
- **Observability vs notification alerts**:
  - observability alerts are entity- and DQ-specific: test case, test suite, data contract, table metrics, pipeline status
  - notification alerts are broad metadata-change feeds (the `all` and `table` notification sources only offer owner/FQN/event-type/domain/updater filters)
- **Incident lifecycle changes** (Ack/Assign/Resolve) are task events, so they can be routed through the task templates or the `GovernanceWorkflowChangeEvent` destination. This was not verified end-to-end.

### Gaps
- Destination implementations (Slack/Teams/GChat/Email publishers) and the payload format for DQ events were not opened.
- Not verified: whether an alert can filter on incident severity.

## Data contracts and DQ

### Takeaway
A data contract (OSS entity, `/v1/dataContracts`) has `schema`, `semantics`, `sla`, `security`, `termsOfUse` and `qualityExpectations`. `qualityExpectations` is a list of **test case references**. The server builds a dedicated test suite from them (named after the contract UUID) and deploys or triggers a DQ ingestion pipeline on validation. It then combines schema, semantics, quality and SLA checks into a `DataContractResult` that is `Failed` if any part fails. Quality validation is table-only. A nightly `DataContractValidationApp` revalidates all contracts. ODCS import/export is supported.

### Cited Findings
- **Contract schema** — [spec/entity/data/dataContract.json](openmetadata-spec/src/main/resources/json/schema/entity/data/dataContract.json):
  - properties include `entity`, `testSuite`, `schema` (columns), `semantics` (rules), `termsOfUse`, `security`, `sla`, `qualityExpectations` (array of entityReference), `odcsQualityRules` (kept for ODCS round-trip), `contractUpdates`, `reviewers`, `effectiveFrom`/`effectiveUntil`, `latestResult` (timestamp, status, message, resultId) and `inherited`
- **Result schema**: `contractExecutionStatus`, `schemaValidation`, `semanticsValidation`, `qualityValidation`, `slaValidation`, `incidentId` ("Incident ID if the contract execution failed and an incident was created"), `executionTime` — [spec/entity/datacontract/dataContractResult.json L10–L54](openmetadata-spec/src/main/resources/json/schema/entity/datacontract/dataContractResult.json)
- **Endpoints** (`/v1/dataContracts`) — [svc/resources/data/DataContractResource.java L107–L1672](openmetadata-service/src/main/java/org/openmetadata/service/resources/data/DataContractResource.java):
  - `/entity` (contract for an asset)
  - `/{id}/results`, `/results/latest`, `/results/{resultId}`, `/results/before/{timestamp}`
  - `/{id}/validate`, `/entity/validate`, `/validate`, `/validate/yaml`
  - ODCS: `/{id}/odcs`, `/odcs/yaml`, `/name/{fqn}/odcs`, `/odcs/parse/yaml`, `/odcs/validate/yaml`, and import `POST/PUT /odcs`
- **Test suite generation** — [svc/jdbi3/DataContractRepository.java L886–L1056](openmetadata-service/src/main/java/org/openmetadata/service/jdbi3/DataContractRepository.java):
  - `supportsQualityValidation` returns true only for `Entity.TABLE` (L890–L892)
  - `createOrUpdateDataContractTestSuite` creates or gets a suite named `dataContract.getId()`
  - it syncs the suite's tests to `qualityExpectations` and deletes the suite when the expectations are removed
  - it creates an ingestion pipeline (`createIngestionPipeline`, L1034)
- **Validation flow** (`validateContract`, about L1083–L1130) — [DataContractRepository.java](openmetadata-service/src/main/java/org/openmetadata/service/jdbi3/DataContractRepository.java):
  - aborts any running validation and records a `Running` result
  - runs schema validation (columns vs the entity), semantics and SLA
  - if there are quality expectations, calls `deployAndTriggerDQValidation` (L1240), which deploys and runs the suite's pipeline
  - otherwise it compiles immediately; the final DQ compile happens later in `updateContractDQResults()` (L1114 comment)
- **Status computation** (`compileResult`, L1422–L1450): starts from a fallback status and turns `Failed` if schema `failed>0`, semantics `failed>0`, quality `failed>0`, or any SLA flag (`refreshFrequencyMet`, `latencyMet`, `availabilityMet`) is explicitly false. An SLA that was not evaluated does not fail (L1452–L1456, L1458–L1475).
- **Quality validation** (`validateDQ`, L1392–L1420): uses the suite's `testCaseResultSummary` filtered to the suite's current tests. It counts `Failed` and `Aborted` as failures (`FAILED_DQ_STATUSES`, L155–L156) and computes `qualityScore = passed/total*100`.
- **Pipeline-completion hook**: when the suite's pipeline finishes, `TestSuiteRepository` calls `dataContractRepository.updateContractDQResults(contract, suite, state)` — [svc/jdbi3/TestSuiteRepository.java L1028–L1033](openmetadata-service/src/main/java/org/openmetadata/service/jdbi3/TestSuiteRepository.java)
  - a `FAILED` or `PARTIAL_SUCCESS` pipeline marks the contract run `Aborted`, because a stale summary is not trusted
  - otherwise the quality validation is filled in and compiled; the result is stored, `latestResult` is updated, and a ChangeEvent is emitted
  - Source: [DataContractRepository.java L1512–L1568](openmetadata-service/src/main/java/org/openmetadata/service/jdbi3/DataContractRepository.java)
- **Scheduled revalidation**: `DataContractValidationApp` runs Phase 1 (validate existing contracts) and Phase 2 (materialize contracts inherited from Data Products onto their assets) — [svc/apps/bundles/dataContracts/DataContractValidationApp.java L38–L80](openmetadata-service/src/main/java/org/openmetadata/service/apps/bundles/dataContracts/DataContractValidationApp.java). The default schedule is cron `0 0 * * *` (daily) — [svc resources json/data/app/DataContractValidationApplication.json](openmetadata-service/src/main/resources/json/data/app/DataContractValidationApplication.json)
- **UI**: has `components/DataContract`, `components/data-contract` and `pages/DataContractRedirectPage` — [ui/components/DataContract](openmetadata-ui/src/main/resources/ui/src/components/DataContract)

### Inferences
- **Contract quality reflects the most recent pipeline run of the contract's own suite**, not every individual result posted for those test cases. Results posted directly via the API only affect the contract at the next validation or pipeline completion.
- **Data products can carry contracts that assets inherit** (`inherited` flag plus the Phase 2 materialization). This is the hook between DQ and data products and domains.

### Gaps
- **No OSS code path sets `DataContractResult.incidentId`**. A grep in `DataContractRepository` and `DataContractResource` found no `setIncidentId`/`withIncidentId`, so contract-failure incidents appear to be not implemented in OSS, or handled elsewhere (unverified).
- The SLA validator internals (`slaValidator`) and the semantics rule engine were not inspected.

## Dashboards, health and summaries, table pages, lineage, search filters, domains and data products

### Takeaway
The OSS UI has a Data Quality page with three tabs ("Summary" dashboard, test cases, test suites) and an Incident Manager page. All charts are built on `dataQualityReport` aggregations. The server computes DQ-aware lineage (`getDataQualityLineage`). However, in the **OSS UI the DQ-on-lineage overlay and the "failing upstream" badge are switched off**, because `TableClassBase.getAlertEnableStatus()` returns `false` (an extension point that Collate overrides).

### Cited Findings
- **Data Quality page tabs**: `DASHBOARD` (label "Summary", "data health overview"), `TEST_CASES`, `TEST_SUITES` — [ui/pages/DataQuality/DataQualityClassBase.ts L34–L90](openmetadata-ui/src/main/resources/ui/src/pages/DataQuality/DataQualityClassBase.ts); [ui/enums/DataQuality.enum.ts L37–L41](openmetadata-ui/src/main/resources/ui/src/enums/DataQuality.enum.ts)
- **Dashboard widgets**: `DataAssetsCoveragePieChartWidget`, `EntityHealthStatusPieChartWidget`, `IncidentTimeChartWidget`, `IncidentTypeAreaChartWidget`, `StatusByDimensionCardWidget`, `StatusCardWidget`, `TestCaseStatusAreaChartWidget`, `TestCaseStatusPieChartWidget`, `DataStatisticWidget` — [ui/components/DataQuality/ChartWidgets/](openmetadata-ui/src/main/resources/ui/src/components/DataQuality/ChartWidgets)
- **Dashboard API helpers**: `fetchEntityCoveredWithDQ`, `fetchTotalEntityCount`, `fetchTestCaseSummary`, `fetchTestCaseSummaryByDimension`, `fetchCountOfIncidentStatusTypeByDays`, `fetchIncidentTimeMetrics`, `fetchTestCaseStatusMetricsByDays`. Filters include data products (`buildMustEsFilterForDataProducts(..., 'testCase.')`). Requests are batched through `dataQualityReportBatcher.ts` — [ui/rest/dataQualityDashboardAPI.ts L31–L304](openmetadata-ui/src/main/resources/ui/src/rest/dataQualityDashboardAPI.ts)
- **Incident Manager UI**: list and detail pages, a table, filters, row permissions and actions — [ui/pages/IncidentManager/](openmetadata-ui/src/main/resources/ui/src/pages/IncidentManager), [ui/components/IncidentManager/](openmetadata-ui/src/main/resources/ui/src/components/IncidentManager)
- **Suite and table roll-ups**: `TestSuite.testCaseResultSummary` (a list of `ResultSummary`) is derived per suite and converted to a `TestSummary` — [svc/jdbi3/TestSuiteRepository.java L158, L245–L250, L563–L569](openmetadata-service/src/main/java/org/openmetadata/service/jdbi3/TestSuiteRepository.java). The test case keeps the latest `testCaseResult`/`testCaseStatus` (see the sync above).
- **DQ lineage on the server**: `searchDataQualityLineage` walks *upstream* from the FQN. It reads `upstreamLineage` off documents in the global search alias and applies an optional caller-supplied `queryFilter` to each hop (size 1000) — [svc/search/elasticsearch/ElasticSearchSearchManager.java L1014–L1175](openmetadata-service/src/main/java/org/openmetadata/service/search/elasticsearch/ElasticSearchSearchManager.java)
- **DQ lineage in the UI**: used in `Lineage.tsx` (L803) and `DataAssetsHeader` (L278: counts failing upstream nodes at depth 1). Both are guarded by `tableClassBase.getAlertEnableStatus()`, which returns `false` — [ui/utils/TableClassBase.ts L273–L275](openmetadata-ui/src/main/resources/ui/src/utils/TableClassBase.ts); [ui/components/DataAssets/DataAssetsHeader/DataAssetsHeader.component.tsx L270–L293](openmetadata-ui/src/main/resources/ui/src/components/DataAssets/DataAssetsHeader/DataAssetsHeader.component.tsx); [ui/components/Lineage/Lineage/Lineage.tsx L795–L811](openmetadata-ui/src/main/resources/ui/src/components/Lineage/Lineage/Lineage.tsx)
- **Domain and certification scoping**: `dataQualityReport` accepts `domain` ([TestSuiteResource.java L545–L549](openmetadata-service/src/main/java/org/openmetadata/service/resources/dqtests/TestSuiteResource.java)), and incident lists accept a domain filter ([TestCaseResolutionStatusResource.java L264](openmetadata-service/src/main/java/org/openmetadata/service/resources/dqtests/TestCaseResolutionStatusResource.java)). Search docs for cases, results and incidents carry `domains` and `certification` copied from the linked table (index classes above).
- **Quality score**: the only "score" field found server-side is the contract's `qualityScore` (passed/total×100) — [DataContractRepository.java L1414–L1417](openmetadata-service/src/main/java/org/openmetadata/service/jdbi3/DataContractRepository.java)

### Inferences
- **DQ status is not stored on lineage edges.** It is computed at query time by walking upstream in search, filtered by a query that the (Collate) UI supplies.
- **In OSS the DQ-lineage feature is reachable through the API and the MCP `root_cause_analysis` tool, but not surfaced in the stock UI.**
- **"Health" is defined by test status ratios** (pie charts over Success/Failed/Aborted) and coverage, not by a single composite health score.

### Gaps
- The exact `queryFilter` Collate passes for "failing" nodes is not in OSS.
- Not verified: the OSS fields that the `EntityHealthStatusPieChartWidget` "healthy" definition uses.
- The table-page DQ tab components were not opened in detail.

## Permissions and PII masking of failed rows

### Takeaway
DQ permissions are enforced against **both** the table (`CreateTests`, `EditTests`, `ViewTests`) and the test case entity (`Create`, `EditAll`, `EditStatus`), with ANY-of semantics. Failed rows need `ViewTestCaseFailedRowsSample`. Unless the caller is admin, bot or owner of the table, failed rows are **masked using the table's column PII tags**.

### Cited Findings
- **DQ operations** in the resource descriptor: `CreateTests`, `ViewTests`, `ViewSampleData`, `ViewTestCaseFailedRowsSample`, `EditSampleData`, `EditTests`, `DeleteTestCaseFailedRowsSample` — [spec/entity/policies/accessControl/resourceDescriptor.json L18–L61](openmetadata-spec/src/main/resources/json/schema/entity/policies/accessControl/resourceDescriptor.json)
- **Create test case**: `CreateTests` on the table OR `Create` on the test case. **Update**: `EditTests` on the table OR `Create`/`EditAll` on the test case — [svc/resources/dqtests/TestCaseWriteAuthRequests.java](openmetadata-service/src/main/java/org/openmetadata/service/resources/dqtests/TestCaseWriteAuthRequests.java)
- **Post a result**: `EditAll` on the test case OR `EditTests` on the table (`AuthorizationLogic.ANY`) — [TestCaseResultResource.java ~L118–L130](openmetadata-service/src/main/java/org/openmetadata/service/resources/dqtests/TestCaseResultResource.java)
- **Change incident status**: any of `EditTests`/`EditAll` on the table, or `EditStatus`/`EditTests`/`EditAll` on the test case — [TestCaseResolutionStatusResource.java L950–L967](openmetadata-service/src/main/java/org/openmetadata/service/resources/dqtests/TestCaseResolutionStatusResource.java)
- **Failed rows**:
  - `PUT failedRowsSample` and `inspectionQuery` require `EditTests`
  - `GET` requires `ViewTestCaseFailedRowsSample`
  - `DELETE` requires `DeleteTestCaseFailedRowsSample`
  - Source: [TestCaseResource.java L1211–L1330](openmetadata-service/src/main/java/org/openmetadata/service/resources/dqtests/TestCaseResource.java)
- **PII rule**: `authorizePII` returns `isAdmin || isBot || isOwner(owners)` — [svc/security/DefaultAuthorizer.java L268–L271](openmetadata-service/src/main/java/org/openmetadata/service/security/DefaultAuthorizer.java)
- **Masking**: `getSampleData` loads the table's column tags and table tags and calls `PIIMasker.maskSampleData` when PII access is not authorized — [svc/jdbi3/TestCaseRepository.java L2227–L2248](openmetadata-service/src/main/java/org/openmetadata/service/jdbi3/TestCaseRepository.java)
- **Default policies**:
  - `DataStewardPolicy` grants ViewAll plus description, tag, owner, tier and lineage edits, and `Trigger`, but **not** `EditTests` or `CreateTests`
  - `DataConsumerPolicy` grants ViewAll plus a few edits
  - `OrganizationPolicy` gives owners `All`
  - `QualityBotPolicy` gives the DQ bot `EditAll`, `ViewAll`, `Trigger`
  - Source: [svc resources json/data/policy/](openmetadata-service/src/main/resources/json/data/policy/) (`DataStewardPolicy.json`, `DataConsumerPolicy.json`, `OrganizationPolicy.json`, `QualityBotPolicy.json`)

### Inferences
- **Out of the box only owners (via OrganizationPolicy), admins and bots can create or edit tests.** Stewards need a custom policy rule with `CreateTests`/`EditTests`.
- **Failed rows** are visible (masked) to anyone holding `ViewTestCaseFailedRowsSample`, which `ViewAll` presumably includes (not verified), and unmasked only to admins, bots and table owners.

### Gaps
- Not verified: whether `ViewAll` implies `ViewTestCaseFailedRowsSample`.
- Not verified: the exact `PIIMasker` tag rule (presumably `PII.Sensitive`).

## MCP / AI exposure and Collate-only features

### Takeaway
The OSS MCP server exposes DQ through four tools:
- `get_test_definitions`
- `create_test_case`
- `root_cause_analysis` (upstream failing-test discovery plus downstream impact over DQ lineage)
- `search_metadata` (searches data quality entities too)

There is no OSS AI test generation. AI quality features are Collate-only: they are referenced by bot names and UI copy, and the UI lineage DQ overlay is disabled behind a class-base hook.

### Cited Findings
- **Tool list** in [openmetadata-mcp/src/main/resources/json/data/mcp/tools.json](openmetadata-mcp/src/main/resources/json/data/mcp/tools.json):
  - `search_metadata` ("data assets and data quality entities"), `get_test_definitions`, `create_test_case` (params `name`, `fqn`, `columnName`, `entityType`, `testDefinitionName`, `description`, `parameterValues`), `root_cause_analysis` (params `fqn`, `upstreamDepth`, `downstreamDepth`, `queryFilter`, `includeDeleted`, `includeColumnLineage`, `entityType`)
  - also `get_entity_lineage` ("Use this for root cause (upstream entities) or impact"), `patch_entity` (redirects test-case creation to `create_test_case`), and others
- **`create_test_case` description**: it "can overwrite existing state - confirm the target with the user". When an approval workflow holds an overwrite, it returns `_operation: "pendingApproval"` with a `changeRequestId` (same file)
- **`CreateTestCaseTool`**: authorizes `Create` on `TEST_CASE` and enforces limits *before* any side-effects, authorizes overwrite, then calls `repository.createOrUpdate` — [openmetadata-mcp/src/main/java/org/openmetadata/mcp/tools/CreateTestCaseTool.java L103–L131](openmetadata-mcp/src/main/java/org/openmetadata/mcp/tools/CreateTestCaseTool.java)
- **`RootCauseAnalysisTool`** — [RootCauseAnalysisTool.java L64–L175](openmetadata-mcp/src/main/java/org/openmetadata/mcp/tools/RootCauseAnalysisTool.java):
  - authorizes `VIEW_BASIC` on the entity and applies `LineagePermissionFilter`
  - calls `searchDataQualityLineage` for the upstream part
  - summarizes "failures start here" vs "inherited from upstream" (`rootHasFailingTests`, `failingUpstreamNodesCount`)
- **Collate AI bots**: `SearchIndexUtils.AI_BOTS` lists `collateaiapplicationbot` and `collateaiqualityagentapplicationbot` as bots whose changes count as AI-generated. No OSS implementation of a "quality agent" was found — [svc/search/SearchIndexUtils.java L76–L81](openmetadata-service/src/main/java/org/openmetadata/service/search/SearchIndexUtils.java)
- **UI copy** references Collate AI: `"collate-ai-agents-description": "Auto-tier, document, and quality-check your assets with AI."` — [ui/locale/languages/en-us.json](openmetadata-ui/src/main/resources/ui/src/locale/languages/en-us.json) (grep hit)
- **Collate-only UI hook**: `getAlertEnableStatus()` returns `false` in OSS, which disables the DQ lineage overlay and the failing-upstream badge — [ui/utils/TableClassBase.ts L273–L275](openmetadata-ui/src/main/resources/ui/src/utils/TableClassBase.ts)
- **Collate prop kept in OSS**: a UI interface comment says "Kept because Collate passes it" — [ui/components/DataQuality/DataQuality.interface.ts L77](openmetadata-ui/src/main/resources/ui/src/components/DataQuality/DataQuality.interface.ts)

### Inferences
- **An LLM agent on OSS MCP can discover test definitions, create tests and run lineage-based RCA.** It cannot read failed-row samples or change incident status through dedicated tools; `patch_entity` and `get_entity_details` may partially cover incidents (unverified).
- **AI-assisted test generation and the "quality agent" are Collate products.** OSS only carries the bot names and UI hooks.

### Gaps
- Not verified: whether `search_metadata` can query the `testCaseResult` and `testCaseResolutionStatus` indexes directly.
- Not checked: whether `openmetadata-mcp` has incident-specific tools under other names (none appear in tools.json).
