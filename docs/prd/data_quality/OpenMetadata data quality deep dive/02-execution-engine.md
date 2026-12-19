# OpenMetadata Data Quality: Execution Engine (Python ingestion framework)

Scope: the runtime path of a data-quality run in the local clone of open-metadata/OpenMetadata at commit `156ea637` (2026-12-05). The path runs from the pipeline config, through the SQL or pandas work done against the source, to the results written back to the OpenMetadata server. Every path below is relative to the clone root (`/Users/andrii.fedorenko/development/onedata/poc-datahub/openmetadata`). "Source" citations are `file:line` references into that clone. Nothing was executed. Any behaviour marked *(not verified at runtime)* comes from reading the code only.

Sensitive-data flag: `ingestion/src/metadata/examples/workflows/test_suite.yaml:30` contains a hard-coded `jwtToken` value. I did not copy its contents. No other credentials were opened.

---

## 1. Workflow structure: source → processor → sink, test-case discovery, inline YAML vs server test cases

### Takeaway
`TestSuiteWorkflow` is a normal `IngestionWorkflow` with a fixed pipeline: `TestSuiteSource` → `TestCaseRunner` (processor) → sink (normally `metadata-rest`). The source never crawls the source database's catalog. It reads the Table entity, its executable TestSuite and its TestCases from the OpenMetadata server, and it creates a missing executable suite if needed. Test cases can also be declared inline in the processor config (`processor.config.testCases`). The processor creates or patches these on the server before running them, so even inline tests become server entities.

### Cited Findings
- `TestSuiteWorkflow(IngestionWorkflow)` uses `service_type = ServiceType.TestSuite`. `set_steps()` builds `TestSuiteSource.create(...)` as the source, then `steps = (TestCaseRunner, sink)`. The sink class is imported dynamically from `config.sink.type` — `ingestion/src/metadata/workflow/data_quality.py:29-56`.
- The processor class is hard-wired to `TestCaseRunner.create(...)`. The YAML `processor.type` (`orm-test-runner`) is not used to pick the class — `ingestion/src/metadata/workflow/data_quality.py:58-59`.
- The workflow skips the usual "retrieve service connection" step because logical suites may span several services. Connections are resolved at runtime — `ingestion/src/metadata/workflow/data_quality.py:61-65`. The IngestionPipeline is linked to the TestSuite entity, which is looked up from `entityFullyQualifiedName` — `ingestion/src/metadata/workflow/data_quality.py:67-82`.
- Source config schema `TestSuitePipeline`: `type: TestSuite`, `entityFullyQualifiedName` (for a basic/table suite), `serviceConnections[]` (`{serviceName, serviceConnection}` for logical suites), `profileSampleConfig`, and `testCases[]` (a filter by test-case *name*; null means run all). `additionalProperties: false` — `openmetadata-spec/src/main/resources/json/schema/metadataIngestion/testSuitePipeline.json:30-61`.
- Startup steps in `TestSuiteSource`:
  - It loads any YAML `serviceConnections` into a `serviceName → DatabaseConnection` map — `ingestion/src/metadata/data_quality/source/test_suite.py:88-93`.
  - It calls `metadata.health_check()` — `ingestion/src/metadata/data_quality/source/test_suite.py:200-201`.
- `_iter()` has two branches — `ingestion/src/metadata/data_quality/source/test_suite.py:203-216`:
  - **Table suite.** It fetches the `Table` by `entityFullyQualifiedName` with fields `tableProfilerConfig, testSuite, serviceType` (`:95-119`). It imports the connector's source class to validate the type (it only warns for custom connectors, `:207-211`). Then it calls `_process_table_suite`.
  - **Logical suite.** This branch runs when no entity FQN is given. It fetches the TestSuite by `source.serviceName`, lists its test cases, and groups them by table FQN parsed from each test case's `entityLink`. It yields one `TableAndTests` per table (`:281-328`).
