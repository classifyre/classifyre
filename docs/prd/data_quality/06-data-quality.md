# OpenMetadata Data Quality – How Open-Source Tests Close the Loop

_Snapshot: OpenMetadata `main` @ `156ea637` (2026-12-05). The build string is `2.0.0-SNAPSHOT` (`pom.xml:29`), but the branch already carries the 2.1.0/2.1.1 migrations. All code paths are relative to the clone root. Short prefixes are used:_

| Prefix | Stands for |
|---|---|
| `spec/` | `openmetadata-spec/src/main/resources/json/schema/` |
| `seed/` | `openmetadata-service/src/main/resources/json/data/tests/` |
| `svc/` | `openmetadata-service/src/main/java/org/openmetadata/service/` |
| `dq/` | `ingestion/src/metadata/data_quality/` |
| `val/` | `ingestion/src/metadata/data_quality/validations/` |
| `ui/` | `openmetadata-ui/src/main/resources/ui/src/` |
| `mig/` | `bootstrap/sql/migrations/native/` |

_Sources: code reading plus public docs and release notes, as of 2026-12-16. Nothing was run. Vendor claims are marked **[vendor]** and third-party aggregator claims **[3rd-party]**._

Companion reports: [03-sql-profiling.md](03-sql-profiling.md) (the metric engine that tests reuse) · [04-sampling.md](04-sampling.md) (the sampler that tests run on) · [05-profiling-purpose-and-internals.md](05-profiling-purpose-and-internals.md) (profiles, masking, retention) · comparison: [../06-datahub-vs-openmetadata.md](../06-datahub-vs-openmetadata.md).

OpenMetadata's data quality (DQ) feature is a complete, self-hosted **test → result → incident → alert → contract** loop. Open-source DataHub, GX Core, Soda Core and dbt tests each cover only part of that loop. Tests are first-class catalogue entities:

- **25 built-in definitions**: 16 column tests and 9 table tests.
- **A no-code SQL "Test Library"** for definitions of your own.

The Python ingestion framework runs them against the warehouse or lake. It reuses the profiler's metric engine and sampler. The Java server stores every result as a time series. A `Failed` result opens one incident per test case automatically, as a governance-workflow Task. Results also drive Slack, Teams, email and webhook alerts and compile into data-contract verdicts. All of this is in the open-source code at this commit.

Three newer capabilities set it apart:

- **Dimensional (group-by) results.**
- **Row-count and percentage failure thresholds.**
- **Failed-row samples** with an inspection query, masked by the table's PII tags.

The limits are just as concrete:

- **ML anomaly detection ("dynamic assertions") is Collate-only.** OSS has the schema flag but no predictor.
- **No built-in freshness test.**
- **No referential-integrity test.**
- **No NoSQL execution.**
- **The DQ lineage overlay is switched off in the OSS UI.**
- **The execution engine is under the Collate Community License, not Apache-2.0.**
- **Execution is strictly sequential.**
- **About a dozen correctness defects are visible in code** (not runtime-verified).

For our POC, OpenMetadata DQ is worth adopting as the open-source DQ system of record. It needs explicit sampling configuration, a custom steward policy, rule-library tests to fill the gaps, and a Collate trial only if adaptive monitoring is a requirement.

## Headline findings