- Connection resolution: the YAML map is used if it contains the service. Otherwise the source does `GET DatabaseService` and uses `service.connection`, then re-validates it to strip null secrets (TODO for issue #21259). PinotDB gets `use_multistage_engine=True` forced on — `ingestion/src/metadata/data_quality/source/test_suite.py:121-183`.
- If the table has no executable suite, the source first yields `TableAndTests(executable_test_suite=CreateTestSuiteRequest(...))` with `basicEntityReference=<table fqn>`. It then yields the table with an empty test-case list — `ingestion/src/metadata/data_quality/source/test_suite.py:235-255,272-279`. The processor forwards the request unchanged (`ingestion/src/metadata/data_quality/processor/test_case_runner.py:118-120`). The sink does `PUT /v1/dataQuality/testSuites/executable` (`ingestion/src/metadata/ingestion/sink/metadata_rest.py:1148-1153`; `ingestion/src/metadata/ingestion/ometa/mixins/tests_mixin.py:278-290`).
- Existing test cases are listed with `list_all_entities(TestCase, fields=[testSuite, entityLink, testDefinition], params={testSuiteId})`. If `sourceConfig.testCases` is set, they are filtered by `t.name in testCases` — `ingestion/src/metadata/data_quality/source/test_suite.py:185-195`.
- Record models — `ingestion/src/metadata/data_quality/api/models.py:30-72`:
  - `TableAndTests` holds the table, service_type, test_cases, executable_test_suite and service_connection.
  - `TestCaseResultResponse` holds testCaseResult, testCase, failedRowsSample, inspectionQuery and validateColumns.
  - `TestCaseResults` holds a list of responses.
  - The inline `TestCaseDefinition` has fields name, displayName, description, testDefinitionName, columnName, parameterValues and computePassedFailedRowCount.
  - `TestSuiteProcessorConfig` has `testCases` and `forceUpdate`.
- Inline YAML tests (`TestCaseRunner.get_test_cases` / `compare_and_create_test_cases`):
  - Names not already on the server are created through `metadata.create_or_update(CreateTestCaseRequest(...))`. The `entityLink` is built from the table FQN plus `columnName`.
  - With `forceUpdate: true`, existing same-name cases are patched through `patch_test_case_definition` (entity link, parameter values, computePassedFailedRowCount).
  - A failure to create a case is logged as a step failure and the run continues.
  - Source: `ingestion/src/metadata/data_quality/processor/test_case_runner.py:147-277`.
- Before execution, the processor drops some test cases:
  - Test cases whose TestDefinition lacks `TestPlatform.OpenMetadata` (for example, dbt or GE definitions) are skipped. So are definitions with `enabled == False` — `ingestion/src/metadata/data_quality/processor/test_case_runner.py:279-301`.
  - Column tests are dropped and reported as step failures if the column is missing, nested (depth > 0, "not supported yet"), or of a dataType outside `supportedDataTypes`. An empty `supportedDataTypes` means "generic" — `ingestion/src/metadata/data_quality/processor/test_case_runner.py:368-434`.
- Per table, the processor overwrites `config.source.serviceConnection` with the resolved connection. It builds a new runner (interface + sampler) per table and runs each test case — `ingestion/src/metadata/data_quality/processor/test_case_runner.py:123-145,436-437`.
- Illustrative inline-test YAML. It is taken from the integration test at `ingestion/tests/integration/postgres/test_data_quality.py:57-100`, which builds the same structure in Python:
  ```yaml
  source:
    type: postgres
    serviceName: my_suite_or_service
    sourceConfig:
      config:
        type: TestSuite
        entityFullyQualifiedName: pg_svc.dvdrental.public.customer
        # profileSampleConfig: {...}      # optional default sampling
        # testCases: [first_name_in_set]  # optional name filter
  processor:
    type: orm-test-runner
    config:
      forceUpdate: false
      testCases:
        - name: first_name_in_set
          testDefinitionName: columnValuesToBeInSet
          columnName: first_name
          computePassedFailedRowCount: true
          parameterValues:
            - {name: allowedValues, value: "['Tom', 'Jerry']"}
  sink: {type: metadata-rest, config: {}}
  workflowConfig: {openMetadataServerConfig: {...}}
  ```

### Inferences
- The server is the source of truth for what gets tested. The ingestion side needs the Table entity, with its `columns`, `tableProfilerConfig` and `testSuite`, to exist already. In practice that means a metadata ingestion must have run before.
- The bundled example `ingestion/src/metadata/examples/workflows/test_suite.yaml:11-20` uses an `entityLink` key inside `processor.config.testCases`. `TestCaseDefinition` is a `ConfigModel` with `extra="forbid"` (`ingestion/src/metadata/config/common.py:28-31`) and has no `entityLink` field, so this example would probably fail validation. It should use `columnName` instead. *(Likely doc/example defect, not verified at runtime.)*
- Possible defect: logical-suite grouping uses `itertools.groupby` on the server-returned list without sorting by table FQN first (`ingestion/src/metadata/data_quality/source/test_suite.py:297`). If test cases for one table are not contiguous, the same table is yielded several times. The connection, sampler and session are then rebuilt each time. Results stay correct but the work is wasted. *(Not verified at runtime.)*
- The pipeline-level `sourceConfig.testCases` filter matches by **name**, not FQN. The server's "run this one test case" feature relies on that (see section 8).

### Gaps
- I did not trace `parse_workflow_config_gracefully` to confirm how it reports the `entityLink` validation error.

---

## 2. Validator architecture

### Takeaway
Each test case runs as a validator class. The class is found dynamically from `metadata.data_quality.validations.<column|table>.<sqlalchemy|pandas>.<testDefinitionFQN>.<validatorClass>`.

- A concrete validator combines several pieces: an engine-agnostic `Base…Validator`, which holds the parameter parsing, verdict and messages; an engine mixin (`SQAValidatorMixin` or `PandasValidatorMixin`); and optionally failed-row-sampling mixins.
- The status is Success, Failed or Aborted. Passed and failed row counts come from violation-count metrics plus a row-count denominator.
- The "inspection query" is the compiled SQL `SELECT * FROM <dataset> WHERE <violation filter>`. It is stored only when the test fails, or passes with some failed rows inside its threshold, and `computePassedFailedRowCount=true`.

### Cited Findings
- **Interface → builder → validator.**
  - `TestSuiteInterface.run_test_case()` gets the runtime-parameter setters. It fetches the TestDefinition and reads its `entityType` (COLUMN or TABLE), then builds a `ValidatorBuilder`.
  - Inside a try block it calls `set_runtime_params()`, then `validator.run_validation()`, then times the run in `duration`. It then calls `validator.result_with_failed_samples(response)`, unless global profiler settings disable `storeSampleData`.
  - Any exception becomes an `Aborted` `TestCaseResult` with `errorDetails`.
  - Source: `ingestion/src/metadata/data_quality/interface/test_suite_interface.py:118-174`.
- **Dynamic import.**
  - `ValidatorBuilder.__init__` calls `import_test_case_class(entity_type, source_type.value, test_definition.fullyQualifiedName, test_definition.validatorClass)` — `ingestion/src/metadata/data_quality/builders/validator_builder.py:53-81`.
  - The module path is `metadata.data_quality.validations.{test_type.lower()}.{runner_type}.{module}.{validator_class}`. The module is the test definition FQN, except for two "rule library" classes mapped in `RULE_LIBRARY_VALIDATOR_MODULE_MAP` — `ingestion/src/metadata/utils/importer.py:242-273`.
  - `SourceType` is `PANDAS="pandas"` or `SQL="sqlalchemy"` — `ingestion/src/metadata/data_quality/builders/validator_builder.py:48-50`.
  - The validator is instantiated with `(runner, test_case, execution_date=now UTC ms)` — `ingestion/src/metadata/data_quality/builders/validator_builder.py:108-114`.
- **Seeded definitions.** The server ships 25 test-definition JSONs. Each has a `validatorClass`, such as `ColumnValuesToBeNotNullValidator`, `TableDiffValidator` or `TableCustomSQLQueryValidator` — `openmetadata-service/src/main/resources/json/data/tests/*.json` (counted with grep).
- **Runtime parameters.**
  - `RuntimeParameterSetterFactory` maps `tableDiff → TableDiffParamsSetter` and `tableCustomSQLQuery → TableCustomSQLQueryParamsSetter`. It maps the rule-library validator classes to `RuleLibrarySqlExpressionParamsSetter`. It always adds `EvaluationScopeParamsSetter` — `ingestion/src/metadata/data_quality/validations/runtime_param_setter/param_setter_factory.py:77-135`.
  - Setters serialise a pydantic model into an extra `TestCaseParameterValue(name=<ModelClassName>, value=<json>)` appended to `test_case.parameterValues` — `ingestion/src/metadata/data_quality/builders/validator_builder.py:93-106`.
  - Validators read the model back with `get_runtime_parameters(SetterModel)` — `ingestion/src/metadata/data_quality/validations/base_test_handler.py:1500-1505`.
- **Parameter parsing.**
  - User parameters are strings in `parameterValues` and are cast through `get_test_case_param_value(params, name, type_, default, pre_processor)` — `ingestion/src/metadata/data_quality/validations/base_test_handler.py:1157-1164` (delegates to `validations/utils.py`).
  - Bounds default to ±inf — `base_test_handler.py:1395-1411`.
  - Set parameters are parsed against the column's SQLAlchemy type in SQA. Pandas keeps them as written — `base_test_handler.py:1413-1426`; `mixins/sqa_validator_mixin.py:82-84`.
- **BaseTestValidator template.**
  - `run_validation()` calls the abstract `_run_validation()`. It then adds evaluation-scope text, `evaluationScope` and `appliedThreshold` to the result. If `dimensionColumns` is set, it also runs dimensional validation (see section 4) — `ingestion/src/metadata/data_quality/validations/base_test_handler.py:242-287`.
  - The class flags are `SAMPLING_STABILITY`, `BYPASSES_SAMPLER` and `THRESHOLD_IS_TOLERANCE` — `base_test_handler.py:203-212`.
- **Status and threshold.**
  - `get_test_case_status(cond)` returns Success or Failed — `base_test_handler.py:1385-1393`.
  - The newer generic tolerance parameters are `threshold` and `thresholdUnit` (ABSOLUTE or PERCENTAGE) — `ingestion/src/metadata/data_quality/validations/thresholds.py:43-46`; `base_test_handler.py:639-710`.
  - `_apply_row_threshold(violations, denominator)` passes when `violations <= threshold` (ABSOLUTE) or `violations <= threshold% × denominator` (PERCENTAGE, Decimal arithmetic; an empty denominator passes) — `base_test_handler.py:764-792`.
  - Statistical tests instead widen min/max bounds by the threshold through `apply_bound_tolerance` — `base_test_handler.py:1428-1463`.
- **Passed and failed rows.**
  - `_needs_row_count()` is true if `computePassedFailedRowCount` is set or the unit is PERCENTAGE — `base_test_handler.py:712-720`.
  - `_run_results_with_row_count` computes only the violation metric when it can. Otherwise it computes the violation metric plus `rowCount` — `base_test_handler.py:722-762`.
  - The SQA override folds both into one `SELECT` — `ingestion/src/metadata/data_quality/validations/mixins/sqa_validator_mixin.py:152-187`.
  - `get_test_case_result_object` fills `passedRows`, `failedRows`, `passedRowsPercentage` and `failedRowsPercentage` only when `row_count` is non-zero and at least one of passed or failed is known. It derives the other side as `row_count - x` — `base_test_handler.py:1166-1226`.
- **Worked example: `columnValuesToBeNotNull`.**
  - The concrete class is `ColumnValuesToBeNotNullValidator(FailedSampleValidatorMixin, BaseColumnValuesToBeNotNullValidator, SQAValidatorMixin, SQARowSamplerMixin)` — `ingestion/src/metadata/data_quality/validations/column/sqlalchemy/columnValuesToBeNotNull.py:45-50`.
  - The base computes `Metrics.nullCount` (plus rowCount when needed). The verdict is `_apply_row_threshold(null_count, total_rows)`, with failed = nulls and passed = total − nulls. `ValueError` or `RuntimeError` produce an Aborted result — `ingestion/src/metadata/data_quality/validations/column/base/columnValuesToBeNotNull.py:43-130`.
  - The metric SQL is `coalesce(sum(case when col is null then 1 else 0 end), 0)` (`ingestion/src/metadata/profiler/metrics/static/null_count.py:62-67`) and `count(*)` (`ingestion/src/metadata/profiler/metrics/static/row_count.py:58-60`). Both are executed through `runner.dispatch_query_select_first(...)`. A None result raises "Your table might be empty" — `mixins/sqa_validator_mixin.py:189-213`.
- **Illustrative SQL.** This is reconstructed from the code, not captured from a run. It shows a Postgres not-null test with `computePassedFailedRowCount` and a 10% PERCENTAGE sample. It combines `get_sample_query`, the `RandomNumFn` Postgres compile (`ingestion/src/metadata/profiler/orm/functions/random_num.py:89-93`) and the metrics above:
  ```sql
  WITH <md5(table)>_rnd AS (
    SELECT customer.*, ABS((RANDOM() * 100)::INTEGER) % 100 AS random FROM public.customer),
  <md5(table)>_sample AS (SELECT * FROM <md5>_rnd WHERE random <= 10)
  SELECT coalesce(sum(CASE WHEN first_name IS NULL THEN 1 ELSE 0 END), 0) AS "nullCount",
         count(*) AS "rowCount"
  FROM <md5>_sample LIMIT 1;
  ```
- **Range tests.** "Between" tests count rows outside `[min,max]` with an OR filter, `expr < min OR expr > max`. Unbounded sides are omitted and 0 is returned if both sides are unbounded — `mixins/sqa_validator_mixin.py:245-265`. Checker-based tests get the total and violation counts from one aggregate, `count(*)` plus `<violations_expr>` — `mixins/sqa_validator_mixin.py:267-293`.
- **Failed-row sample and inspection query.**
  - `FailedSampleValidatorMixin.result_with_failed_samples` runs only if `testCase.computePassedFailedRowCount` is true and the result has failed rows. That means status Failed, or Success with `failedRows > 0` (passed within threshold) — `ingestion/src/metadata/data_quality/validations/mixins/failed_sample_validator_mixin.py:51-88`.
  - `SQARowSamplerMixin._get_failed_rows_sample` builds `runner._select_from_sample(*all_dataset_columns, query_filter_=self.filter())`. It stores `str(query.statement.compile(compile_kwargs={"literal_binds": True}))` as the inspection query and fetches `LIMIT 50` rows (`FAILED_ROW_SAMPLE_SIZE = 50`) — `ingestion/src/metadata/data_quality/validations/mixins/failed_row_sampler_mixin.py:25,66-83`.
  - The not-null filter is `[(column, "eq", None)]` — `column/sqlalchemy/columnValuesToBeNotNull.py:126-130`.
  - Pandas iterates chunks, applies the filter (a `DataFrame.query` string or a mask) and keeps up to 50 rows. It sets no inspection query — `mixins/failed_row_sampler_mixin.py:28-63`.

### Inferences
- The inspection query is compiled without a dialect argument and with `literal_binds`. It is built over the same dataset as the test, which may be the random-sample CTE. The stored query may therefore not be valid SQL in the target dialect, and re-running a random sample gives different rows. The `LIMIT 50` is applied after compiling, so the stored query has no limit. *(Not verified at runtime.)*
- Because the validator is located by module path, a test definition with no module for the engine (for example `tableDiff` on pandas or datalake) fails inside `_get_validator_builder`. That call is outside the try/except in `run_test_case` (`test_suite_interface.py:145-146`). The exception reaches `TestCaseRunner._run_test_case`, which records a step failure and sends **no result** to the server (`test_case_runner.py:335-353`). The same applies to test cases filtered out as "incompatible": they appear in pipeline status but not on the test case's result timeline. *(Inferred from code.)*
- Custom (user-defined) test definitions can only run if a matching Python module exists under `metadata.data_quality.validations`. The OSS engine has no plug-in registry outside that package path, apart from the two rule-library validators.

### Gaps
- I did not read every validator. Uniqueness, regex, median and the rule-library SQL expression validators have their own SQL patterns, which I did not document.

---

## 3. Supported engines and sources; sampling and partitioning

### Takeaway
Two execution engines exist:

- **SQLAlchemy** (`SQATestSuiteInterface`) is the default for every database connector. BigQuery, Snowflake, Databricks and Unity Catalog have small subclasses.
- **pandas** (`PandasTestSuiteInterface`) is used for Datalake files (S3, GCS, ADLS) and for BurstIQ.

NoSQL connectors (MongoDB, DynamoDB, Cassandra) have a NoSQL sampler but no test-suite interface of their own. They fall back to the SQA interface, so DQ tests there are effectively unsupported. Tests do run on samples: the validator's dataset is whatever the sampler returns. That can be a random-percentage or row-count CTE, a partition-filtered CTE, or a user `profileQuery`. Custom SQL and rule-library tests bypass the sampler, and tableDiff uses its own hash-based sampling.

### Cited Findings
- **Interface and sampler selection.** Both come from the connector's `ServiceSpec` (`test_suite_class` and `sampler_class`) through `import_test_suite_class` and `import_sampler_class` — `ingestion/src/metadata/utils/service_spec/service_spec.py:59-63,155-186`; called in `ingestion/src/metadata/data_quality/runner/base_test_suite_source.py:116-132`.
- **Defaults.** `DefaultDatabaseSpec` sets `test_suite_class = SQATestSuiteInterface`, `sampler_class = SQASampler`, `data_diff = BaseTableParameter` — `ingestion/src/metadata/utils/service_spec/default.py:19-23`.
- **Pandas connectors.** Datalake and BurstIQ set `test_suite_class=PandasTestSuiteInterface` — `ingestion/src/metadata/ingestion/source/database/datalake/service_spec.py:14-16`; `ingestion/src/metadata/ingestion/source/database/burstiq/service_spec.py:16-18`.
- **NoSQL connectors.** MongoDB, DynamoDB and Cassandra set `profiler_class=NoSQLProfilerInterface` and `sampler_class=NoSQLSampler` but no `test_suite_class`, so they inherit the SQA default — `ingestion/src/metadata/ingestion/source/database/mongodb/service_spec.py`; `.../dynamodb/service_spec.py:9-10`; `.../cassandra/service_spec.py:9-10`.
- **Connector-specific interfaces.**
  - BigQuery adds a `schema_translate_map` so queries hit `<project>.<dataset>` — `ingestion/src/metadata/data_quality/interface/sqlalchemy/bigquery/test_suite_interface.py:20-33`.
  - Databricks sets the catalog on the session — `.../databricks/test_suite_interface.py:22-28`.
  - Unity Catalog uses the Databricks connection and sets the catalog — `.../unity_catalog/test_suite_interface.py:26-32`.
  - Snowflake is a plain subclass — `.../snowflake/test_suite_interface.py:22-23`.
- **SQA interface.** It creates a session from `get_ssl_connection(service_connection_config)`. Its runner is a `QueryRunner(session, dataset=sampler.get_dataset(), raw_dataset, partition_details, profile_sample_query)` wrapped in `cls_timeout(TEN_MIN)` — `ingestion/src/metadata/data_quality/interface/sqlalchemy/sqa_test_suite_interface.py:48-103`.
- **Pandas interface.** It uses `PandasRunner(dataset=sampler.get_dataset(), raw_dataset=sampler.raw_dataset)` — `ingestion/src/metadata/data_quality/interface/pandas/pandas_test_suite_interface.py:46-71`.
- **Service config copy.** The database (or catalog) of the service config is replaced with the table's database name. BigQuery uses `copy_service_config` — `ingestion/src/metadata/data_quality/runner/base_test_suite_source.py:89-114`.
- **Sampling config resolution for DQ.** `SampleConfig.profileSampleConfig` comes from the pipeline's `sourceConfig.profileSampleConfig` and is passed as the *default*. `get_profile_sample_config` resolves precedence in this order: entity_config (None for DQ), then table `tableProfilerConfig`, then schema profiler config, then database profiler config, then the pipeline default. Sources: `base_test_suite_source.py:133-161`; `ingestion/src/metadata/sampler/config.py:36-102`. Sample query: `tableProfilerConfig.profileQuery` (`sampler/config.py:105-121`). Include/exclude columns and sample-data count are also passed in (`base_test_suite_source.py:150-160`).
- **Partitioning for DQ.** `get_partition_details(entity)` uses `tableProfilerConfig.partitioning` when set. Athena has a validation path. Auto-detection from `tablePartition` is BigQuery-only when the workflow does not expose the setting, which the docstring says applies to test suites — `ingestion/src/metadata/sampler/partition.py:67-118`.
- **How the dataset is built** (`SQASampler.get_dataset`) — `ingestion/src/metadata/sampler/sqlalchemy/sampler.py:292-306`:
  - With a user sample query, the dataset is a CTE over `text(profileQuery)` after a safety check (`:478-487`).
  - Without sampling, it is a partitioned CTE, `SELECT * FROM t WHERE <partition predicate>` (`:489-543`), or the raw table.
  - With sampling, it is `get_sample_query()`. For PERCENTAGE: `_rnd` CTE with `random % 100`, then `WHERE random <= pct`. For ROWS: `LIMIT n`, optionally ordered by random. TABLESAMPLE is supported where `set_tablesample` applies (`:261-290`).
- **Who uses the sampled dataset.** All "standard" validator queries go through `QueryRunner._select_from_sample`, which selects from `self._dataset` (the sample or partition CTE) — `ingestion/src/metadata/profiler/processor/runner.py:205-225,366-375`. `select_first_from_table` and `select_all_from_table` bypass sampling but still honour a user `profile_sample_query` — `runner.py:285-330`.
- **Evaluation scope.** `EvaluationScopeParamsSetter` runs for every test. It records `execution_source`, `profile_sample`, `profile_sample_type`, `sampling_applied` (from `sampler.applies_sampling`), the partition details or compiled predicate, and `sample_query`. These are attached to results (`evaluationScope`) and messages — `ingestion/src/metadata/data_quality/validations/runtime_param_setter/evaluation_scope_params_setter.py:1-94`; `ingestion/src/metadata/sampler/sampler_interface.py:171-183`; `base_test_handler.py:242-249`.
- **Sampler bypass.** `BYPASSES_SAMPLER = True` is set on custom SQL (`ingestion/src/metadata/data_quality/validations/table/base/tableCustomSQLQuery.py:45-46`), which runs `text(sql)` directly on the session (`table/sqlalchemy/tableCustomSQLQuery.py:281-303`).

### Inferences
- Running DQ on MongoDB or DynamoDB probably fails when `SQATestSuiteInterface.create_session()` is given a non-SQLAlchemy connection, which would make every test case error out (no result). I did not find any test-suite interface for NoSQL in OSS. *(Not verified at runtime.)*
- Sampling and partitioning are configured on the **table's profiler config** or the pipeline's `profileSampleConfig`. There is no per-test-case sampling setting. Aggregate tests on a sample, such as row count or sum, give sample-level numbers. The `SAMPLING_STABILITY` flag only changes the message, not the computation (`base_test_handler.py:199-203`).

### Gaps
- I did not inspect `DatalakeSampler` (pandas sampling and chunking) or the `BigQuerySampler` and `SnowflakeSampler` overrides in detail.
- Storage containers (S3 buckets registered as Container entities) do not go through this workflow, because the source only handles `Table`. I did not check whether a container-level DQ path exists elsewhere.

---

## 4. Special tests: tableDiff, tableCustomSQLQuery, tableRowInsertedCountToBeBetween, geo, dimensional

### Takeaway
- **tableDiff** uses Collate's fork of data-diff (`collate-data-diff>=0.11.19`). It compares any two tables in OpenMetadata, which can be on different services. Key columns come from the `keyColumns` parameter, or else from the PK, or else from UNIQUE constraints. It supports `where`, `useColumns`, `caseSensitiveColumns` and `parallelQueries`, plus hash-based sampling.
- **tableCustomSQLQuery** runs user SQL raw, with a ROWS or COUNT strategy and an `operator` against a `threshold`. An optional `partitionExpression` affects only the row-count denominator.
- **tableRowInsertedCountToBeBetween** counts rows where `col >= now - N <unit>`.
- **The geo test** is hard-wired to a bundled French-cities GeoJSON.
- **Dimensional ("group-by") execution** is implemented generically: top-N groups plus "Others", ranked by impact score.

### Cited Findings
- **tableDiff dependency.** `collate-data-diff>=0.11.19` with per-driver extras — `ingestion/setup.py:175-179,239`. Imported as `data_diff` — `ingestion/src/metadata/data_quality/validations/table/sqlalchemy/tableDiff.py:24-28`.
- **tableDiff supported dialects:** Snowflake, BigQuery, Athena, Redshift, Postgres, MySQL, MSSQL, Oracle, Trino, SAP HANA, Databricks, Unity Catalog. Other dialects give Aborted with `UnsupportedDialectError` — `tableDiff.py:73-86,709-720`.
- **tableDiff runtime parameters** (`TableDiffParamsSetter.get_parameters`) — `ingestion/src/metadata/data_quality/validations/runtime_param_setter/table_diff_params_setter.py:87-192`:
  - `table2` is required and is a table FQN in OpenMetadata.
  - Sharded tables are rejected.
  - Service 2 is fetched from the server. The same service can be overridden with `service2Url`.
  - Key columns follow the order above (`:213-232`). Per-table keys are given as `table1.keyColumns` and `table2.keyColumns`.
  - Extra columns come from `useColumns`. Otherwise they are all non-key columns.
  - The where clause is `(where param) AND (partition predicate if partitioning enabled)`.
  - The connection URL is rendered with `hide_password=False` for data-diff — `ingestion/src/metadata/data_quality/validations/runtime_param_setter/base_diff_params_setter.py:154,163-190`.
- **tableDiff execution.** `data_diff.connect_to_table(url, path, keys, thread_count=parallelQueries, extra_columns, case_sensitive, where=<sample clause>)` is called for both tables, then `data_diff.diff_tables(t1, t2, where=..., max_threadpool_size=2*parallelQueries)` — `tableDiff.py:465-526`.
  - A schema diff runs first. Columns with differing types are excluded from comparison — `tableDiff.py:323-341,753-800`.
  - When the threshold is 0, or `computePassedFailedRowCount` is set, it calls `get_stats_dict()` for total, updated, exclusive_A/B, unchanged and per-column diff counts. Otherwise it stops counting once the distinct-key diffs exceed the threshold (`calculate_diffs_with_limit`) — `tableDiff.py:342-377,874-899`.
- **tableDiff sampling.** Sampling uses the table's `tableProfilerConfig.profileSampleConfig`. Both sides get `WHERE substr(md5(concat(keys..., salt)), 1, 8) < <hex nonce>` so the same keys are picked on both tables. SQL Server is only sampled on integer keys — `tableDiff.py:122-146,528-595`.
- **tableDiff errors.** Duplicate keys give Aborted. Mismatching key types give **Failed**. Any other exception gives Aborted — `tableDiff.py:268-308`. Dimensional validation is explicitly not supported (`:310-321`).
- **tableCustomSQLQuery parameters:** `sqlExpression`; `operator` (default `<=`); `threshold` (an int, or a float when `thresholdUnit=PERCENTAGE`); `strategy` (`ROWS` default, or `COUNT`, case-insensitive). PERCENTAGE compares `len_rows*100/table_row_count` with the operator — `ingestion/src/metadata/data_quality/validations/table/base/tableCustomSQLQuery.py:37-155`.
- **tableCustomSQLQuery execution.**
  - SQL is checked by `is_safe_sql_query`, a sqlparse-based block of forbidden statements, functions and clauses (`ingestion/src/metadata/utils/helpers.py:513-546`). It is then run with `session.execute(text(sql))`.
  - COUNT requires a scalar integer (whole Decimals accepted). ROWS does `fetchall()`. Errors roll back the session — `ingestion/src/metadata/data_quality/validations/table/sqlalchemy/tableCustomSQLQuery.py:281-303`.
- **tableCustomSQLQuery row counts.**
  - Passed and failed rows are derived from the operator — `table/base/tableCustomSQLQuery.py:205-280`.
  - The denominator `compute_row_count` behaves in three ways. For PERCENTAGE it is `SELECT count(*) FROM table [WHERE partitionExpression]`. If `partitionExpression` is set, the expression is spliced into the user SQL as the WHERE clause (the existing WHERE is replaced, through sqlparse) and wrapped as `SELECT COUNT(*) FROM (<sql>) AS test_results`. Otherwise it is the catalog-based `TableMetricComputer` row count — `table/sqlalchemy/tableCustomSQLQuery.py:58-84,305-367`.
  - The runtime parameters are only the connection config and table entity — `runtime_param_setter/table_custom_sql_query_params_setter.py:22-31`.
- **tableCustomSQLQuery failed rows.** These are collected only for status Failed with strategy ROWS and `computePassedFailedRowCount`. The query runs again and the result is sliced to 50 rows. `inspectionQuery` is the user's SQL, and `validateColumns=False` is set — `table/sqlalchemy/tableCustomSQLQuery.py:369-411`.
- **tableRowInsertedCountToBeBetween.** It reads `columnName`, `rangeType` (DAY, HOUR, MONTH, YEAR) and `rangeInterval`. It runs `SELECT count(*) FROM <dataset> WHERE col >= DateAdd/DatetimeAdd/TimestampAdd(interval, unit)`, picking the function by column type — `ingestion/src/metadata/data_quality/validations/table/sqlalchemy/tableRowInsertedCountToBeBetween.py:34-63`; `ingestion/src/metadata/utils/sqa_utils.py:132-148`. It reads from the sampled or partitioned dataset through `dispatch_query_select_first`.
- **Geo test (`columnValuesToBeAtExpectedLocation`).**
  - Parameters: `radius`, `longitudeColumnName`, `latitudeColumnName`, `locationReferenceType` (CITY matches `libgeo`, otherwise `codgeo`).
  - Shapes come from the bundled `metadata/data_quality/data/fr-cities.json` (about 50 MB, French communes). The radius is converted to degrees as meters/100000.
  - Rows are streamed from the sample (`yield_from_sample`, 1000 rows per fetch) and checked in Python with shapely.
  - Sources: `ingestion/src/metadata/data_quality/validations/column/base/columnValuesToBeAtExpectedLocation.py:63-110,290-320`; `.../sqlalchemy/columnValuesToBeAtExpectedLocation.py:36-45`; `ingestion/src/metadata/profiler/processor/runner.py:352-364`.
- **Dimensional execution.**
  - TestCase fields `dimensionColumns` and `topDimensions` (`openmetadata-spec/src/main/resources/json/schema/tests/testCase.json:176-190`). Defaults are top 5, max 50 (`ingestion/src/metadata/data_quality/validations/impact_score.py:77-78`).
  - There is one query per dimension column, not a combined GROUP BY — `base_test_handler.py:490-542`.
  - The SQA pattern is two passes: top N+1 groups by impact score, then an "Others" aggregate `WHERE dim NOT IN (topN)` — `mixins/sqa_validator_mixin.py:419-497`.
  - A failing dimension column yields an Aborted dimension row and the other columns continue (`base_test_handler.py:524-541`). Exceptions in the whole dimensional phase are only logged (`:279-285`).
  - Roll-up into the overall status follows `dimensionFailurePolicy` (default `OVERALL_ONLY`) and `minRowsPerDimension` — `base_test_handler.py:289-412`; `thresholds.py:45-62`.

### Inferences
- The geo test is only meaningful for locations in France. Its radius conversion is a crude approximation. *(Surprising behaviour, from code.)*
- tableCustomSQLQuery ROWS strategy calls `fetchall()` on the full result, and fetches it again for the failed-row sample. A broad query can exhaust memory. COUNT strategy avoids this. *(Not verified at runtime.)*
- `partitionExpression` does **not** filter the test query itself. It only changes the denominator used for passed and failed counts. It also replaces any existing WHERE in the user SQL when computing that denominator, which can change the semantics. *(From code.)*
- tableDiff threshold semantics: the status passes only when `total_diffs < threshold` (or both are 0). Exactly `threshold` differences therefore **fail**, while the message says "more than the threshold" — `tableDiff.py:689,700-702`. *(Likely off-by-one or wording inconsistency; not verified at runtime.)*
- tableDiff keeps `self.failed_rows_sample` (`tableDiff.py:266,347,370-373`). However, `TableDiffValidator` does not include `FailedSampleValidatorMixin` and does not override `result_with_failed_samples`, so OSS never uploads tableDiff failed rows. The comment "kept … so showing them takes no second diff" suggests a downstream consumer, probably Collate. *(Inference.)*
- In cross-service tableDiff, service 2's connection comes from `GET DatabaseService` (`table_diff_params_setter.py:111-116`). With a non-bot token, its secrets may come back masked. Only service 1 gets the workflow-resolved connection (`:172-180`). *(Not verified at runtime.)*

### Gaps
- I did not trace data-diff internals (bisection versus joindiff selection) in the fork.
- I did not verify which validators implement `_execute_dimensional_validation` for pandas, beyond the presence of `aggregate_others_pandas` (`mixins/pandas_validator_mixin.py:147-232`).

---

## 5. Dynamic assertions / anomaly detection

### Takeaway
`useDynamicAssertion` exists in the OSS schemas and is persisted by the server. Nine seeded test definitions declare `supportsDynamicAssertion: true`. The OSS Python engine never reads the flag and has no prediction or anomaly model. Only extension hooks exist. The capability is therefore Collate-only in practice; what is missing is the bound-prediction logic itself.

### Cited Findings
- **Schemas.** `useDynamicAssertion` (boolean, default false) appears on `TestCase` — `openmetadata-spec/src/main/resources/json/schema/tests/testCase.json:163-167`. It is also on `createTestCase.json:52` and on the automator action `addTestCaseAction.json:33`. `supportsDynamicAssertion` is on TestDefinition — `openmetadata-spec/src/main/resources/json/schema/tests/testDefinition.json:217`.
- **Seeded definitions with `supportsDynamicAssertion: true`:** columnValueMax/Mean/Median/Min/StdDev, columnValuesLengths/Sum/ToBeBetween, and tableRowCountToBeBetween — `openmetadata-service/src/main/resources/json/data/tests/*.json` (grep).
- **Server side.** The server stores, exports and imports the field — `openmetadata-service/src/main/java/org/openmetadata/service/jdbi3/TestCaseRepository.java:146,2195-2198,2640-2671`.
- **Python side.** A grep over `ingestion/src` finds no reference to `useDynamicAssertion` outside sample-data loading (`ingestion/src/metadata/ingestion/source/database/sample_data.py:2440`).
- **Hooks only:**
  - `get_predicted_value()` returns `None` — `ingestion/src/metadata/data_quality/validations/base_test_handler.py:1496-1498`.
  - `TestResultValue.predictedValue=None` — `mixins/rule_library_threshold_mixin.py:89`.
  - The `get_bounds` docstring says tolerance holds "for validators that resolve their bounds dynamically by overriding those getters" — `base_test_handler.py:1428-1441`.
  - `thresholds.py` docs mention bounds "predicted by dynamic assertion" — `ingestion/src/metadata/data_quality/validations/thresholds.py:25,162-163`.
  - `TestSuiteInterface._set_runtime_params_setter_fact` allows swapping the parameter-setter factory — `interface/test_suite_interface.py:108-116`.

### Inferences
- With `useDynamicAssertion=true` in OSS, the test still runs with its static `minValue`/`maxValue` parameters. When those are absent, the bounds default to ±inf, so the test effectively always passes. *(Inference, not verified at runtime.)*
- Missing in OSS:
  - a model or service that predicts bounds from history (for example from past `TestCaseResult`s or profiler metrics);
  - validator subclasses or overrides of `get_min_bound`/`get_max_bound`/`get_predicted_value` that use those predictions;
  - writing `predictedValue` into results.
- The hook layout (overridable importer path, setter factory, bound getters) suggests Collate injects these through subclassing. That is an inference; I did not see Collate code.

### Gaps
- I could not verify how Collate implements dynamic assertions, because that code is not in this repo.

---

## 6. Concurrency, error handling (Aborted), timeouts, and result write-back

### Takeaway
Execution is single-threaded and sequential: table by table, then test case by test case. tableDiff is the only exception, using data-diff thread pools controlled by `parallelQueries`. Errors inside a validator become an `Aborted` result that **is** sent to the server and is counted as a pipeline failure. Errors before the validator runs, such as import or setup failures, produce no result. QueryRunner methods have a 10-minute SIGALRM timeout, but it only works in the main thread and several query paths bypass it. Results are posted one at a time per test case, with no batching.

### Cited Findings
- **Sequential loop.** `IngestionWorkflow.execute_internal` iterates `source.run()` and pushes each record through the steps in order — `ingestion/src/metadata/workflow/ingestion.py:158-180`. The processor runs test cases in a list comprehension — `ingestion/src/metadata/data_quality/processor/test_case_runner.py:139-143`. A grep finds no ThreadPool or multiprocessing use in `data_quality/`.
- **tableDiff concurrency.** `thread_count=parallelQueries` (default 1, must be an integer ≥1) and `max_threadpool_size=2*parallelQueries` — `tableDiff.py:465-526`.
- **Aborted path in the interface.** Exceptions inside `run_validation` become `TestCaseStatus.Aborted` with the message `Error executing <def> - <err>` — `interface/test_suite_interface.py:163-174`.
  - `errorDetails` records the root driver exception type, the message capped at 2,000 characters, and the stack trace capped at 16,000 characters — `base_test_handler.py:111-154`.
  - Many validators also return Aborted themselves on `ValueError` or `RuntimeError` (for example `column/base/columnValuesToBeNotNull.py:57-66`).
- **Aborted in pipeline status.** `TestCaseRunner._record_if_aborted` marks Aborted results as step failures but still forwards them to the sink. The docstring explains that before this, a run where nothing executed reported 100% success — `test_case_runner.py:303-333`. Exceptions escaping `run_and_handle` become step failures with no result — `test_case_runner.py:342-353`.
- **Timeouts.**
  - `QueryRunner` is wrapped with `cls_timeout(TEN_MIN)` (600 s) — `interface/sqlalchemy/sqa_test_suite_interface.py:92-103`; `ingestion/src/metadata/utils/constants.py:95`.
  - `timeout()` uses `signal.SIGALRM` and is a no-op on Windows or outside the main thread — `ingestion/src/metadata/utils/timeout.py:31-66,70-86`.
  - There is no per-test-case timeout parameter in OSS. *(Grep-based; I saw none.)*
- **Write-back** (`metadata-rest` sink):
  - `TestCaseResults` → `write_test_case_result_list` loops over the results. Each one is sent with `metadata.add_test_case_results(...)`, then the failed-rows sample and inspection query are uploaded — `ingestion/src/metadata/ingestion/sink/metadata_rest.py:1156-1167`.
  - The single-response variant is `write_test_case_results` (`:927-935`).
  - Endpoints (`ingestion/src/metadata/ingestion/ometa/mixins/tests_mixin.py`; routes `ingestion/src/metadata/ingestion/ometa/routes.py:330-336`):
    - `POST /v1/dataQuality/testCases/testCaseResults/{testCaseFQN}` with the `TestCaseResult` JSON (`tests_mixin.py:63-82`);
    - `PUT /v1/dataQuality/testCases/{id}/failedRowsSample[?validate=false]` with `TableData` (`:336-373`);
    - `PUT /v1/dataQuality/testCases/{id}/inspectionQuery` (`:399-410`);
    - `PUT /v1/dataQuality/testSuites/executable` for suite creation (`:278-292`).
  - Failed-rows and inspection uploads are wrapped in try/except, so they are best-effort — `metadata_rest.py:937-962`.
- **Payload.** `TestCaseResult` carries `timestamp`, `testCaseStatus`, `result` (message), `testResultValue[]`, `passedRows/failedRows` and percentages, `minBound/maxBound`, `configuredMin/MaxBound`, `dimensionResults`, `evaluationScope`, `appliedThreshold`, `duration` and `errorDetails` — `base_test_handler.py:1166-1226,242-287`; `interface/test_suite_interface.py:150-153`.
- **Collecting failed samples.** Failed-row sampling is skipped when the global profiler setting `sampleDataConfig.storeSampleData` is false — `interface/test_suite_interface.py:118-121`; `runner/base_test_suite_source.py:174-184`.

### Inferences
- `write_test_case_result_list` has no per-result try/except. If one `add_test_case_results` call raises (for example a 4xx for a deleted test case), the remaining results for that table are probably lost for this run. The generic sink error handling would record one failure. *(Likely defect; not verified at runtime.)*
- Several query paths call `session.execute` directly and so are not covered by the 10-minute timeout: custom SQL, the dimensional queries (`runner.session.execute`), and the rule-library SQL. tableDiff runs in data-diff threads. A slow warehouse query in those paths can hang until a driver or warehouse timeout. Under Airflow, the timeout only works if the task runs the workflow in the main thread. *(Inference.)*
- The `Processor.run` wrapper also counts the `TestCaseResults` record as "scanned" (`ingestion/src/metadata/ingestion/api/step.py:158-172`), in addition to the per-test-case counts. Pipeline-status record counts may therefore not equal the number of test cases. *(Not verified at runtime.)*

### Gaps
- I did not check whether the server endpoint deduplicates results posted twice with the same timestamp. The dbt path tolerates HTTP 409 (see section 7), which suggests the server rejects duplicates.

---

## 7. Other ingestion paths for DQ results (dbt, Great Expectations, SDK, CLI)

### Takeaway
Four other paths exist:

- **dbt metadata ingestion** turns `manifest.json` tests into TestDefinitions (platform `dbt`) and TestCases. It maps `run_results.json` (and `sources.json` freshness) statuses to results.
- **Great Expectations 1.x** has a checkpoint action, `OpenMetadataValidationAction`, that creates definitions and cases on the fly and posts results.
- **The Python SDK** offers `metadata.sdk.data_quality.TestRunner`, which builds and runs a `TestSuiteWorkflow` programmatically. It also offers `DataFrameValidator`, which runs the pandas validators against in-memory DataFrames and can publish the results.
- **The CLI** runs `metadata test` over a workflow YAML.

All four end in the same `POST …/testCaseResults/{fqn}` call. Only the native, SDK and CLI paths run OpenMetadata validators.

### Cited Findings
- **dbt.**
  - Test definitions are created with `testPlatforms=[TestPlatform.dbt]` — `ingestion/src/metadata/ingestion/source/database/dbt/metadata.py:2437-2475`. Test cases come from `create_dbt_test_case` (`:2477-2538`).
  - Status mapping: dbt success statuses → Success; failure statuses, warnings included → Failed; anything else, such as `runtime error` → Aborted — `dbt/metadata.py:2571-2582`.
  - Results are posted with `metadata.add_test_case_results` to the test case FQN built from the primary table plus column plus test name. HTTP 409 is ignored — `dbt/metadata.py:2718-2777`.
  - Multiple `run_results` files are supported, using the latest result per `unique_id` — `dbt/metadata.py:773-790`; `dbt/dbt_service.py:284-303`.
  - The OSS runner skips dbt-platform definitions — `test_case_runner.py:293-295`.
- **Great Expectations.**
  - `OpenMetadataValidationAction(ValidationAction)` targets GX 1.x (`great-expectations~=1.3`). Its fields are `config_file_path`, `database_service_name`, `database_name`, `schema_name`, `table_name` and `expectation_suite_table_config_map` — `ingestion/src/metadata/great_expectations/action.py:82-111`; `ingestion/setup.py:43`.
  - For each expectation result it calls `get_or_create_test_definition` with the expectation type as FQN and `testPlatforms=[GreatExpectations]`, then `get_or_create_test_case`, then `add_test_case_results`. The status comes from `result["success"]` and the timestamp is `datetime.now()` — `action.py:544-596`.
- **SDK TestRunner.**
  - `TestRunner.for_table(fqn).add_tests(...).run()` — `ingestion/src/metadata/sdk/data_quality/runner.py:44-84,195-254`.
  - `run()` builds the config through `WorkflowConfigBuilder.build()`: a TestSuite source with the table FQN and the server-fetched service connection, an `orm-test-runner` processor with inline `testCases` and `forceUpdate`, and a `metadata-rest` sink. It creates `TestSuiteWorkflow` and wraps the processor with `ResultCapturingProcessor` so it can return the `TestCaseResultResponse` list — `ingestion/src/metadata/sdk/data_quality/workflow_config_builder.py:184-248`; `ingestion/src/metadata/sdk/data_quality/result_capturing_processor.py:25-81`.
  - `_raise_if_credentials_unusable` guards against masked connections — `workflow_config_builder.py:138-162`.
  - Typed test classes live in `ingestion/src/metadata/sdk/data_quality/tests/{column_tests,table_tests}.py`. Examples are in `ingestion/src/metadata/sdk/examples/dq_as_code_example.py`.
- **SDK DataFrameValidator.**
  - `DataFrameValidationEngine` resolves the validator class from a registry and runs it with `PandasRunner.from_dataframe(df)` — `ingestion/src/metadata/sdk/data_quality/dataframes/dataframe_validation_engine.py:34-146`.
  - It can load tests from OpenMetadata (`add_openmetadata_test`, `add_openmetadata_table_tests`) — `dataframes/dataframe_validator.py:84-105`.
  - `ValidationResult.publish(table_fqn)` uses `get_or_create_test_case` and `add_test_case_results` — `dataframes/validation_results.py:85-116`.
- **CLI.**
  - `metadata test` is registered in `ingestion/src/metadata/cmd.py:50,65,153`.
  - `run_test(config_path)` loads YAML or JSON, logs a redacted config, calls `TestSuiteWorkflow.create`, then `execute_workflow` — `ingestion/src/metadata/cli/dataquality.py:28-48`.

### Inferences
- The SDK `TestRunner` is not a "local, side-effect-free" runner. It creates or updates the test cases on the server and posts results through the REST sink. Only `DataFrameValidator` without `publish()` is purely local.
- GE results store no row counts or bounds, and the timestamp is local naive `datetime.now()`. DQ dashboards may therefore show less detail and possible timezone skew for GE results. *(Inference.)*

### Gaps
- I did not confirm the exact CLI flag name for the config path (for example `-c` / `--config`) beyond the subparser registration.

---

## 8. Scheduling: TestSuite pipeline type, Airflow/K8s deployment, on-demand runs

### Takeaway
DQ runs are `IngestionPipeline`s of `PipelineType.TestSuite` attached to a TestSuite entity. The server deploys them through a pluggable `PipelineServiceClient`. OSS ships Airflow (the managed-APIs plugin builds a one-task DAG running `TestSuiteWorkflow`), a Kubernetes client (Jobs and CronJobs) and a Noop client. I found no Argo client in OSS. "Run now" calls `POST /v1/services/ingestionPipelines/trigger/{id}`. "Run a single test case" calls `POST …/run`, which re-scopes the source config to `testCases: [<name>]`.

### Cited Findings
- **Airflow DAG.** The managed-APIs plugin registers `PipelineType.TestSuite → build_test_suite_dag` — `openmetadata-airflow-apis/openmetadata_managed_apis/workflows/ingestion/registry.py:47`.
  - The config is built from the IngestionPipeline: `source=build_source(pipeline)`, `processor={type: orm-test-runner, config: {}}`, `sink=metadata-rest`, and `ingestionPipelineFQN` — `openmetadata-airflow-apis/openmetadata_managed_apis/workflows/ingestion/test_suite.py:57-82`.
  - The task callable runs `TestSuiteWorkflow.create(config)` with `mask_secrets=False`, then `execute_workflow` — `.../test_suite.py:38-54`. The DAG task is `test_suite_task` (`:85-90`).
- **Pipeline clients.** The server-side implementations are `AirflowRESTClient`, `K8sPipelineClient` (Kubernetes `V1Job` / `V1CronJob`), `NoopClient` and `MeteredPipelineServiceClient` — `openmetadata-service/src/main/java/org/openmetadata/service/clients/pipeline/{airflow,k8s,noop}/…`. The K8s client imports are at `K8sPipelineClient.java:31-38`. A grep for "argo" matches only config, secrets and log-tail classes, not a pipeline client.
- **On-demand runs.**
  - `POST /trigger/{id}` (`triggerIngestionPipelineRun`) — `openmetadata-service/src/main/java/org/openmetadata/service/resources/services/ingestionpipelines/IngestionPipelineResource.java:832-855`.
  - `POST /run` (`runIngestionPipelineForEntity`) runs "the enabled, deployed pipeline of the given type that owns the linked entity, scoped … a test suite pipeline for a test case" — `IngestionPipelineResource.java:857-881`.
  - For test cases, `TestCasePipelineResolver` picks `PipelineType.TEST_SUITE` pipelines of the test case's suite, and `TestCaseScoper` overrides the source config with `testCases: [testCase.getName()]` — `openmetadata-service/src/main/java/org/openmetadata/service/resources/services/ingestionpipelines/run/TestCasePipelineResolver.java:19-33`; `.../run/TestCaseScoper.java` (whole file).
- **Status reporting.** The workflow's IngestionPipeline service is resolved through the TestSuite FQN, so run status is reported against the suite's pipeline — `ingestion/src/metadata/workflow/data_quality.py:67-82`. Error-doc links for TestSuite init failures are in `ingestion/src/metadata/workflow/workflow_init_error_handler.py:38,48,121`.

### Inferences
- UI-scheduled runs always have an empty processor config. Inline `testCases` only exist for CLI, SDK and hand-written YAML runs. Scheduled runs execute whatever test cases the server holds for the suite, optionally filtered by `sourceConfig.testCases`.
- Since the DQ engine runs inside the ingestion container (Airflow worker or K8s Job), it connects to the source database directly with the service's stored credentials, which are passed unmasked (`mask_secrets=False`). Network reachability from the runner to the warehouse is therefore required.

### Gaps
- I did not read `build_source(ingestion_pipeline)` in the Airflow plugin or the server's workflow-config builder. So I did not verify exactly how `serviceConnections` and `entityFullyQualifiedName` are populated for logical-suite pipelines.
- I did not verify how the K8s client renders a TestSuite pipeline (image, command) or whether a hosted ingestion runner (`IngestionRunnerUnavailableException` in `openmetadata-spec/.../sdk/exception/`) applies to OSS.