| # | Finding | Evidence |
|---|---|---|
| 1 | **Exactly 25 system test definitions** (16 column, 9 table), each with SQLAlchemy and pandas validators. The exception is `tableDiff`, which is SQL-only. Third-party "40+ test types" claims do not match the code | `seed/*.json` (25 files, counted); `val/{column,table}/{base,sqlalchemy,pandas}/` |
| 2 | **Tests are governed entities**, not files: TestDefinition, TestCase, basic or logical TestSuite, and an extensible DataQualityDimension entity. Results, incident statuses and dimension results are separate time series | `spec/tests/testDefinition.json`, `testCase.json`, `testSuite.json`, `dataQualityDimension.json`, `basic.json` |
| 3 | **Every path ends at one API:** `POST /v1/dataQuality/testCases/testCaseResults/{fqn}`. That covers UI, YAML and CLI, the SDK, dbt, GX and plain REST. The server opens incidents, so external engines get the Incident Manager for free | `ingestion/src/metadata/ingestion/ometa/mixins/tests_mixin.py:63-82`; `svc/jdbi3/TestCaseResultRepository.java:112-125, 293-302` |
| 4 | **The incident lifecycle is implemented in OSS** (New → Ack → Assigned → Resolved). It includes severity, root-cause reasons, time-to-response and time-to-resolution metrics, optional owner auto-assignment and opt-in auto-close on success. It goes beyond its own "Proposed" ADR | `svc/jdbi3/TestCaseResolutionStatusRepository.java:920-1068`; `adr-incident-manager-governance-workflows.md` |
| 5 | **2.x-era features:** dimensional results (top-N groups + "Others", impact score), ABSOLUTE/PERCENTAGE failure thresholds, an `evaluationScope` that records whether the verdict came from a sample, and run duration with structured errors | `spec/tests/basic.json:129-433`; `val/base_test_handler.py:242-412, 764-792` |
| 6 | **Dynamic assertions are not in OSS.** `useDynamicAssertion` is stored, but no OSS Python code reads it, and `get_predicted_value()` returns `None`. Release 2.0.1 hides the control in OSS | `val/base_test_handler.py:1496-1498`; grep of `ingestion/src` (verified); [All Releases](https://docs.open-metadata.org/v2.1.x/releases/all-releases) |
| 7 | **Tests run on the sample when one is configured.** That includes row-count and sum tests. Nothing is extrapolated, and the result says so in `evaluationScope` | `dq/runner/base_test_suite_source.py:133-161`; `spec/tests/basic.json:265-297` |
| 8 | **The DQ-aware lineage API exists in OSS but is hidden in the stock UI**, because `getAlertEnableStatus()` returns `false`. It is reachable through REST and the MCP `root_cause_analysis` tool | `ui/utils/TableClassBase.ts:273-275` (verified); `svc/resources/lineage/LineageResource.java:636-666` |
| 9 | **The engine is under the Collate Community License 1.0.** The DQ runner lives in `ingestion/`. Server and UI are Apache-2.0 | `ingestion/LICENSE`; `ingestion/setup.py:2` (verified) |
| 10 | **Out of the box, only table owners, admins and bots can create tests.** The default Data Steward policy lacks `CreateTests`/`EditTests` | `openmetadata-service/src/main/resources/json/data/policy/DataStewardPolicy.json` |

> **Flagged item:** `ingestion/src/metadata/examples/workflows/test_suite.yaml:30` contains a hard-coded `jwtToken`. It is not reproduced here. Treat it as an example credential: do not copy it into POC configs. Also confirm it is not a token valid for any environment. No other credentials or PII came up in the material reviewed.

---

## 1. What it is: tests as catalogue entities, not scripts

### 1.1 Short history

Native tests have been part of OpenMetadata since 0.9 (March 2022) ([Atlan [3rd-party/competitor]](https://atlan.com/know/openmetadata/data-quality/)). Since then the feature has been rebuilt roughly once a year. **Breaking changes in 1.10, 1.11, 1.13 and 2.0** mean you should pin a version and read the upgrade notes.

| Release | DQ milestone | Source |
|---|---|---|
| 1.3 | Incident Manager | [1.3 release blog](https://open-metadata.org/blog/openmetadata-release-1-3) |
| 1.5 (Aug 2024) | `tableDiff` (data diff) in OSS. Collate 1.5 added anomaly detection, a freshness test and the DQ dashboard | [Collate 1.5 [vendor]](https://www.getcollate.io/blog/announcing-collate-15) |
| 1.8 (Jun 2025) | Data contracts tied to test suites and incidents | [Announcing 1.8](https://open-metadata.org/blog/announcing-openmetadata-1-8) |
| 1.11 (Dec 2025) | DQ-as-Code (SDK `TestRunner`, `DataFrameValidator`) and dimensional tests. **Breaking:** the new `CreateTests` permission | [1.11.0 notes](https://newreleases.io/project/github/open-metadata/OpenMetadata/release/1.11.0-release) |
| 1.12.1 (Feb 2026) | Test Library (UI SQL templates), test import/export, ODCS 3.1, MCP DQ tools | [All Releases](https://docs.open-metadata.org/v2.1.x/releases/all-releases) |
| 2.0 (Aug 2026) | "Data Quality Revamp": Dynamic Sampling by default. GX 0.x dropped | same |
| 2.1 (Nov 2026) | Failure thresholds, dimension entities, run history with errors, grouped incidents | same; [DQ breaking changes](https://docs.open-metadata.org/v2.1.x/deployment/upgrade/breaking-changes/data-quality) |

### 1.2 The data model

| Entity / record | Role | Key fields | Evidence |
|---|---|---|---|
| **TestDefinition** | The test type, or template | `entityType` (TABLE \| COLUMN only), `testPlatforms` (OpenMetadata, GreatExpectations, dbt, Deequ, Soda, Other), `parameterDefinition[]` with cross-parameter `validationRule` (e.g. min ≤ max), `supportedDataTypes`, `supportedServices`, `supportsRowLevelPassedFailed`, `supportsDynamicAssertion`, `enabled`, `sqlExpression` (Jinja2), `validatorClass`, default `dataQualityDimension`. **No `tags` field** | `spec/tests/testDefinition.json:10-245` |
| **TestCase** | A definition bound to a table or column through `entityLink` | `parameterValues[{name,value}]` (all values are strings, cast at run time), `computePassedFailedRowCount`, `autoCloseIncident`, `incidentId`, `failedRowsSample`, `inspectionQuery`, `dimensionColumns`, `topDimensions` (1–50, default 5), `useDynamicAssertion`, `reviewers`, `entityStatus`. `domains`, `dataProducts`, `followers` and `tags` are **inherited from the table** | `spec/tests/testCase.json:10-201` |
| **TestSuite** | A container | **Basic** suite: one per table, created by the backend (`basicEntityReference`; `executable` was deprecated in 1.6.2). **Logical** suite: a user grouping across tables. Also carries `dataContract`, `testCaseResultSummary[]` and `pipelines` | `spec/tests/testSuite.json:8-187` |
| **DataQualityDimension** | An entity (2.1). It replaces the old enum | 7 non-deletable system seeds: Accuracy, Completeness, Consistency, Integrity, SQL, Uniqueness, Validity. Users can add their own (the code comment cites BCBS 239). System definitions may only be re-dimensioned or disabled | `spec/tests/dataQualityDimension.json:5`; `svc/jdbi3/TestDefinitionRepository.java:328-406` |
| **TestCaseResult** (time series) | One run's verdict | `testCaseStatus` (Success/Failed/Aborted/Queued), `result` text, `testResultValue[{name,value,predictedValue}]`, passed/failed rows and percentages, `minBound`/`maxBound` vs `configured*Bound`, `appliedThreshold` snapshot, `duration`, `errorDetails`, `evaluationScope` (sampled? partitioned?), `dimensionResults[]`, `incidentId` | `spec/tests/basic.json:70-297` |
| **TestCaseDimensionResult** (time series) | Per-group verdict | `dimensionKey` (e.g. `region=mumbai`), status, rows, bounds, `impactScore` (0–1), `excludedFromRollUp` | `spec/tests/basic.json:315-433` |
| **TestCaseResolutionStatus** (time series) | Incident history | `stateId` per failure cycle, `Severity1`–`5`, reasons `FalsePositive / MissingData / Duplicates / OutOfBounds / Other`, `metrics` (time to response/resolution) | `spec/tests/testCaseResolutionStatus.json`; `spec/tests/resolved.json:9-21` |
| **TestCaseIncidentGroup** | Open incidents rolled up | `groupBy` table, test definition or owner; worst severity; most actionable status; 7-day trend | `spec/tests/testCaseIncidentGroup.json:9-160` |

The design choice behind this model is the core of OpenMetadata's DQ. A test **is a catalogue entity**. It carries owners, domains and data products, and it inherits tags, versions, followers and reviewers. It is searchable, versioned, permissioned and exportable as CSV. In GX, Soda or dbt, by contrast, a test is a code artefact in a repository. Custom (`CustomMetric`) SQL metrics are a separate concept: they feed the profiler, not tests (`spec/tests/customMetric.json`).

### 1.3 The complete built-in catalogue (25 definitions)

**Common parameters.** These are not repeated per row.

| Parameter | Type | Meaning | Present on |
|---|---|---|---|
| `threshold` | NUMBER | Failures tolerated before the test fails. Default 0 | 22 of 25 definitions. Not on `tableColumnNameToExist` or `tableColumnToMatchSet`. On `tableDiff` it means "diff rows allowed" |
| `thresholdUnit` | ABSOLUTE \| PERCENTAGE | How `threshold` is read | Same 22 definitions, except `tableDiff` (verified by grep) |
| `dimensionFailurePolicy` | OVERALL_ONLY \| ANY_DIMENSION | How dimension results roll up into the overall verdict | All 16 column tests (verified) |
| `minRowsPerDimension` | INT | A smaller group is reported but cannot fail the test | Row-level column tests only |

Example source: `seed/columnValueMaxToBeBetween.json:31-46`; `seed/columnValuesToBeBetween.json:46-54`.

**Legend.**

| Column | Meaning |
|---|---|
| RowPF | `supportsRowLevelPassedFailed`: passed/failed row counts and failed-row samples are possible |
| Dyn | `supportsDynamicAssertion`: in practice this needs Collate (§2.6) |
| Dim | Default dimension |

| # | Definition | Level | Specific parameters (req = required) | What it checks | RowPF | Dyn | Dim |
|---|---|---|---|---|---|---|---|
| 1 | `columnValueMaxToBeBetween` | col | `minValueForMaxInCol`, `maxValueForMaxInCol` | MAX(col) in range. The only seed that also lists `dbt` as a platform | – | ✓ | Accuracy |
| 2 | `columnValueMeanToBeBetween` | col | min/max for mean | AVG(col) in range. Numeric plus ARRAY and SET types | – | ✓ | Accuracy |
| 3 | `columnValueMedianToBeBetween` | col | min/max for median | Median in range | – | ✓ | Accuracy |
| 4 | `columnValueMinToBeBetween` | col | `minValueForMinInCol`, `maxValueForMinInCol` | MIN(col) in range. *Seed quirk:* the validation rule references `minValueForMeanInCol` (copy-paste) | – | ✓ | Accuracy |
| 5 | `columnValueStdDevToBeBetween` | col | min/max for stddev | Standard deviation in range. Note: population stddev, see [03-sql-profiling.md](03-sql-profiling.md) | – | ✓ | Accuracy |
| 6 | `columnValuesSumToBeBetween` | col | `minValueForColSum`, `maxValueForColSum` | SUM(col) in range | – | ✓ | Accuracy |
| 7 | `columnValuesToBeBetween` | col | `minValue`, `maxValue` (either side may be omitted) | Each value in [min, max]. Numeric and date/time types | ✓ | ✓ | Accuracy |
| 8 | `columnValueLengthsToBeBetween` | col | `minLength`, `maxLength` | String or array length in range | ✓ | ✓ | Accuracy |
| 9 | `columnValuesMissingCount` | col | `missingCountValue` (req), `missingValueMatch` (extra "missing" strings, e.g. `N/A`) | Count of null/empty (+ custom) values **equals** N | – | – | Completeness |
| 10 | `columnValuesToBeNotNull` | col | — | No NULLs. Empty strings are not null | ✓ | – | Completeness |
| 11 | `columnValuesToBeUnique` | col | — | All values unique (not ARRAY or JSON) | ✓ | – | Uniqueness |
| 12 | `columnValuesToBeInSet` | col | `allowedValues` (req), `matchEnum` | With `matchEnum=true`, every value must be in the set. **Otherwise it passes if at least one allowed value occurs** | ✓ | – | Validity |
| 13 | `columnValuesToBeNotInSet` | col | `forbiddenValues` (req) | No value is in the forbidden set | ✓ | – | Validity |
| 14 | `columnValuesToMatchRegex` | col | `regex` (req) | Values match the regex. MSSQL and AzureSQL fall back to `LIKE` | ✓ | – | Validity |
| 15 | `columnValuesToNotMatchRegex` | col | `forbiddenRegex` (req) | Values do not match. Falls back to `NOT LIKE` | ✓ | – | Validity |
| 16 | `columnValuesToBeAtExpectedLocation` | col | `locationReferenceType` (CITY \| POSTAL_CODE), lat/long column names, `radius` (m), all required | Lat/long lies within the radius of a named place. **French communes only** (§2.5) | ✗ | – | Accuracy |
| 17 | `tableRowCountToBeBetween` | table | `minValue`, `maxValue` | Row count in range | – | ✓ | Integrity |
| 18 | `tableRowCountToEqual` | table | `value` (req) | Row count == N | – | – | Integrity |
| 19 | `tableRowInsertedCountToBeBetween` | table | `min`, `max`, `columnName` (req), `rangeType` HOUR/DAY/MONTH/YEAR (req), `rangeInterval` (req) | Rows with `col >= now − N units` lie in range. **This is the closest built-in to a freshness or volume monitor** | – | – | Integrity |
| 20 | `tableColumnCountToBeBetween` | table | `minColValue`, `maxColValue` | Number of columns in range | – | – | Integrity |
| 21 | `tableColumnCountToEqual` | table | `columnCount` (req) | Number of columns == N | – | – | Integrity |
| 22 | `tableColumnNameToExist` | table | `columnName` (req) | The column exists | – | – | Integrity |
| 23 | `tableColumnToMatchSet` | table | `columnNames` (req, comma-separated), `ordered` | Columns match a set, unordered by default | – | – | Integrity |
| 24 | `tableCustomSQLQuery` | table | `sqlExpression` (req), `strategy` ROWS \| COUNT, `operator` (`== > >= < <= !=`), `threshold`, `partitionExpression` | ROWS (the default): the returned violating rows are counted. COUNT: the query's single integer is used. Either way, `result <op> threshold` decides the verdict | ✓ | – | SQL |
| 25 | `tableDiff` | table | `table2` FQN (req), `keyColumns`, `table2.keyColumns`, `useColumns`, `where`, `caseSensitiveColumns`, `parallelQueries`, `threshold` | Two tables, possibly on different services, differ by fewer than `threshold` rows. Only on 13 services: Snowflake, BigQuery, Athena, Redshift, Postgres, MySQL, MSSQL, Oracle, Trino, SAP HANA, Databricks, Unity Catalog, AzureSQL | – | – | Consistency |

Sources: one file per row in `seed/`. Three file names differ from the definition name: `columnValuesMissingCountToBeEqual.json`, `columnValuesLengthsToBeBetween.json` and `columnValueToBeAtExpectedLocation.json`.

The catalogue splits cleanly into two halves:

| Half | Tests | Support |
|---|---|---|
| **Row-predicate tests** | between, lengths, sets, null, unique, regex, custom SQL | Passed/failed rows and failed-row samples |
| **Aggregate tests** | max, mean, median, min, stddev, sum, row count | Adaptive bounds (Collate) |

Schema-shape tests (column count, column exists, match set) and volume tests are filed under **Integrity** by default, not Completeness.

**What is not shipped** in the OSS seeds or validators:

- **No freshness test.** A grep over `seed/` and `val/` for "freshness" finds nothing. Collate 1.5 announced a freshness test as a Collate feature ([Collate 1.5 [vendor]](https://www.getcollate.io/blog/announcing-collate-15)).
- **No referential-integrity test** and no cross-column comparison test.
- **No GX, Soda or Deequ definitions.** Those platform values exist only to label results that are pushed in.
- **dbt definitions** are created at dbt ingestion time with `testPlatforms=[dbt]` (`ingestion/src/metadata/ingestion/source/database/dbt/metadata.py:2437-2475`).

---

## 2. How it works end to end

### 2.1 The loop in one picture

```mermaid
flowchart LR
  subgraph Define["Define tests"]
    UI["UI: table DQ tab / Test Library"]
    YAML["YAML + 'metadata test' CLI"]
    SDK["Python SDK TestRunner"]
    API["REST / MCP create_test_case / CSV import"]
    ODCS["ODCS contract import"]
  end
  subgraph Server["OpenMetadata server (Java, Apache-2.0)"]
    ENT[("TestDefinition / TestCase / TestSuite")]
    RES[("data_quality_data_time_series")]
    INC["Incident Task + resolution-status mirror"]
    EVT["ChangeEvent on TestCase"]
    ALR["Observability alerts: Slack, Teams, GChat, Email, Webhook"]
    DC["DataContract result"]
    IDX[("Search indexes: testCase, testCaseResult, incidents")]
    PIPE["IngestionPipeline type TestSuite"]
  end
  subgraph Runner["Ingestion runner (Python, CCL 1.0): Airflow, K8s Job or CLI"]
    SRC["TestSuiteSource: reads table, suite, cases from server"]
    PROC["TestCaseRunner: sampler + validator per test"]
    SINK["metadata-rest sink"]
  end
  WH[("Warehouse / lake")]
  EXT["dbt run_results, GX checkpoint, DataFrameValidator.publish, any engine"]

  Define --> ENT
  PIPE -- "deploy / trigger" --> SRC
  SRC --> PROC
  PROC -- "SQL or pandas on sample/partition" --> WH
  PROC --> SINK
  SINK -- "POST testCaseResults/{fqn}; PUT failedRowsSample, inspectionQuery" --> RES
  EXT -- "POST testCaseResults/{fqn}" --> RES
  RES -- "Failed: getOrCreateIncident" --> INC
  RES -- "Success: drop failed rows; autoClose if opted in" --> INC
  RES -- "syncTestCaseStatus" --> EVT --> ALR
  RES --> IDX
  PIPE -- "suite pipeline completed" --> DC
```

Two properties of this loop explain most of the rest of the report.

First, **the server is the source of truth for what gets tested.** The runner does not crawl the source catalogue. It reads the `Table` (columns, `tableProfilerConfig`, suite) and the suite's test cases from the server. A metadata ingestion must therefore have run first. Even inline YAML tests are created or patched as server entities before they run (`dq/source/test_suite.py:95-119, 185-195`; `dq/processor/test_case_runner.py:147-277`).

Second, **incident and alert behaviour hangs off the result write, not off the engine.** It works the same for results from OpenMetadata's validators, from dbt, from GX, or from a home-grown engine that calls the REST API.

### 2.2 The workflow: source → processor → sink

`TestSuiteWorkflow` is a standard `IngestionWorkflow`. Its steps are fixed: `TestSuiteSource` → `TestCaseRunner` → sink (`ingestion/src/metadata/workflow/data_quality.py:29-59`). The processor class is hard-wired: the YAML `processor.type: orm-test-runner` is only a label.

The source has two branches (`dq/source/test_suite.py:203-328`):

| Branch | When | What it does |
|---|---|---|
| **Table (basic) suite** | `entityFullyQualifiedName` is set | Fetches the table and its suite. If the suite is missing, emits a create-suite request |
| **Logical suite** | No entity FQN | Lists the suite's test cases and groups them by table |

Connections come from YAML `serviceConnections` when that map contains the service. Otherwise the source does a `GET` of the `DatabaseService` (`:121-183`).

Before execution the processor drops some test cases and **reports them as step failures** (`dq/processor/test_case_runner.py:279-301, 368-434`):

- Definitions without the `OpenMetadata` platform, such as dbt or GX.
- Disabled definitions.
- Columns that are missing, **nested (depth > 0, "not supported yet")**, or of an unsupported type.

Release 2.0.8 says tests can now be *attached* to nested fields ([All Releases](https://docs.open-metadata.org/v2.1.x/releases/all-releases)). At this commit the runner still refuses to *execute* them (`:415`).

Scheduled runs are `IngestionPipeline`s of type `TestSuite`. The server deploys them through a pluggable client:

| Client | How it runs |
|---|---|
| Airflow managed APIs | A one-task DAG, `test_suite_task`, run with `mask_secrets=False` |
| Kubernetes | `V1Job` / `V1CronJob` |
| Noop | Nothing |

Sources: `openmetadata-airflow-apis/openmetadata_managed_apis/workflows/ingestion/test_suite.py:38-90`; `svc/clients/pipeline/`. No Argo client exists in OSS.

On-demand runs have two endpoints:

| Run type | Endpoint | Detail |
|---|---|---|
| "Run now" | `POST /v1/services/ingestionPipelines/trigger/{id}` | Runs the whole pipeline |
| A single test case | `POST …/run` | `TestCaseScoper` rewrites the source config to `testCases: [<name>]` |

Sources: `svc/resources/services/ingestionpipelines/IngestionPipelineResource.java:832-881`; `…/run/TestCaseScoper.java`.

### 2.3 Validators: from parameters to a verdict

Each test case is executed by a validator class. The class is resolved by naming convention from `metadata.data_quality.validations.{column|table}.{sqlalchemy|pandas}.{definitionFQN}.{validatorClass}` (`ingestion/src/metadata/utils/importer.py:242-273`; `dq/builders/validator_builder.py:53-114`). A concrete validator combines several parts:

- An engine-agnostic `Base…Validator`, which handles parameters, the verdict and messages.
- An engine mixin: `SQAValidatorMixin` or `PandasValidatorMixin`.
- Optional failed-row mixins.

Example: `columnValuesToBeNotNull` is `FailedSampleValidatorMixin + BaseColumnValuesToBeNotNullValidator + SQAValidatorMixin + SQARowSamplerMixin` (`val/column/sqlalchemy/columnValuesToBeNotNull.py:45-50`).

Validators **reuse the profiler's metric registry**. For example, not-null is `Metrics.nullCount`, which compiles to `coalesce(sum(case when col is null then 1 else 0 end),0)`. The SQA mixin folds the violation count and `count(*)` into **one SELECT** over the sampled dataset (`val/mixins/sqa_validator_mixin.py:152-213`). Tests **re-query the source**; they never read stored profiles (see [05-profiling-purpose-and-internals.md](05-profiling-purpose-and-internals.md) §3.3).

The verdict logic is uniform (`val/base_test_handler.py:639-792, 1385-1463`):

| Test kind | Rule |
|---|---|
| **Row-predicate tests** | Pass when `violations ≤ threshold` (ABSOLUTE) or `violations ≤ threshold% × rows` (PERCENTAGE, Decimal arithmetic). An empty table passes |
| **Aggregate tests** | The threshold widens `[min, max]` instead. The result stores both the configured bound and the effective bound, plus an `appliedThreshold` snapshot that is never re-read later |
| **Row count** | Computed only when `computePassedFailedRowCount` is set or the unit is PERCENTAGE. Passed rows = rows − failed |

**Failed-row samples and the inspection query** are the most user-visible feature. When `computePassedFailedRowCount=true` and the result has failed rows (status Failed, or Success with failures inside the threshold), the SQA mixin does two things:

- It compiles `SELECT * FROM <dataset> WHERE <violation filter>` with literal binds and stores it as `inspectionQuery`.
- It fetches **50 rows** (`FAILED_ROW_SAMPLE_SIZE = 50`, verified) and uploads them as `failedRowsSample`.

Source: `val/mixins/failed_row_sampler_mixin.py:25, 66-83`; `val/mixins/failed_sample_validator_mixin.py:51-88`.

The pandas path keeps 50 rows but sets no inspection query. The global `sampleDataConfig.storeSampleData=false` switch turns failed-row sampling off everywhere (`dq/interface/test_suite_interface.py:118-121`).

**Errors.** Any exception inside a validator becomes an `Aborted` result. It carries `errorDetails`: root driver exception type, message capped at 2,000 characters, stack trace capped at 16,000. **The result is still posted and also counted as a pipeline failure.** That is a deliberate fix: previously a run where nothing executed reported 100% success (`dq/interface/test_suite_interface.py:163-174`; `val/base_test_handler.py:111-154`; `dq/processor/test_case_runner.py:303-333`). Errors that happen *before* the validator runs, such as an import failure or a missing validator for the engine, produce **no result at all** (§4.2).

### 2.4 Engines, sampling and partitioning

| Engine | Used for | Notes |
|---|---|---|
| **SQLAlchemy** (`SQATestSuiteInterface`) | Every database connector by default | Small subclasses for BigQuery (schema translate map), Databricks and Unity Catalog (set catalog), Snowflake. `QueryRunner` is wrapped in a 10-minute SIGALRM timeout (`dq/interface/sqlalchemy/sqa_test_suite_interface.py:48-103`) |
| **pandas** (`PandasTestSuiteInterface`) | Datalake files (S3/GCS/ADLS) and BurstIQ | `dq/interface/pandas/pandas_test_suite_interface.py:46-71` |
| **None** | MongoDB, DynamoDB, Cassandra | They have a NoSQL sampler but no test-suite interface, so they fall back to SQA. DQ is effectively unsupported there (inference) |

Source: `ingestion/src/metadata/utils/service_spec/default.py:19-23`; connector `service_spec.py` files.

Tests read whatever the **sampler** returns: a random-percentage CTE, a ROWS limit, a native `TABLESAMPLE`, a partition-filtered CTE, or the table's `profileQuery`. The settings are resolved in this order: table `tableProfilerConfig` → schema → database → pipeline `profileSampleConfig`. DQ forces `randomizedSample=True` (`dq/runner/base_test_suite_source.py:133-161`; `ingestion/src/metadata/sampler/config.py:36-121`).

**There is no per-test sampling setting.** A row-count or sum test on a sampled table therefore returns a **sample-level number**. The `evaluationScope` says so honestly ("nothing extrapolates it back to the table", `spec/tests/basic.json:265-297`).

Exceptions to sampling:

- **Custom SQL and rule-library tests bypass the sampler** (`BYPASSES_SAMPLER = True`).
- **`tableDiff` uses its own deterministic hash sampling**, so both sides pick the same keys.

The per-dialect sampling mechanics and their defects (native `TABLESAMPLE` on only five dialects, off-by-one, no-op on Teradata) are covered in [04-sampling.md](04-sampling.md) and apply unchanged to DQ.

### 2.5 The special tests

**`tableDiff`** wraps Collate's fork of data-diff (`collate-data-diff>=0.11.19`, `ingestion/setup.py:175-179`). It compares any two tables that OpenMetadata knows about, **including tables on different services**. Key columns come from `keyColumns`, else the primary key, else UNIQUE constraints.

How it runs:

- **Schema first.** A schema diff runs first, and columns with differing types are excluded.
- **Filtering.** `where` is ANDed with the partition predicate.
- **Concurrency.** `parallelQueries` sets the data-diff thread count; the thread pool is twice that.
- **Exact vs early stop.** With `threshold=0` or row counts requested, it computes full stats: updated, exclusive-A/B and per-column diff counts. Otherwise it stops once diffs exceed the threshold.
- **Errors.** Duplicate keys → Aborted. Mismatched key types → **Failed**. Unsupported dialect → Aborted.

Sources: `val/table/sqlalchemy/tableDiff.py:73-146, 268-377, 465-595`; `val/runtime_param_setter/table_diff_params_setter.py:87-232`.

**`tableCustomSQLQuery`** runs user SQL raw, after a sqlparse block-list check (`is_safe_sql_query`, `ingestion/src/metadata/utils/helpers.py:513-546`).

| Strategy | What it does | Memory |
|---|---|---|
| ROWS | `fetchall()` on the violating rows | Holds the full result |
| COUNT | Expects one integer | Avoids the memory cost |

`partitionExpression` **only changes the denominator** used for passed/failed percentages. It does not filter the test query, and it replaces any existing WHERE clause when splicing (`val/table/sqlalchemy/tableCustomSQLQuery.py:58-84, 281-411`).

**`tableRowInsertedCountToBeBetween`** runs `count(*) WHERE col >= DateAdd(now, −N unit)` on the sampled or partitioned dataset (`val/table/sqlalchemy/tableRowInsertedCountToBeBetween.py:34-63`).

**The geo test** checks lat/long against a bundled 50.9 MB `dq/data/fr-cities.json` (verified). Rows stream 1,000 at a time into shapely, and the radius is converted as meters/100,000 degrees. It is meaningful only for France (`val/column/base/columnValuesToBeAtExpectedLocation.py:63-110, 290-320`).

**Dimensional execution** turns any of 15 column tests into a per-group verdict. It applies to every column test except the geo test, which carries the `dimensionFailurePolicy` parameter but has no dimensional code. It runs **one query per dimension column**, in two passes:

1. The top N+1 groups, ranked by impact score.
2. An "Others" aggregate `WHERE dim NOT IN (topN)`.

The roll-up follows `dimensionFailurePolicy`: the default `OVERALL_ONLY`, or `ANY_DIMENSION` with `minRowsPerDimension` (`val/base_test_handler.py:289-542`; `val/mixins/sqa_validator_mixin.py:419-497`; `val/impact_score.py:77-78`). The docs warn that dimensional tests run **5–10× longer** without sampling or partitioning ([Dimensional validation docs](https://docs.open-metadata.org/v1.13.x/how-to-guides/data-quality-observability/quality/dimensional-validation)).

### 2.6 Dynamic assertions: a socket without a plug

OSS carries every *interface* for adaptive bounds:

- `useDynamicAssertion` on TestCase.
- `supportsDynamicAssertion` on nine definitions.
- `predictedValue` on result values.
- Bound getters documented as overridable "for validators that resolve their bounds dynamically".
- A swappable runtime-parameter factory.

Sources: `spec/tests/testCase.json:163-167`; `val/base_test_handler.py:1428-1441, 1496-1498`; `dq/interface/test_suite_interface.py:108-116`.

No OSS Python code reads the flag. Grep of `ingestion/src` finds only sample-data loading (verified). Collate's docs describe the missing half:

- The `anomaly-detection` extra of `collate-ingestion`, which pulls in Prophet, scikit-learn, statsmodels, SciPy and cmdstanpy.
- Learning from profiling history "for example, five weeks".

Source: [Collate: Set Up Anomaly Detection [vendor]](https://docs.getcollate.io/ai-2-0/how-to-guides/data-quality-observability/anomaly-detection/setting-up).

The practical OSS consequence comes from code reading only. A test with `useDynamicAssertion=true` and no static bounds falls back to ±∞ and **always passes**.

### 2.7 Ten ways to define tests, one way to store results

| Path | Who executes | Creates entities | Failed rows | Notes / evidence |
|---|---|---|---|---|
| **UI**: table "Data Quality" tab | OM runner (scheduled pipeline) | yes | yes (SQA) | No code needed. Processor config is empty; the server's test cases are run |
| **Test Library / rule library** (UI or `POST /testDefinitions`) | OM runner, via generic `Column/TableRuleLibrarySqlExpressionValidator` | definition + cases | **no** ([#37594](https://github.com/open-metadata/OpenMetadata/issues/37594)) | Jinja2 `sqlExpression` with `{{ table_name }}`, `{{ column_name }}`, `{{ param }}`. Returned rows = violations. Bypasses the sampler. `ui/components/TestLibrary/TestDefinitionForm/transformTestDefinitionFormData.ts:96-109`; `val/column/base/columnRuleLibrarySqlExpressionValidator.py` |
| **YAML + `metadata test` CLI** | OM runner, locally | inline `processor.config.testCases` are created or patched (`forceUpdate`) | yes | `ingestion/src/metadata/cli/dataquality.py:28-48` |
| **SDK `TestRunner`** | OM runner, in-process | yes (not side-effect-free) | yes | `TestRunner.for_table(fqn).add_tests(...).run()` builds a `TestSuiteWorkflow`. `ingestion/src/metadata/sdk/data_quality/runner.py:44-254`; example `ingestion/src/metadata/sdk/examples/dq_as_code_example.py` |
| **SDK `DataFrameValidator`** | pandas validators on an in-memory DataFrame | only on `publish()` | — | Purely local until published. Suits in-ETL checks. `ingestion/src/metadata/sdk/data_quality/dataframes/` |
| **REST** (`POST /testCases`, `/createMany`) + `POST /testCaseResults/{fqn}` | anyone | yes | via `PUT /failedRowsSample` | The integration path for any external engine. `svc/resources/dqtests/TestCaseResource.java:775-821` |
| **CSV import/export** | — | bulk | — | `TestCaseResource.java:1445-1739` |
| **dbt** (`manifest.json` + `run_results.json`) | dbt | definitions with platform dbt | not automatic ([docs issue #873](https://github.com/open-metadata/docs-om/issues/873)) | success → Success; failures and warnings → Failed; errors → Aborted. HTTP 409 ignored. `dbt/metadata.py:2437-2777` |
| **Great Expectations 1.x** checkpoint action | GX | get-or-create definition and case per expectation | — | No row counts or bounds; naive local timestamp. `ingestion/src/metadata/great_expectations/action.py:82-111, 544-596` |
| **ODCS contract import** / **MCP `create_test_case`** | OM runner | linked test cases | as UI | ODCS quality rules become linked tests since 2.0.6 ([All Releases](https://docs.open-metadata.org/v2.1.x/releases/all-releases)). MCP checks `Create` permission and supports approval holds (`openmetadata-mcp/.../CreateTestCaseTool.java:103-131`) |

**Extending the engine** means picking one of three routes:

1. A **rule-library SQL template**: no code. This is the supported route.
2. **Run elsewhere and POST results** against a custom definition, for example with platform `Other` or `Soda`.
3. **Patch the ingestion package**, adding a validator module at the conventional path. There is no plugin or entry-point registry.

A minimal CLI run, reconstructed from `ingestion/tests/integration/postgres/test_data_quality.py:57-100`:

```yaml
source:
  type: postgres
  serviceName: pg_svc
  sourceConfig:
    config:
      type: TestSuite
      entityFullyQualifiedName: pg_svc.dvdrental.public.customer
      # profileSampleConfig: {...}   # default sampling if the table has none
processor:
  type: orm-test-runner
  config:
    forceUpdate: false
    testCases:
      - name: first_name_in_set
        testDefinitionName: columnValuesToBeInSet
        columnName: first_name                # NOT entityLink: see §4.2 #3
        computePassedFailedRowCount: true
        parameterValues:
          - {name: allowedValues, value: "['Tom', 'Jerry']"}
          - {name: matchEnum, value: "true"}  # otherwise one match is enough
sink: {type: metadata-rest, config: {}}
workflowConfig:
  openMetadataServerConfig: {hostPort: ..., authProvider: openmetadata, securityConfig: {jwtToken: <bot token from secret store>}}
```

### 2.8 Server: storage, APIs and search

| Concern | Implementation | Evidence |
|---|---|---|
| Entities | JSON tables `test_definition`, `test_suite`, `test_case` | `bootstrap/sql/migrations/flyway/com.mysql.cj.jdbc.Driver/v004__create_db_connection_info.sql:39-60` |
| Results | `data_quality_data_time_series`, unique `(entityFQNHash, extension, timestamp)`, extension `testCase.testCaseResult` | `mig/1.1.5/mysql/schemaChanges.sql:57-73`; `svc/jdbi3/TestCaseResultRepository.java:47, 135-141` |
| Dimension results | `test_case_dimension_results_time_series` (1.11) | `mig/1.11.0/mysql/schemaChanges.sql:1-20` |
| Incidents | `test_case_resolution_status_time_series` (1.3), plus denormalised `test_case_incident` (2.1.0) and `test_case_incident_open_interval` (2.1.1), so grouping costs "O(open incidents)" | `mig/2.1.0/mysql/schemaChanges.sql:40-57`; `mig/2.1.1/mysql/schemaChanges.sql:1-22` |
| Failed rows | `entity_extension`, key `testCase.failedRowsSample`. Deleted when a newer result is Success. **Excluded from search documents** | `svc/jdbi3/TestCaseRepository.java:160, 2030-2057`; `svc/search/indexes/TestCaseIndex.java:28` |
| Search | Indexes for test cases, results, suites, incident statuses and contracts. Result docs are denormalised with table, schema, service, domains and certification | `openmetadata-spec/src/main/resources/elasticsearch/indexMapping.json:262-282`; `svc/search/indexes/TestCaseResultIndex.java:69-196` |
| Retention | DataRetention app, `testCaseResultsRetentionPeriod` default **1440 days**, plus orphan clean-up | `spec/entity/applications/configuration/internal/dataRetentionConfiguration.json:35-39` |

The main REST endpoints, all under `/v1/dataQuality`:

| Resource | Endpoints |
|---|---|
| `testDefinitions` | CRUD and restore |
| `testCases` | CRUD, `createMany`, `search/list`, logical-suite bulk add/remove, `{id}/failedRowsSample` (PUT/GET/DELETE), `{id}/inspectionQuery`, CSV import/export |
| `testCases/testCaseResults` | `POST/GET/PATCH/DELETE /{fqn}`, `search/latest` |
| `testCases/testCaseIncidentStatus` | List with filters, `incidentGroups`, `stateId/{id}`, bulk PUT |
| `testSuites` | CRUD for basic and logical suites, **`dataQualityReport`** and its batch variant (search aggregations). `executionSummary` has been deprecated since 2024-10-30 |
| `dimensions` | CRUD and counts |
| `testCases/dimensionResults/{fqn}` | Per-dimension results |

Sources: `svc/resources/dqtests/*.java`. DQ-aware lineage lives at `GET /v1/lineage/getDataQualityLineage`.

### 2.9 Incidents: a governance-workflow Task per failing test

When a **current** result is written, `TestCaseResultRepository` does the following. A back-filled older result is deliberately ignored here, after the race fixed in 2.0.4.

| Result | What happens |
|---|---|
| **Failed** | `getOrCreateIncident` returns the open incident or creates a `Task` (category Incident, name "Incident: \<testCase\>", domains copied). It stamps `incidentId` on the result. **One open incident per test case** |
| **Success** | Deletes the failed-row sample. If `autoCloseIncident: true` (default false), resolves the incident as `governance-bot` |

Sources: `svc/jdbi3/TestCaseResultRepository.java:112-186, 293-302`; `svc/jdbi3/TestCaseResolutionStatusRepository.java:920-1010`.

The lifecycle is defined in the default workflow `TestCaseResolutionTaskWorkflow.json`, with stages `new → ack/assigned → resolved` and `assigneeStrategy: owners-and-assignees`. A stricter `IncidentLifecycleWorkflow.json` has no way back to New. Its rules:

| Rule | Behaviour | Evidence |
|---|---|---|
| Resolution is final | A later failure opens a **new** incident (new `stateId`) | `TestCaseResolutionStatusRepository.java:600-620` |
| Root cause | `FalsePositive / MissingData / Duplicates / OutOfBounds / Other`, plus a comment | `spec/tests/resolved.json` |
| Auto-assign | Only if the bound workflow enables owner auto-assignment | `:970-1010` |
| Severity | Inherited within an incident. Otherwise inferred by a **hard-coded logistic regression** over the asset's Tier, owner, followers and votes, with coefficients "generated using synthetic data". It returns nothing if the asset has no Tier | `svc/util/incidentSeverityClassifier/LogisticRegressionIncidentSeverityClassifier.java:13-105` |
| Response metrics | `timeToResponse` and `timeToResolution`, stored per record and charted by `IncidentTimeChartWidget` | `TestCaseResolutionStatusRepository.java:1040-1068`; `ui/rest/dataQualityDashboardAPI.ts:188-240` |
| Legacy API | Old status POSTs are bridged onto Task transitions | `:560-598, 760-881` |

This is more than the 2026-02-27 ADR asked for. Its "Proposed" use cases UC-1 (auto-close) and UC-2 (auto-assign) are implemented. UC-3 (TTL expiry with reasons `Expired` / `AutoResolved`) is not (`adr-incident-manager-governance-workflows.md:25-53, 208-212`).

It also contradicts a third-party claim that the Incident Manager lacks MTTD/MTTR reporting ([toolsfordata [3rd-party]](https://toolsfordata.com/tools/openmetadata/)). Response and resolution times exist in code, although there is no composite resolution-rate report.

### 2.10 Alerts, contracts, dashboards, permissions, MCP

**Alerts.** DQ alerts are *Observability* event subscriptions.

| Aspect | Options |
|---|---|
| Sources | `testCase` (filters: FQN, domain, owner, table, updater-is-bot), `testSuite`, `dataContract`, `table` |
| Destinations | Webhook, Slack, MS Teams, Google Chat, Email, in-app feed |
| Recipients | Users, teams, admins, owners, followers, assignees, external addresses |

The trigger is the ChangeEvent emitted when `syncTestCaseStatus` patches the latest result onto the TestCase entity (`svc/jdbi3/TestCaseResultRepository.java:330-372`; `openmetadata-service/src/main/resources/json/data/AlertCatalog.json:826-900`; `svc/alerting/matching/AlertsRuleEvaluator.java:274-366`). There is no dedicated "test failed" template; messages use the generic entity-updated and task templates.

**Data contracts.** A contract's `qualityExpectations` is a list of test-case references. On validation the server does three things:

1. Builds a suite named after the contract UUID.
2. Deploys and triggers its pipeline.
3. Compiles schema, semantics, SLA and quality results into a `DataContractResult`. Any failure means `Failed`. `qualityScore` = passed/total × 100, and Aborted counts as failed.

Quality validation is **table-only**. A failed or partial suite run marks the contract run `Aborted` rather than trusting stale results. A daily `DataContractValidationApp` revalidates every contract and materialises contracts inherited from data products. ODCS import/export endpoints exist.

Sources: `svc/jdbi3/DataContractRepository.java:886-1568`; `svc/apps/bundles/dataContracts/DataContractValidationApp.java:38-80`. **No OSS code sets `DataContractResult.incidentId`**: contract failures do not open incidents.

**Dashboards and lineage.** The Data Quality page has three tabs: Summary, Test Cases, Test Suites. The Summary dashboard has widgets for coverage, entity health, test status trends, status by dimension and incident times. It is filterable by data product, tier and certification, and it is built on `dataQualityReport` (`ui/components/DataQuality/ChartWidgets/`; `ui/rest/dataQualityDashboardAPI.ts`).

The server computes **DQ-aware upstream lineage** on demand (`svc/search/elasticsearch/ElasticSearchSearchManager.java:1014-1175`). However, the lineage overlay and the "failing upstream" header badge are switched off in the OSS UI (`ui/utils/TableClassBase.ts:273-275`, verified).

**Permissions and PII.** DQ operations are checked against the table (`CreateTests`, `EditTests`, `ViewTests`) **or** the test case (`Create`, `EditAll`, `EditStatus`).

| Action | Permission needed |
|---|---|
| Read failed rows | `ViewTestCaseFailedRowsSample` |
| Delete failed rows | `DeleteTestCaseFailedRowsSample` |
| Upload failed rows or inspection query | `EditTests` |

Failed rows are **masked by the table's PII column tags** unless the caller is admin, bot or table owner (`svc/security/DefaultAuthorizer.java:268-271`; `svc/jdbi3/TestCaseRepository.java:2227-2248`). Default policies:

| Policy | DQ rights |
|---|---|
| `OrganizationPolicy` | Owners get `All` |
| `QualityBotPolicy` | The DQ bot gets `EditAll` |
| `DataStewardPolicy` | **No** test create or edit |

The masking caveats from [05-profiling-purpose-and-internals.md](05-profiling-purpose-and-internals.md) §5.3 apply here: the exact tag rule, and owners never being masked.

**MCP.** The OSS MCP server exposes:

| Tool | Purpose |
|---|---|
| `get_test_definitions` | List the available test types |
| `create_test_case` | Create a test; checks permission, supports approval holds |
| `root_cause_analysis` | Upstream failing tests plus downstream impact over DQ lineage; separates "failures start here" from "inherited from upstream" |
| `search_metadata` | Covers DQ entities too |

Source: `openmetadata-mcp/src/main/resources/json/data/mcp/tools.json`; `openmetadata-mcp/src/main/java/org/openmetadata/mcp/tools/RootCauseAnalysisTool.java:64-175`.

There are no MCP tools for failed rows or incident transitions.

---

## 3. Why it is great: one open-source loop where others ship fragments

### 3.1 Versus the alternatives

| Capability | **OpenMetadata OSS** | DataHub OSS | GX Core / Soda Core / dbt tests | Observability SaaS (Monte Carlo, Bigeye, DataHub Cloud Observe, Collate) |
|---|---|---|---|---|
| Executes tests natively | ✅ 25 definitions + SQL templates, SQL and pandas | ❌ no assertion evaluator; shows results produced elsewhere ([../05-profiling-purpose-and-internals.md](../05-profiling-purpose-and-internals.md) §3.4) | ✅ that is their job | ✅ |
| Tests as governed catalogue entities (owners, domains, data products, dimensions, versions, CSV) | ✅ | partial (assertions attached to datasets) | ❌ code in a repo | ✅ proprietary |
| Incident lifecycle with severity, root cause and response times | ✅ | ❌ in Core, per OM's own comparison [vendor]; contested by third parties | ❌ | ✅ |
| Alerts to Slack, Teams, email, webhook | ✅ | Cloud only, per OM [vendor] | engine or cloud specific | ✅ |
| Contracts that compile DQ verdicts (ODCS 3.1) | ✅ | contested ([Atlan](https://atlan.com/openmetadata-vs-datahub/) vs [Decube](https://www.decube.io/post/open-source-data-catalog-comparison)) | ❌ | varies |
| Failed-row sample + inspection SQL + PII-tag masking | ✅ (SQA row-level tests) | ❌ | engine output, no catalogue masking | ✅ |
| Group-by (dimensional) verdicts with impact ranking | ✅ (2.x) | ❌ | – | varies |
| Cross-database table diff | ✅ 13 services | ❌ | ❌ | some |
| ML anomaly detection / adaptive thresholds | ❌ (Collate) | ❌ (Cloud) | Soda paid tiers ([modern-datatools [3rd-party]](https://www.modern-datatools.com/compare/monte-carlo-vs-great-expectations-vs-soda)) | ✅ core strength |
| Ingests external results | ✅ dbt, GX, REST | ✅ dbt, GX, Snowflake DMFs, ODCS… ([DataHub docs [vendor]](https://docs.datahub.com/docs/managed-datahub/observe/assertions)) | n/a | ✅ |
| Licence / cost | Server Apache-2.0; **engine CCL 1.0**; self-host ops | Apache-2.0 | Apache-2.0 cores | commercial |

DataHub's own docs put native Freshness, Volume, Custom SQL, Column and Schema assertions, plus anomaly detection, in **DataHub Cloud Observe**. Active querying is limited to Snowflake, Redshift, BigQuery and Databricks ([DataHub Cloud assertions [vendor]](https://docs.datahub.com/docs/managed-datahub/observe/assertions)). OpenMetadata's comparison page makes the same point from the other side: DataHub Core imports dbt and GX results, but "execution and monitoring stay in Cloud" ([OpenMetadata vs DataHub [vendor]](https://open-metadata.org/learning-center/openmetadata-vs-datahub)). Our own code reading of DataHub agrees ([../06-datahub-vs-openmetadata.md](../06-datahub-vs-openmetadata.md) §1).

### 3.2 The differentiators, with evidence

**The loop closes without glue code.** In GX, Soda or dbt, a failing check ends as a log line or a CI failure. Routing it to an owner, tracking acknowledgement, and tying it to a contract or a lineage impact view is integration work. In OpenMetadata, one `POST` of a Failed result opens a Task-backed incident, stamps the incident id on the result, emits the ChangeEvent that fires alerts, and feeds the suite summary that contracts compile (§2.9–2.10). Because this happens at the result write, **dbt or a home-grown engine gets the same incident and alert behaviour as native tests**. For a platform that already runs dbt tests, that is the cheapest upgrade path.

**Tests inherit governance context.** A test case inherits the table's domains, data products, followers and tags. Dashboards and incident lists can therefore be filtered by domain, data product, tier and certification (`ui/rest/dataQualityDashboardAPI.ts`; `svc/resources/dqtests/TestCaseResolutionStatusResource.java:259-267`). DQ dimensions are editable entities, so a regulatory taxonomy such as BCBS 239 can be layered on without forking (`svc/jdbi3/TestDefinitionRepository.java:328-361`). No standalone engine has a place to put this context.

**Failures are explainable, and explanations are access-controlled.** Row-level tests store how many rows failed, which bound was applied after tolerance, whether the verdict came from a sample, 50 example rows, and a SQL statement to fetch the rest. Those rows sit outside the search index and are masked for non-owners by PII tags (§2.3, §2.8). Collate markets exactly this as "failed sample rows plus auto-generated inspection SQL" ([getcollate.io/data-quality [vendor]](https://www.getcollate.io/data-quality)). It is genuinely in OSS, with the defects listed in §4.2.

**The 2.x features attack false positives and blind spots.** Percentage thresholds stop a single bad row in a billion-row table from paging someone. Dimensional results show *which* region or product broke, ranked by impact score, instead of averaging the problem away. `tableDiff` covers migration and replication checks across services, which most engines cannot do. The SQL Test Library turns "write a custom check" into a reusable, parameterised, governed definition.

**Agent-readiness is real but thin.** The MCP `root_cause_analysis` tool gives an LLM agent upstream "failures start here" vs "inherited" reasoning over DQ lineage. That is the only OSS surface for DQ lineage, since the UI overlay is off.

### 3.3 Marketing claims vs verified facts

| Claim | Source | Status after code reading |
|---|---|---|
| "40+ test types" | comparison sites [3rd-party] via [Atlan](https://atlan.com/openmetadata-vs-datahub/) | **False as stated.** 25 system definitions, plus unlimited SQL templates |
| OpenMetadata has an anomaly-detection system that learns variation | [toolsfordata [3rd-party]](https://toolsfordata.com/tools/openmetadata/) | **Collate only.** No predictor in OSS, and the control is hidden in 2.0.1 ([All Releases](https://docs.open-metadata.org/v2.1.x/releases/all-releases)) |
| OSS ships "freshness and volume checks" | [OM vs DataHub [vendor]](https://open-metadata.org/learning-center/openmetadata-vs-datahub) | **Partly true.** Volume via row-count and rows-inserted tests. No freshness *test* definition. Contract SLA freshness exists, derived from profiles ([05](05-profiling-purpose-and-internals.md) §3.4) |
| OSS and Collate "share the same core codebase and feature set" | [Collate comparison [vendor]](https://getcollate.io/comparison) | **True for rule-based DQ.** Extension points (`getAlertEnableStatus`, setter factory, AI bot names) show where Collate plugs in |
| Lineage overlay of DQ results | [Collate DQ page [vendor]](https://www.getcollate.io/data-quality) | **API and MCP in OSS; UI overlay disabled in OSS** |
| Incident Manager lacks MTTD/MTTR | [toolsfordata [3rd-party]](https://toolsfordata.com/tools/openmetadata/) | **Outdated.** Time-to-response and time-to-resolution metrics and a chart widget exist |
| An Apache-licensed open-source platform | general positioning | **Server and UI only.** The DQ engine (`ingestion/`) is CCL 1.0 (verified) |
| "A custom DQ alert in 30 seconds"; "6,100+ tests" | [VRT](https://open-metadata.org/case-study/vrt), [Aspire](https://open-metadata.org/case-study/aspire) case studies [vendor] | Self-reported anecdotes. No independent adoption data was found |

---

## 4. Honest limits

### 4.1 OSS vs Collate (paid)

| Capability | OSS at `156ea637` | Collate | Confidence |
|---|---|---|---|
| 25 rule-based tests, Test Library, DQ-as-Code, CSV import/export | ✅ code | same | high (code) |
| Dimensional tests, failure thresholds, DQ dimension entities | ✅ code | same | high |
| `tableDiff` pass/fail with counts | ✅ code | adds "column and row analysis" ([1.12.1 notes](https://docs.open-metadata.org/v2.1.x/releases/all-releases)) | high / medium |
| Diff failed-row samples | computed but never uploaded (`val/table/sqlalchemy/tableDiff.py:266, 347, 370-373`) | probably consumed (code comment) | inference |
| **Dynamic assertions / anomaly detection** | schema flags only; control hidden | ✅ Prophet-based extra ([Collate docs [vendor]](https://docs.getcollate.io/ai-2-0/how-to-guides/data-quality-observability/anomaly-detection/setting-up)) | high |
| **Freshness test** | ❌ no seed or validator | announced in Collate 1.5 [vendor]. "Timezone-aware freshness tests" in the 1.12.1 notes are not in this clone | medium |
| Incident Manager, grouped incidents, alerts, contracts + ODCS | ✅ code | same | high |
| DQ lineage overlay and failing-upstream badge in the UI | ❌ disabled (`getAlertEnableStatus() = false`) | ✅ | high |
| AI Quality Agent (generates and deploys tests) | ❌ only the bot name `collateaiqualityagentapplicationbot` (`svc/search/SearchIndexUtils.java:76-81`) | ✅ [vendor] | high |
| AskCollate (natural-language DQ, root cause, Slack) | ❌ | ✅ [vendor] | high |
| Leadership KPI dashboards and weekly health reports | DQ Summary dashboard only | ✅ [vendor] | medium |
| Spark engine for DQ | not found for DQ. A Spark `processingEngine` exists for the profiler but OSS ignores it ([03](03-sql-profiling.md) §2) | unverified | low |
| SOC 2, SCIM, SLA, support | ❌ | ✅ [vendor] ([Collate learning center](https://www.getcollate.io/learning-center/is-openmetadata-enterprise-ready)) | high |

The boundary is **AI/ML and presentation polish**. The rule-based engine, the incident workflow and contracts are open. Adaptive monitoring, which is the core value of Monte Carlo-style tools, is not.

### 4.2 Likely defects (code reading; not runtime-verified unless marked)

| # | Defect | Impact | Evidence |
|---|---|---|---|
| 1 | Logical-suite grouping uses `itertools.groupby` **without sorting** by table | The same table is processed several times (new connection and sampler each time). Results are correct but the work is wasted | `dq/source/test_suite.py:297` (code checked) |
| 2 | The sink posts results in a loop **with no per-result try/except** | One 4xx (e.g. a deleted test case) loses the remaining results for that table in that run | `ingestion/src/metadata/ingestion/sink/metadata_rest.py:1156-1167` (code checked) |
| 3 | The bundled example YAML uses `entityLink` in `processor.config.testCases`. The model forbids extra fields | The example fails validation; use `columnName` | `ingestion/src/metadata/examples/workflows/test_suite.yaml:11-20`; `ingestion/src/metadata/config/common.py:28-31` |
| 4 | `tableDiff` passes only when `total_diffs < threshold` | Exactly `threshold` diffs **fail**, while the message says "more than the threshold" | `val/table/sqlalchemy/tableDiff.py:689-702` (code checked) |
| 5 | The inspection query is compiled without a dialect, with literal binds, over the *sample* CTE, and stored without its LIMIT | It may not run in the target dialect. Re-running a random sample returns different rows | `val/mixins/failed_row_sampler_mixin.py:66-83` |
| 6 | A missing validator module (e.g. `tableDiff` on Datalake) fails **outside** the try block | No result is written; only a pipeline step failure. The test's timeline shows nothing | `dq/interface/test_suite_interface.py:145-146`; `dq/processor/test_case_runner.py:335-353` |
| 7 | NoSQL connectors fall back to the SQA test-suite interface | DQ on MongoDB, DynamoDB and Cassandra effectively errors out | connector `service_spec.py` files |
| 8 | `useDynamicAssertion=true` in OSS without static bounds | Bounds of ±∞ mean the test always passes | `val/base_test_handler.py:1395-1411, 1496-1498` |
| 9 | Geo test: French GeoJSON only, crude degree conversion. It also advertises `dimensionFailurePolicy` with no dimensional code | Wrong or misleading results outside France | `val/column/base/columnValuesToBeAtExpectedLocation.py` |
| 10 | Custom SQL ROWS strategy runs `fetchall()`, then re-runs the query for samples. `partitionExpression` replaces the user's WHERE in the denominator query | Memory blow-up on broad queries; skewed percentages | `val/table/sqlalchemy/tableCustomSQLQuery.py:58-84, 281-411` |
| 11 | The 10-minute timeout uses SIGALRM (main thread only). Custom SQL, dimensional and rule-library queries use `session.execute` directly, outside it | Hung warehouse queries in those paths are not cut off | `ingestion/src/metadata/utils/timeout.py:31-86` |
| 12 | Cross-service `tableDiff` fetches service 2's connection through the API | Secrets may come back masked under a non-bot token | `val/runtime_param_setter/table_diff_params_setter.py:111-116, 172-180` |
| 13 | `columnValueMinToBeBetween` validation rule points at `minValueForMeanInCol` | The min ≤ max check across parameters is wrong | `seed/columnValueMinToBeBetween.json` |
| 14 | Contract failures never set `incidentId` | No incident for a failed contract | `svc/jdbi3/DataContractRepository.java` (grep) |
| 15 | Severity inference needs a Tier and uses synthetic-data coefficients. Severity edits need a manual sync to the denormalised incident row | Untiered assets get no severity; grouped views can show stale severity | `LogisticRegressionIncidentSeverityClassifier.java:100-105`; `TestCaseResolutionStatusRepository.java:381-395` |

Public issues confirm the failed-rows area is the weakest:

| Issue | Problem |
|---|---|
| [#35081](https://github.com/open-metadata/OpenMetadata/issues/35081) | Stale sample after a re-run |
| [#34353](https://github.com/open-metadata/OpenMetadata/issues/34353) | Alerts carry the previous run's sample |
| [#37594](https://github.com/open-metadata/OpenMetadata/issues/37594) | Test Library tests never store samples |
| [#38561](https://github.com/open-metadata/OpenMetadata/issues/38561) | A passing custom SQL `== 0` test reports 100% failed rows |

The 2.0.x patch stream also fixed several DQ state bugs ([All Releases](https://docs.open-metadata.org/v2.1.x/releases/all-releases)):

- Runs reporting success when tests never completed (2.0.6).
- A late result auto-resolving a newer incident (2.0.4).
- The lineage DQ check missing failures beyond 100 test cases (2.0.4).

The integration is functional but still maturing.

### 4.3 Performance and cost

| Factor | Behaviour | Consequence |
|---|---|---|
| Concurrency | Tables and test cases run **strictly sequentially**. Only `tableDiff` uses threads (`ingestion/src/metadata/workflow/ingestion.py:158-180`; `dq/processor/test_case_runner.py:139-143`) | Wall-clock time grows linearly with test count. Split large estates into several suites and pipelines |
| Query count | At least one query per test, more with row counts. No query combining with other tests or with the profiler | Warehouse cost scales with test count. Tests duplicate profiler work instead of reading profiles |
| Dimensional tests | One query per dimension column, two passes each | 5–10× runtime per the docs. Use low-cardinality columns and partitioning |
| Sampling | Off unless configured. When on, it is still a full scan on most dialects (generic random filter, see [04](04-sampling.md)) | Configure partitioning, not just sampling, for large fact tables |
| `tableDiff` | data-diff bisection. On failure, a **second diff pass** to sample rows ([#34399](https://github.com/open-metadata/OpenMetadata/issues/34399)). Memory bounded only since 2.0.3 | Budget for two passes. Set `threshold > 0` to allow early stop |
| Custom SQL | ROWS strategy `fetchall()`s, twice on failure | Prefer the COUNT strategy on big tables |
| Write-back | One POST per result, plus PUTs for failed rows and inspection query | Fine for hundreds of tests per run; chatty for tens of thousands |
| Server scale | Denormalised incident tables. The ADR sizes for **500K–1.5M test cases and 10K–75K open incidents** | A design target, not a benchmark |
| Freshness of signals | Batch, pull-based, on a schedule ([Collate learning center [vendor]](https://www.getcollate.io/learning-center/is-openmetadata-enterprise-ready)) | Not a streaming or near-real-time monitor |

No public benchmark of OpenMetadata DQ execution on large tables was found.

---

## 5. Recommendations for our POC

| # | Try | How to configure | What to validate (pass criterion) |
|---|---|---|---|
| 1 | **Baseline loop on 3–5 representative tables** (one large fact, one dimension, one PII table, one Datalake file) | Metadata ingestion first. Then add tests in the UI DQ tab: not-null, unique, in-set with `matchEnum: true`, row count between, a custom SQL. Deploy the TestSuite pipeline (Airflow or K8s) | Results appear with `duration` and `evaluationScope`. A Failed result opens exactly one incident. A re-failure reuses it. Resolve, then re-fail → new incident |
| 2 | **Sampling semantics** | Set `profileSampleConfig` on the large table. Put count, sum and row-count tests on an *unsampled* table or use `partitioning`. Read [04-sampling.md](04-sampling.md) for our dialects | `evaluationScope.sampled` matches expectations. Row-count tests are not silently on a sample. Measure query time and warehouse cost per run |
| 3 | **False-positive control** | `threshold` + `thresholdUnit: PERCENTAGE` on a noisy column. `dimensionColumns` on one low-cardinality column (`topDimensions: 5`) | Per-group results and impact ranking make sense. Runtime vs non-dimensional baseline (docs say 5–10×) |
| 4 | **Failed rows and PII** | `computePassedFailedRowCount: true` on the PII table. Keep `storeSampleData` on for the test only. Tag columns with PII tags | A non-owner sees masked rows; the owner sees raw ones. The `inspectionQuery` runs in our SQL dialect. Samples clear after success. Check the stale-sample issue #35081 |
| 5 | **Fill catalogue gaps with the Test Library** | Templates for referential integrity (orphan FK rows), freshness (`max(updated_at) < now() - interval`), cross-column rules | Templates run on our engines (fixes for strictly typed engines landed in 2.0.11). Expect **no failed-row samples** (#37594) |
| 6 | **Freshness and volume without Collate** | `tableRowInsertedCountToBeBetween` on a load-timestamp column. A contract SLA on the same table, plus `system` profiler metrics where supported ([05](05-profiling-purpose-and-internals.md) §3.4) | Both detect a skipped load within one schedule cycle |
| 7 | **`tableDiff`** for migration or replication checks | `keyColumns` set explicitly, `threshold: 1` if zero tolerance is wanted (defect #4), `parallelQueries: 2–4`, run under a bot token | Counts are correct on a seeded difference. Memory and time are acceptable. Cross-service credentials resolve |
| 8 | **External results** | Ingest dbt `run_results.json`. POST one result from a script to `/testCaseResults/{fqn}` | External failures open incidents and fire alerts like native ones. Check timestamps and timezones for GX |
| 9 | **Alerts and incidents** | Observability alert: source `testCase`, status Failed, filter by domain, destination Teams or Slack webhook. Set `autoCloseIncident: true` on one test. Give assets a Tier | Alert latency and content. Auto-close works. Severity is inferred only for tiered assets |
| 10 | **Data contract** | A contract with `qualityExpectations` on one table, validated on demand and by the daily app | `qualityScore` and status are correct. A failed suite run → contract `Aborted`. Confirm no contract-level incident (defect #14) |
| 11 | **Permissions** | Custom policy granting `CreateTests`/`EditTests` to stewards. Restrict `ViewTestCaseFailedRowsSample` | Stewards can author tests. Consumers cannot see raw failing rows |
| 12 | **MCP** | Connect an agent to the OSS MCP server | `root_cause_analysis` correctly separates root vs inherited failures across a 2–3 hop lineage |
| 13 | **Operational robustness** | One logical suite spanning two tables, interleaved. Delete a test case mid-run | Watch for repeated table processing (defect #1) and lost results (defect #2) |
| 14 | **Collate decision gate** | Only if adaptive thresholds or AI-generated tests are a requirement, run a Collate trial against the same tables | Anomaly detection needs about 5 weeks of history [vendor]. Plan the trial length accordingly |

**Configuration hygiene.** Keep bot JWTs in a secret store. Do not reuse the example token flagged above. Pin the OpenMetadata version for the POC, given the breaking changes in 1.10–2.1. Lower `testCaseResultsRetentionPeriod` if 1440 days exceeds the audit need.

---

## 6. Conclusion

What really sets OpenMetadata's DQ apart is not the test catalogue. Twenty-five rule-based checks are table stakes, and GX or Soda offer more. The distinction is that **a test result is a governed event**. It knows its owner, domain, data product and dimension. It opens and tracks an incident. It fires an alert, rolls into a contract verdict, and can be traced through lineage by an agent. All of that is free to self-host, whoever produced the result. That changes the adoption question from "should we replace dbt or GX?" to "should OpenMetadata be the system of record above them?". For an open-source-only stack the answer is yes, because DataHub OSS has no evaluator or incident workflow to compete with.

The caveat is that OSS gives you *static* quality control, not observability. With no anomaly detection, no freshness test and no stock lineage overlay, OpenMetadata OSS will catch what you thought to test for, and nothing else. The code defects cluster where the feature is newest: failed rows, thresholds, `tableDiff` and logical suites. A POC should therefore treat the incident and contract loop as the asset to evaluate. It should treat the failed-row and diff features as promising but in need of hardening, and it should decide on Collate purely on whether adaptive monitoring is a requirement.

## Method and caveats

- **Method:** read-only code reading of the clone at `156ea637`. There were three parallel passes:
  - the data model and catalogue;
  - the Python execution engine;
  - the server lifecycle (APIs, incidents, alerts, contracts, permissions, MCP).

  A fourth pass covered public docs, release notes, GitHub issues and vendor and third-party pages, retrieved up to 2026-12-16. Some high-risk claims were re-checked by hand and are marked "verified" or "code checked":
  - the ingestion licence;
  - the 25 seed files;
  - the seed parameter counts;
  - the absence of `useDynamicAssertion` readers;
  - the unsorted `groupby`;
  - the sink loop;
  - the `tableDiff` threshold expression;
  - `getAlertEnableStatus`;
  - the GeoJSON size.
- **Not runtime-verified:** nothing was run against a live OpenMetadata server or data source. All defects and performance statements are inferences from code unless they cite a public issue or release note.
- **Line numbers** are at `156ea637` and may drift on other commits. A few server citations are approximate ranges.
- **Collate-only status** is inferred from what is absent in OSS, combined with Collate's own docs. Collate code was not inspected. Collate's public pages are vague about the exact split, and its comparison table uses image checkmarks.
- **Third-party and vendor sources** (Atlan, DataHub, Collate, Monte Carlo, aggregator sites) are commercially interested. Where they conflict with code, the code wins.
- **Version skew:** the clone's build string is `2.0.0-SNAPSHOT`, but it contains 2.1.x migrations. Features from release notes not present in this clone are noted where they matter, for example freshness tests and execution on nested fields.
- **Sensitive data:** one hard-coded `jwtToken` in an example YAML was found and only its location is reported. No other credentials or PII were encountered.
