# OpenMetadata Data Quality: data model and built-in test catalogue

Source: local clone `openmetadata/` at commit `156ea637` (2026-12-05). The build version is `2.0.0-SNAPSHOT` ([pom.xml:29](pom.xml); [openmetadata-service/pom.xml:8](openmetadata-service/pom.xml)). All paths below are relative to the clone root. Every citation is a file and line read at that commit. Path abbreviations:
- `SPEC/` = `openmetadata-spec/src/main/resources/json/schema/`
- `SEED/` = `openmetadata-service/src/main/resources/json/data/tests/` (seed JSON for the built-in test definitions)
- `VAL/` = `ingestion/src/metadata/data_quality/validations/`

No credentials, secrets or PII came up in any file read.

## Entities and their fields (TestDefinition, TestCase, TestSuite, results, incidents, dimensions)

### Takeaway
OpenMetadata DQ is built from four first-class entities plus two time series:
- **TestDefinition**: the test type or template.
- **TestCase**: a definition bound to a table or column through an `entityLink`, with parameter values.
- **TestSuite**: either *basic*, the per-table suite that owns tests, or *logical*, a user grouping.
- **DataQualityDimension**: now its own entity, no longer just an enum.
- **TestCaseResult** time series: each result can also carry per-group `dimensionResults`.
- **TestCaseResolutionStatus** time series: the incident lifecycle New → Ack → Assigned → Resolved.

### Cited Findings

**TestDefinition** (`SPEC/tests/testDefinition.json`)
- Test platforms are an enum: `OpenMetadata, GreatExpectations, dbt, Deequ, Soda, Other`. — [SPEC/tests/testDefinition.json:L10-22](openmetadata-spec/src/main/resources/json/schema/tests/testDefinition.json)
- The parameter data-type enum `testDataType` has these values: `NUMBER, INT, FLOAT, DOUBLE, DECIMAL, TIMESTAMP, TIME, DATE, DATETIME, ARRAY, MAP, SET, STRING, BOOLEAN`. — [SPEC/tests/testDefinition.json:L23-43](openmetadata-spec/src/main/resources/json/schema/tests/testDefinition.json)
- `entityType` is an enum with only `TABLE` and `COLUMN`. — [SPEC/tests/testDefinition.json:L44-52](openmetadata-spec/src/main/resources/json/schema/tests/testDefinition.json)
- **TestCaseParameter** (`testCaseParameterDefinition`, Java type `TestCaseParameter`) has these fields: `name`, `displayName`, `dataType`, `description`, `required` (default false), `optionValues` (array), and `validationRule`. A `validationRule` is a `{parameterField, rule}` pair, where `rule` is one of `EQUALS, NOT_EQUALS, GREATER_THAN_OR_EQUALS, LESS_THAN_OR_EQUALS`. This is how min ≤ max is enforced across parameters. — [SPEC/tests/testDefinition.json:L53-107](openmetadata-spec/src/main/resources/json/schema/tests/testDefinition.json)
- The legacy enum `dataQualityDimensions` has the values `Completeness, Accuracy, Consistency, Validity, Uniqueness, Integrity, SQL, NoDimension`. Its schema text says it is "Kept for backwards compatibility only: a dimension is an entity now… custom ones included". — [SPEC/tests/testDefinition.json:L108-122](openmetadata-spec/src/main/resources/json/schema/tests/testDefinition.json)
- Property list:
  - Identity and description: `id`, `name` (testCaseEntityName), `displayName`, `fullyQualifiedName`, `description`.
  - What it applies to: `entityType`, `testPlatforms[]`, `supportedDataTypes[]` (refs table dataType; empty means all types are supported), `parameterDefinition[]`.
  - `dataQualityDimension` is an entityName string, the default dimension for its test cases.
  - Governance: `owners`, `provider` (system/user), `domains`.
  - `supportsRowLevelPassedFailed` (default false), `supportsDynamicAssertion` (default false), `enabled` (default true).
  - `supportedServices[]`: empty means all services.
  - `sqlExpression`: a Jinja2 template using `{{ table_name }}`, `{{ column_name }}` (COLUMN only) and `{{ paramName }}`. It applies only when the platform is OpenMetadata.
  - `validatorClass`.
  - Required fields are `name` and `testPlatforms`. — [SPEC/tests/testDefinition.json:L124-245](openmetadata-spec/src/main/resources/json/schema/tests/testDefinition.json)
- TestDefinition has **no `tags` field**. Governance on definitions is limited to owners, domains and provider. — [SPEC/tests/testDefinition.json:L124-245](openmetadata-spec/src/main/resources/json/schema/tests/testDefinition.json)

**TestCase** (`SPEC/tests/testCase.json`)
- A parameter value (`testCaseParameterValue`) is a `{name, value}` pair. `value` is always a string that is "convert[ed] during the runtime". — [SPEC/tests/testCase.json:L10-24](openmetadata-spec/src/main/resources/json/schema/tests/testCase.json)
- Core fields:
  - `testDefinition` (ref), `entityLink` (the tested table or column), `entityFQN`.
  - `testSuite` is the basic suite. `testSuites[]` holds both basic and logical suites.
  - `parameterValues[]`.
  - `dataQualityDimension` is an *entityReference*. It defaults to the definition's dimension.
  - `testCaseResult` holds the latest result. `testCaseStatus` is also stored. — [SPEC/tests/testCase.json:L47-86](openmetadata-spec/src/main/resources/json/schema/tests/testCase.json)
- Other fields:
  - `owners`.
  - `computePassedFailedRowCount` (default false). — [L125-129](openmetadata-spec/src/main/resources/json/schema/tests/testCase.json)
  - `autoCloseIncident` (default false): resolves an open incident on the next success. — [L130-134](openmetadata-spec/src/main/resources/json/schema/tests/testCase.json)
  - `incidentId` is the stateId of the ongoing incident. `incidentStatus` inlines the latest TestCaseResolutionStatus. — [L135-142](openmetadata-spec/src/main/resources/json/schema/tests/testCase.json)
  - `failedRowsSample` (table data) and `inspectionQuery` (SQL to fetch the failed rows). — [L143-150](openmetadata-spec/src/main/resources/json/schema/tests/testCase.json)
- `domains`, `dataProducts` and `followers` are all inherited from the table when not set. `useDynamicAssertion` defaults to false. `tags` "is an inherited field from the parent entity and is not set directly on the test case". — [SPEC/tests/testCase.json:L151-175](openmetadata-spec/src/main/resources/json/schema/tests/testCase.json)
- Dimensional testing fields:
  - `dimensionColumns[]`: "the test will be executed both overall and grouped by these columns".
  - `topDimensions`: integer from 1 to 50, default 5. Values outside the top N are grouped as "Others".
  - Also present: `entityStatus` and `reviewers`. — [SPEC/tests/testCase.json:L176-199](openmetadata-spec/src/main/resources/json/schema/tests/testCase.json)
- Required fields: `name, testDefinition, entityLink, testSuite`. — [SPEC/tests/testCase.json:L201](openmetadata-spec/src/main/resources/json/schema/tests/testCase.json)
- The create API (`CreateTestCase`) requires only `name, testDefinition, entityLink`; the server assigns the basic suite. Its properties include `computePassedFailedRowCount`, `useDynamicAssertion`, `tags`, `dimensionColumns`, `topDimensions` and `reviewers`. — [SPEC/api/tests/createTestCase.json](openmetadata-spec/src/main/resources/json/schema/api/tests/createTestCase.json) (I read the property list programmatically, not line by line.)

**TestSuite** (`SPEC/tests/testSuite.json`)
- TestSuite implements `ServiceEntityInterface`, with a mock `connection` (config null) and `serviceType` enum `["TestSuite"]`. Its `pipelines` field refers to ingestion pipelines that run the tests. — [SPEC/tests/testSuite.json:L8-92](openmetadata-spec/src/main/resources/json/schema/tests/testSuite.json)
- **Basic vs logical suites**:
  - `basic` (default false) means "the parent suite of a test and linked to an entity. Set on the backend".
  - `executable` is "DEPRECATED in 1.6.2: Use 'basic'".
  - `basicEntityReference` points at the entity the suite runs against. `executableEntityReference` is deprecated in 1.6.2. — [SPEC/tests/testSuite.json:L127-145](openmetadata-spec/src/main/resources/json/schema/tests/testSuite.json)
  - Logical suites are suites with `basic=false`. Test cases are attached to them with `CreateLogicalTestCases {testSuiteId, testCaseIds}`. — [SPEC/api/tests/createLogicalTestCases.json](openmetadata-spec/src/main/resources/json/schema/api/tests/createLogicalTestCases.json)
- `dataContract` is a reference to the data contract the suite belongs to. `summary` is a testSummary, and `testCaseResultSummary[]` holds `{testCaseName, status, timestamp}` entries. — [SPEC/tests/testSuite.json:L146-161](openmetadata-spec/src/main/resources/json/schema/tests/testSuite.json)
- `domains`, `tags` (inherited if native), `inherited`, `ingestionRunner` and `reviewers` are also present. — [SPEC/tests/testSuite.json:L162-187](openmetadata-spec/src/main/resources/json/schema/tests/testSuite.json)
- `testSummary` and `columnTestSummaryDefinition` count `success / failed / aborted / queued / total`. The column variant is broken down per `entityLink`. — [SPEC/tests/basic.json:L7-69](openmetadata-spec/src/main/resources/json/schema/tests/basic.json)

**DataQualityDimension** (new entity, `SPEC/tests/dataQualityDimension.json`)
- "Test definitions and test cases reference a dimension by relationship, so renaming or recolouring one updates it everywhere. OpenMetadata ships a set of system dimensions that cannot be edited or deleted; users… can create their own." — [SPEC/tests/dataQualityDimension.json:L5](openmetadata-spec/src/main/resources/json/schema/tests/dataQualityDimension.json)
- Fields: `name, displayName, fqn, description, style (colour), provider, owners, version…`. Only `name` is required. — [SPEC/tests/dataQualityDimension.json:L9-72](openmetadata-spec/src/main/resources/json/schema/tests/dataQualityDimension.json)
- The create API also accepts `domains`. — [SPEC/api/tests/createDataQualityDimension.json](openmetadata-spec/src/main/resources/json/schema/api/tests/createDataQualityDimension.json)
- There are seven system dimension seeds: `Accuracy, Completeness, Consistency, Integrity, SQL, Uniqueness, Validity`, all with provider=system. Examples of their descriptions:
  - Completeness: "Expected values are present — no unexpected nulls or missing rows".
  - Integrity: "Relationships between tables and keys hold as declared".
  - SQL: "Custom SQL assertions that do not fit another dimension". — [openmetadata-service/src/main/resources/json/data/dataQualityDimension/*.json](openmetadata-service/src/main/resources/json/data/dataQualityDimension/)
- The server rejects a dimension name that matches no dimension entity. `NoDimension` is the "unset" marker and has no entity of its own. — [openmetadata-service/src/main/java/org/openmetadata/service/jdbi3/TestDefinitionRepository.java:L131-132, L160-170](openmetadata-service/src/main/java/org/openmetadata/service/jdbi3/TestDefinitionRepository.java)

**TestCaseResolutionStatus (incidents)** (`SPEC/tests/testCaseResolutionStatus.json`)
- Status types are `New, Ack, Assigned, Resolved`. Severities run `Severity1`…`Severity5`. — [SPEC/tests/testCaseResolutionStatus.json:L10-34](openmetadata-spec/src/main/resources/json/schema/tests/testCaseResolutionStatus.json)
- Fields:
  - `stateId` is shared across one failure cycle new→…→resolved.
  - `testCaseResolutionStatusDetails` is either Assigned (`assignee`) or Resolved (`testCaseFailureReason`, `testCaseFailureComment`, `assignee`, `resolvedBy`).
  - Also `severity`, `failureSummary` (denormalised from the failing result), `metrics[{name,value}]` and `testCaseReference`.
  - It is a time series (`EntityTimeSeriesInterface`). — [SPEC/tests/testCaseResolutionStatus.json:L7, L50-105](openmetadata-spec/src/main/resources/json/schema/tests/testCaseResolutionStatus.json)
- Failure reasons are `FalsePositive, MissingData, Duplicates, OutOfBounds, Other`. — [SPEC/tests/resolved.json:L9-21](openmetadata-spec/src/main/resources/json/schema/tests/resolved.json); [SPEC/tests/assigned.json:L8-14](openmetadata-spec/src/main/resources/json/schema/tests/assigned.json)
- **TestCaseIncidentGroup** is an aggregate view over open incidents.
  - `groupBy` is one of `table | testDefinition | owner`.
  - Per group it reports `incidentCount`, the worst `severity`, the most actionable `status`, `statusCounts`, assignees, `firstSeen` and `lastSeen`.
  - It includes a 9-point 7-day `trend` with `trendDirection` (Rising/Falling/Steady), plus capped lists of `tables` and `testDefinitions`. — [SPEC/tests/testCaseIncidentGroup.json:L9-160](openmetadata-spec/src/main/resources/json/schema/tests/testCaseIncidentGroup.json)

**CustomMetric** (related; used by the profiler, not by tests)
- Fields are `name`, `columnName` and `expression`. The expression is SQL that returns one number. — [SPEC/tests/customMetric.json:L8-43](openmetadata-spec/src/main/resources/json/schema/tests/customMetric.json)

**Data products and data contracts**
- A TestCase has `dataProducts`, inherited from the table. — [SPEC/tests/testCase.json:L155-158](openmetadata-spec/src/main/resources/json/schema/tests/testCase.json)
- A DataContract has these quality-related fields:
  - `testSuite`: a reference to the suite holding the contract's tests.
  - `qualityExpectations`: an array of entityReferences, i.e. test cases (the schema does not say what type they refer to).
  - `odcsQualityRules`: ODCS rules kept for import/export round-trip. — [SPEC/entity/data/dataContract.json:L293-296, L331-346](openmetadata-spec/src/main/resources/json/schema/entity/data/dataContract.json)
- The contract result has a `qualityValidation` with `passed, failed, total, qualityScore`. — [SPEC/entity/datacontract/dataContractResult.json:L40-42](openmetadata-spec/src/main/resources/json/schema/entity/datacontract/dataContractResult.json); [SPEC/entity/datacontract/qualityValidation.json](openmetadata-spec/src/main/resources/json/schema/entity/datacontract/qualityValidation.json)

### Inferences
- Tags on test cases and suites are *inherited* from the tested asset rather than set directly. Owners, domains and data products are settable, but default to the table's values.
- `dataQualityDimension` is now an entity reference on TestCase and an entity name on TestDefinition. That shape lets users add their own dimensions, such as a BCBS 239 taxonomy mentioned in a repository comment, without a schema change.
- A logical suite is the hook for "data contract" style groupings. A contract owns its own suite through `TestSuite.dataContract` and `DataContract.testSuite`.

### Gaps
- I did not read the full `createTestSuite.json` or `createTestCaseResolutionStatus.json` line by line, only their property lists.
- I did not confirm what entity type `qualityExpectations` refers to; the schema only says entityReference.
- I did not read the data contract `semanticsRule` or SLA freshness definitions in detail.

## Complete inventory of built-in test definitions

### Takeaway
At this commit the server seeds **exactly 25 system test definitions**: 16 column-level and 9 table-level. There is no built-in freshness test, no referential-integrity test, and no "row inserted" test outside `tableRowInsertedCountToBeBetween`. Almost every definition carries the new `threshold` / `thresholdUnit` failure-tolerance parameters. All 16 column tests except `columnValuesToBeAtExpectedLocation` carry `dimensionFailurePolicy`.

### Cited Findings

The `SEED/` directory holds 25 `*.json` files, one definition each. Each file's `name`, `entityType`, `parameterDefinition`, `supportedDataTypes`, `supportsRowLevelPassedFailed`, `supportsDynamicAssertion`, `dataQualityDimension`, `supportedServices` and `validatorClass` were read with a JSON parser, and line numbers were taken from the file. All 25 are `provider: system` and `enabled: true`.

**Common parameters.** Rather than repeat them in every row, these are summarised here:
- **`threshold`** (NUMBER, optional): "Number of failures tolerated before the test is marked as failed… absolute count or… percentage depending on `thresholdUnit` (defaults to 0)".
- **`thresholdUnit`** (STRING, optional, `ABSOLUTE|PERCENTAGE`).
  - Both are present on every definition **except** `tableColumnNameToExist`, `tableColumnToMatchSet` and `tableDiff`.
  - `tableDiff` has only `threshold`, meaning "diff rows allowed".
  - In `tableCustomSQLQuery`, `threshold` is the comparison target for `operator`. Example: [SEED/columnValueMaxToBeBetween.json:L31-45](openmetadata-service/src/main/resources/json/data/tests/columnValueMaxToBeBetween.json)
- **`dimensionFailurePolicy`** (STRING, optional, `OVERALL_ONLY|ANY_DIMENSION`): sets how dimensional results roll up into the overall status. It is present on all 16 column tests and on no table test. — e.g. [SEED/columnValueMaxToBeBetween.json:L46](openmetadata-service/src/main/resources/json/data/tests/columnValueMaxToBeBetween.json)
- **`minRowsPerDimension`** (INT, optional): applies under `ANY_DIMENSION` with a PERCENTAGE threshold. A dimension with fewer rows is still reported but does not fail the test. It is present only on the row-level column tests: between, lengths, in-set, not-in-set, not-null, unique, regex, not-regex. — e.g. [SEED/columnValuesToBeBetween.json:L54](openmetadata-service/src/main/resources/json/data/tests/columnValuesToBeBetween.json)

Legend for the tables:
- **RowPF**: `supportsRowLevelPassedFailed`. This decides whether `computePassedFailedRowCount` and passed/failed rows apply.
- **Dyn**: `supportsDynamicAssertion`.
- **Dim**: default dimension.
- A "–" means the key is absent, which defaults to false.

#### Column-level (entityType COLUMN) — 16

| # | name (file) | Specific parameters (type, required) | What it checks | Supported data types | RowPF | Dyn | Dim |
|---|---|---|---|---|---|---|---|
| 1 | `columnValueMaxToBeBetween` ([SEED/columnValueMaxToBeBetween.json](openmetadata-service/src/main/resources/json/data/tests/columnValueMaxToBeBetween.json)) | `minValueForMaxInCol` INT opt (L11), `maxValueForMaxInCol` INT opt (L21); cross-validated ≤/≥ | MAX(col) within range. **The only seed that lists `dbt` as a platform as well as OpenMetadata** | NUMBER, INT, FLOAT, DOUBLE, DECIMAL, NUMERIC, TINYINT, SMALLINT, BIGINT, BYTEINT (L8) | – | true (L54) | Accuracy (L57) |
| 2 | `columnValueMeanToBeBetween` | `minValueForMeanInCol`, `maxValueForMeanInCol` INT opt (L11, L21) | AVG(col) within range | numeric list as #1 **+ ARRAY, SET** (L8) | – | true (L54) | Accuracy (L57) |
| 3 | `columnValueMedianToBeBetween` | `minValueForMedianInCol`, `maxValueForMedianInCol` INT opt | Median within range | numeric (L8) | – | true (L54) | Accuracy (L57) |
| 4 | `columnValueMinToBeBetween` | `minValueForMinInCol`, `maxValueForMinInCol` INT opt | MIN(col) within range. *Quirk:* the validationRule of `maxValueForMinInCol` refers to `minValueForMeanInCol`, which looks like a copy-paste bug | numeric (L8) | – | true (L54) | Accuracy (L57) |
| 5 | `columnValueStdDevToBeBetween` | `minValueForStdDevInCol`, `maxValueForStdDevInCol` INT opt | Standard deviation within range | numeric (L8) | – | true (L54) | Accuracy (L57) |
| 6 | `columnValuesSumToBeBetween` | `minValueForColSum`, `maxValueForColSum` INT opt | SUM(col) within range | numeric (L8) | – | true (L54) | Accuracy (L57) |
| 7 | `columnValuesToBeBetween` ([SEED/columnValuesToBeBetween.json](openmetadata-service/src/main/resources/json/data/tests/columnValuesToBeBetween.json)) | `minValue`, `maxValue` INT opt (L11, L21); either may be omitted to make the range one-sided | Each value within [min, max] | numeric + TIMESTAMP, TIMESTAMPZ, DATETIME, DATE (L8) | **true** (L61) | true (L62) | Accuracy (L65) |
| 8 | `columnValueLengthsToBeBetween` (file `columnValuesLengthsToBeBetween.json`) | `minLength`, `maxLength` INT opt (L11, L21) | String/array length within range | BYTES, STRING, MEDIUMTEXT, TEXT, CHAR, VARCHAR, ARRAY, LOWCARDINALITY (L8) | **true** (L61) | true (L62) | Accuracy (L65) |
| 9 | `columnValuesMissingCount` (file `columnValuesMissingCountToBeEqual.json`) | `missingCountValue` INT **req** (L11); `missingValueMatch` STRING opt (L18): extra strings to treat as missing, e.g. "N/A" | Count of null/empty (+custom) values equals N | all ~42 types (L8) | – | – | Completeness (L49) |
| 10 | `columnValuesToBeNotNull` ([SEED/columnValuesToBeNotNull.json](openmetadata-service/src/main/resources/json/data/tests/columnValuesToBeNotNull.json)) | none beyond the common ones | No NULLs ("Empty strings don't count as null") | all ~42 types (L8) | **true** (L41) | – | Completeness (L44) |
| 11 | `columnValuesToBeUnique` ([SEED/columnValuesToBeUnique.json](openmetadata-service/src/main/resources/json/data/tests/columnValuesToBeUnique.json)) | none beyond the common ones (L54-77) | All values unique | ~40 types (excludes ARRAY, JSON) (L10) | **true** (L84) | – | Uniqueness (L87) |
| 12 | `columnValuesToBeInSet` ([SEED/columnValuesToBeInSet.json](openmetadata-service/src/main/resources/json/data/tests/columnValuesToBeInSet.json)) | `allowedValues` ARRAY **req** (L11); `matchEnum` BOOLEAN opt (L18) | If `matchEnum` is true, every value must be in the set. If false or omitted, the test passes when *at least one* allowed value occurs | numeric + string types + BOOLEAN, LOWCARDINALITY (L8) | **true** (L55) | – | Validity (L58) |
| 13 | `columnValuesToBeNotInSet` | `forbiddenValues` ARRAY **req** (L11) | No value in the forbidden set | same as #12 (L8) | **true** (L48) | – | Validity (L51) |
| 14 | `columnValuesToMatchRegex` | `regex` STRING **req** (L11): uses `LIKE` on databases without regex support (MSSQL, AzureSQL) | Values match regex | BYTES, STRING, MEDIUMTEXT, TEXT, CHAR, VARCHAR, LOWCARDINALITY (L8) | **true** (L48) | – | Validity (L51) |
| 15 | `columnValuesToNotMatchRegex` | `forbiddenRegex` STRING **req** (L11): uses `NOT LIKE` on databases without regex | Values do not match regex | as #14 | **true** (L48) | – | Validity (L51) |
| 16 | `columnValuesToBeAtExpectedLocation` (file `columnValueToBeAtExpectedLocation.json`) | `locationReferenceType` ARRAY **req**, options `CITY, POSTAL_CODE` (L11); `longitudeColumnName` STRING **req** (L19); `latitudeColumnName` STRING **req** (L26); `radius` FLOAT **req**, in meters (L33) | Geo check: lat/long in the named columns lies within `radius` of the location given by the reference column (city or postal code) | string + numeric types (L8) | **false** (explicit, L63) | – | Accuracy (L66) |

Source for #2–#6, #13–#15: the same-named files in [SEED/](openmetadata-service/src/main/resources/json/data/tests/), at the line numbers shown.

#### Table-level (entityType TABLE) — 9

| # | name | Parameters (type, required) | What it checks | RowPF | Dyn | Dim |
|---|---|---|---|---|---|---|
| 17 | `tableRowCountToBeBetween` ([SEED/tableRowCountToBeBetween.json](openmetadata-service/src/main/resources/json/data/tests/tableRowCountToBeBetween.json)) | `minValue`, `maxValue` INT opt (L10, L20) | Row count in range | – | **true** (L45) | Integrity (L48) |
| 18 | `tableRowCountToEqual` | `value` INT **req** (L10) | Row count == value | – | – | Integrity (L34) |
| 19 | `tableRowInsertedCountToBeBetween` ([SEED/tableRowInsertedCountToBeBetween.json](openmetadata-service/src/main/resources/json/data/tests/tableRowInsertedCountToBeBetween.json)) | `min`, `max` INT opt (L10, L21); `columnName` STRING **req**, a timestamp/date column (L32); `rangeType` STRING **req**, one of HOUR, DAY, MONTH, YEAR (L39); `rangeInterval` INT **req** (L46) | Rows inserted in the last N {hours, days, …}, measured on a date column, fall within [min, max]. This is the closest built-in to a volume/freshness check | – | – | Integrity (L70) |
| 20 | `tableColumnCountToBeBetween` | `minColValue`, `maxColValue` INT opt (L10, L20) | Number of columns in range | – | – | Integrity (L47) |
| 21 | `tableColumnCountToEqual` | `columnCount` INT **req** (L10) | Number of columns == N | – | – | Integrity (L34) |
| 22 | `tableColumnNameToExist` ([SEED/tableColumnNameToExist.json](openmetadata-service/src/main/resources/json/data/tests/tableColumnNameToExist.json)) | `columnName` STRING **req** (L10); **no threshold params** | Named column exists | – | – | Integrity (L19) |
| 23 | `tableColumnToMatchSet` ([SEED/tableColumnToMatchSet.json](openmetadata-service/src/main/resources/json/data/tests/tableColumnToMatchSet.json)) | `columnNames` STRING **req**, comma-separated (L10; `required` is the *string* `"true"`); `ordered` BOOLEAN opt (L17); **no threshold params** | Table's columns match a set, unordered by default | – | – | Integrity (L25) |
| 24 | `tableCustomSQLQuery` ([SEED/tableCustomSQLQuery.json](openmetadata-service/src/main/resources/json/data/tests/tableCustomSQLQuery.json)) | `sqlExpression` STRING **req** (L10); `strategy` (dataType ARRAY, options `ROWS`, `COUNT`; L17); `operator` STRING, options `==, >, >=, <, <=, !=` (L25); `threshold` NUMBER opt, default 0 (L33); `partitionExpression` STRING opt, used to compute passed/failed rows (L40); `thresholdUnit` (L47) | "Test if a custom SQL returns 0 row or `COUNT(<x>) == 0`". Under **ROWS** (the default), the query returns the violating rows and their count is compared. Under **COUNT**, the query returns one integer, which is compared. The comparison is `result <operator> threshold`. The definition warns against COUNT with NULL or non-integer results such as SUM or AVG (L17-23) | **true** (L55) | – | **SQL** (L58) |
| 25 | `tableDiff` ([SEED/tableDiff.json](openmetadata-service/src/main/resources/json/data/tests/tableDiff.json)) | `keyColumns` ARRAY opt, defaults to the PK or unique columns (L12); `table2` STRING **req**, FQN (L19); `table2.keyColumns` ARRAY opt (L26); `threshold` NUMBER opt, default 0 (L33); `useColumns` ARRAY opt (L40); `where` STRING opt (L47); `caseSensitiveColumns` BOOLEAN opt (L54); `parallelQueries` NUMBER opt, default 1 (L61) | "Test if 2 tables have less that <threshold> diff rows" (L5). **The only seed with `supportedServices`**: Snowflake, BigQuery, Athena, Redshift, Postgres, MySQL, Mssql, Oracle, Trino, SapHana, Databricks, UnityCatalog, AzureSQL (L71-84) | – | – | **Consistency** (L70) |


**Summary by flag:**
- `supportsDynamicAssertion=true`: the 6 column aggregates (max, mean, median, min, stddev, sum), `columnValuesToBeBetween`, `columnValueLengthsToBeBetween` and `tableRowCountToBeBetween`. That is **9 definitions**.
- `supportsRowLevelPassedFailed=true`: between, lengths, in-set, not-in-set, not-null, unique, regex, not-regex and `tableCustomSQLQuery`. That is **9 definitions**.
- **Dimensional execution in ingestion.** Grepping `VAL/{column,table}/sqlalchemy/` finds dimensional execution code in 15 column validators. Those are every column test except `columnValuesToBeAtExpectedLocation`, and none of the table tests. — `VAL/column/sqlalchemy/*.py` (grep for `execute_dimensional`)

**Validator layout.** Each test has three implementations of its validator:
- A shared base in `VAL/column/base/` or `VAL/table/base/`.
- A `sqlalchemy/` implementation.
- A `pandas/` implementation, for datalake/file sources.
- **Exception:** `tableDiff` has only a sqlalchemy implementation (`VAL/table/sqlalchemy/tableDiff.py`), with no base or pandas file. — directory listing of [ingestion/src/metadata/data_quality/validations/](ingestion/src/metadata/data_quality/validations/)

**Not shipped.**
- No seed and no validator matches "freshness" (grep over `SEED/` and `VAL/` returned nothing).
- There are no seed definitions for GreatExpectations, Soda or Deequ. Those platform enum values exist only so that externally produced results can be labelled.
- dbt tests are created at ingestion time with `testPlatforms=[TestPlatform.dbt]`. — [ingestion/src/metadata/ingestion/source/database/dbt/metadata.py:L2462](ingestion/src/metadata/ingestion/source/database/dbt/metadata.py)

**Seed quirks.**
- Some file names differ from definition names: `columnValuesMissingCountToBeEqual.json` defines `columnValuesMissingCount`, `columnValueToBeAtExpectedLocation.json` defines `columnValuesToBeAtExpectedLocation`, and `columnValuesLengthsToBeBetween.json` defines `columnValueLengthsToBeBetween`.
- Some `required` flags are the string `"true"` rather than the boolean, in `tableCustomSQLQuery` and `tableColumnToMatchSet`.

### Inferences
- Tests that support passed/failed rows are row-predicate tests, where each row can be judged on its own. Aggregate tests (mean, median, etc.) support dynamic assertion instead, which learns the bounds. `columnValuesToBeBetween`, `columnValueLengthsToBeBetween` and `tableRowCountToBeBetween` are the overlap set.
- Schema-shape tests (column count, column exists, match set) and volume tests are all classified **Integrity** by default, not Completeness.

### Gaps
- I did not read each validator's SQL to describe exact semantics, for example how `missingValueMatch` is applied or the geo lookup source for `columnValuesToBeAtExpectedLocation`.
- I did not verify whether Collate's commercial edition adds more definitions (for example a freshness test). That is out of scope for this OSS clone.

## How custom test definitions are created; can users register their own validators?

### Takeaway
Custom definitions are created through `POST /testDefinitions` (`CreateTestDefinition`), or in the UI's "Test Library" form. The supported no-code route is the **Rule Library**: a definition with a Jinja2 `sqlExpression`, executed by the generic `ColumnRuleLibrarySqlExpressionValidator` or `TableRuleLibrarySqlExpressionValidator`. Arbitrary Python validators are resolved by naming convention from inside the `metadata.data_quality.validations` package. A user-written validator would therefore have to be placed inside the ingestion package. There is no plugin or entry-point registry.

### Cited Findings
- `CreateTestDefinition` requires `name, entityType, testPlatforms`. Its properties also include `owners, supportedDataTypes, provider, parameterDefinition, dataQualityDimension, supportedServices, domains, sqlExpression, validatorClass`. — [SPEC/api/tests/createTestDefinition.json](openmetadata-spec/src/main/resources/json/schema/api/tests/createTestDefinition.json) (I read the property list programmatically.)
- Server-side `prepare()` does the following:
  - Rejects an empty `testPlatforms` list.
  - Defaults `enabled=true`.
  - Validates the dimension.
  - On updates to SYSTEM definitions, checks that only allowed fields change. — [openmetadata-service/src/main/java/org/openmetadata/service/jdbi3/TestDefinitionRepository.java:L119-139](openmetadata-service/src/main/java/org/openmetadata/service/jdbi3/TestDefinitionRepository.java)
- On a system definition, changing any of these is rejected: entityType, testPlatforms, supportedDataTypes, parameterDefinition, supportedServices, sqlExpression. Only `enabled` and `dataQualityDimension` may change ("reclassifying a shipped test definition under a dimension of their own — such as a BCBS 239 one"). — [TestDefinitionRepository.java:L328-361](openmetadata-service/src/main/java/org/openmetadata/service/jdbi3/TestDefinitionRepository.java)
- System definitions cannot be deleted, only disabled ("can only be disabled by setting enabled=false"). Deleting a user definition that still has test cases needs `recursive=true`, which cascades to those test cases. — [TestDefinitionRepository.java:L374-406](openmetadata-service/src/main/java/org/openmetadata/service/jdbi3/TestDefinitionRepository.java)
- **UI**: the Test Library form sets `validatorClass` to `ColumnRuleLibrarySqlExpressionValidator` (COLUMN) or `TableRuleLibrarySqlExpressionValidator` (TABLE) whenever a `sqlExpression` is given. — [openmetadata-ui/src/main/resources/ui/src/components/TestLibrary/TestDefinitionForm/transformTestDefinitionFormData.ts:L96-109](openmetadata-ui/src/main/resources/ui/src/components/TestLibrary/TestDefinitionForm/transformTestDefinitionFormData.ts)
- **Ingestion resolution.**
  - `ValidatorBuilder` imports the validator from the definition's `entityType`, the runner (`sqlalchemy` or `pandas`), the definition FQN and `validatorClass`. — [ingestion/src/metadata/data_quality/builders/validator_builder.py:L53-80](ingestion/src/metadata/data_quality/builders/validator_builder.py)
  - The module path is `metadata.data_quality.validations.{column|table}.{sqlalchemy|pandas}.{module}.{validatorClass}`. The module is the definition name, except that the two rule-library classes map to fixed modules. — [ingestion/src/metadata/utils/importer.py:L242-273](ingestion/src/metadata/utils/importer.py)
- **How a rule-library test is evaluated.**
  - The SQL is rendered with `table_name` and `column_name` as reserved parameters and runs as written (`BYPASSES_SAMPLER = True`).
  - The rows it returns count as *violations*. — [VAL/column/base/columnRuleLibrarySqlExpressionValidator.py:L41, L52-58, L86-115, L169-185](ingestion/src/metadata/data_quality/validations/column/base/columnRuleLibrarySqlExpressionValidator.py)
  - The verdict is `count == 0` unless the definition declares a `thresholdUnit` parameter. With one, a threshold tolerance applies. A percentage threshold over an empty table fails. Passed/failed rows are reported only when violations ≤ the table's row count. — [VAL/mixins/rule_library_threshold_mixin.py:L29-92](ingestion/src/metadata/data_quality/validations/mixins/rule_library_threshold_mixin.py)
- The server also validates the `threshold` and `thresholdUnit` parameters per definition class (`TestCaseThresholdValidator`). For example, a percentage that is a share of evaluated rows is capped at 100, and rule-library validators are always capped. — [openmetadata-service/src/main/java/org/openmetadata/service/jdbi3/TestCaseThresholdValidator.java:L11-70, L109, L149-155](openmetadata-service/src/main/java/org/openmetadata/service/jdbi3/TestCaseThresholdValidator.java)
- Results can be pushed from any external engine with `CreateTestCaseResult`, which requires `timestamp, testCaseStatus, testResultValue`. This is how GX, dbt, Soda and others can report into OpenMetadata without a native validator. — [SPEC/api/tests/createTestCaseResult.json](openmetadata-spec/src/main/resources/json/schema/api/tests/createTestCaseResult.json)

### Inferences
- There are three practical ways to extend testing:
  1. A rule-library SQL template: no code, available through the UI and API.
  2. Run tests externally and POST results against a custom definition, whose `testPlatforms` might be `Other`, `Soda`, etc.
  3. Fork or patch the ingestion package to add a Python validator class at the conventional path.
- Rule-library definitions are effectively the "reusable test" feature. A templated SQL rule is defined once as a definition, and many test cases bind it to different tables or columns with parameters.

### Gaps
- I did not inspect `TestDefinitionResource.java` endpoints or the auth and permissions needed to create definitions.
- I did not find whether an SDK helper exists. The Python SDK (`ingestion/src/metadata/sdk`) was not read.
- I did not verify that ingestion fails gracefully on an unknown `validatorClass`.

## Test case result shape

### Takeaway
A `TestCaseResult` is a timestamped time-series record. Its main parts are:
- Status: one of Success, Failed, Aborted or Queued.
- A free-text `result` and named `testResultValue`s.
- Optional passed/failed row counts and percentages.
- Bounds: effective `minBound`/`maxBound` and `configured*Bound`, plus an `appliedThreshold` snapshot.
- `incidentId`, duration and structured `errorDetails`.
- An `evaluationScope` saying whether the run was sampled or partitioned.
- Per-group `dimensionResults`.

### Cited Findings
- `testCaseStatus` enum: `Success, Failed, Aborted, Queued`. — [SPEC/tests/basic.json:L89-108](openmetadata-spec/src/main/resources/json/schema/tests/basic.json)
- `testResultValue` is `{name, value (string), predictedValue (string)}`. — [SPEC/tests/basic.json:L70-88](openmetadata-spec/src/main/resources/json/schema/tests/basic.json)
- TestCaseResult fields:
  - `id, testCaseFQN, timestamp (required), testCaseStatus, result, sampleData, testResultValue[]`.
  - `passedRows` and `failedRows` (Long), `passedRowsPercentage` and `failedRowsPercentage`.
  - `incidentId`: "stays there even when the incident is resolved".
  - `maxBound` and `minBound`.
  - `configuredMaxBound` and `configuredMinBound`: the bound before the threshold widened it.
  - `appliedThreshold`, refs to `testCase` and `testDefinition`, `dimensionResults[]`.
  - `duration` (ms), `errorDetails`, `evaluationScope`. — [SPEC/tests/basic.json:L157-264](openmetadata-spec/src/main/resources/json/schema/tests/basic.json)
- `testCaseAppliedThreshold` is `{applied (bool), value, unit (ABSOLUTE|PERCENTAGE)}`. It is recorded by the agent at run time, "never re-read from the test case afterwards". — [SPEC/tests/basic.json:L129-156](openmetadata-spec/src/main/resources/json/schema/tests/basic.json)
- `testCaseErrorDetails` is `{errorType, message, stackTrace}`. — [SPEC/tests/basic.json:L109-128](openmetadata-spec/src/main/resources/json/schema/tests/basic.json)
- `testCaseEvaluationScope` is `{executionSource, sampled, profileSample, profileSampleType, partitioned, partitionColumnName}`. "The verdict is the subset's: nothing extrapolates it back to the table". Custom-SQL runs report `sampled=false`. — [SPEC/tests/basic.json:L265-297](openmetadata-spec/src/main/resources/json/schema/tests/basic.json)
- `testCaseDimensionResult` is a time series of its own. Its fields are:
  - Required: `id, testCaseResultId, testCase, timestamp, dimensionValues[{name,value}], dimensionKey` (e.g. `region=mumbai,product=laptop`), `testCaseStatus`.
  - Optional: `result, testResultValue, passed/failed rows & %, min/maxBound, configured bounds, appliedThreshold, excludedFromRollUp, impactScore (0–1), evaluationScope`. — [SPEC/tests/basic.json:L315-433](openmetadata-spec/src/main/resources/json/schema/tests/basic.json)
- A slimmer `DimensionResult` type is used by ingestion. Its required fields are `dimensionValues` and `testCaseStatus`, and it also carries `impactScore` and `excludedFromRollUp`. — [SPEC/tests/dimensionResult.json:L8-66](openmetadata-spec/src/main/resources/json/schema/tests/dimensionResult.json); used at [VAL/base_test_handler.py:L66](ingestion/src/metadata/data_quality/validations/base_test_handler.py)
- `minBound`/`maxBound` on a dimension result means "the configured bound, widened by the failure threshold or learned by dynamic assertion when either applies". — [SPEC/tests/basic.json:L396-403](openmetadata-spec/src/main/resources/json/schema/tests/basic.json)
- Ingestion treats a test as dimensional when `dimensionColumns` is set. Groups outside the top N are labelled `"Others"`. — [VAL/base_test_handler.py:L86, L224-233](ingestion/src/metadata/data_quality/validations/base_test_handler.py)
- A dedicated REST resource exists for dimension results (`TestCaseDimensionResultResource.java`). — [openmetadata-service/src/main/java/org/openmetadata/service/resources/dqtests/](openmetadata-service/src/main/java/org/openmetadata/service/resources/dqtests/)

### Inferences
- For dynamic assertions, `predictedValue` in `testResultValue` and the learned `minBound`/`maxBound` are where the model's expected range shows up.
- The `configured*Bound` vs `*Bound` split separates the user's bound from the bound widened by threshold or learning.

### Gaps
- I did not trace how `impactScore` is computed. There is a separate file, `VAL/impact_score.py`, which I did not read.
- I did not read the resource's API for querying dimension results.

## What is new in 2.x vs 1.x, as visible in the schemas

### Takeaway
At `2.0.0-SNAPSHOT`, the schemas show these additions compared with the 1.x shape (which used executable suites, enum dimensions and plain bounds):
- Dimensional (group-by) test execution and results.
- DataQualityDimension as a custom-extensible entity.
- Failure thresholds with ABSOLUTE or PERCENTAGE units, plus a dimension roll-up policy.
- A SQL-template rule library with an enable/disable lifecycle for system definitions.
- Evaluation-scope and threshold snapshots on results.
- Incident grouping and severity aggregation.
- Links from tests to data contracts and data products.

### Cited Findings
- **Executable → basic**: `executable` and `executableEntityReference` are "DEPRECATED in 1.6.2". — [SPEC/tests/testSuite.json:L132-145](openmetadata-spec/src/main/resources/json/schema/tests/testSuite.json)
- **Dimension enum → entity**: the old enum is "Kept for backwards compatibility only". — [SPEC/tests/testDefinition.json:L108-122](openmetadata-spec/src/main/resources/json/schema/tests/testDefinition.json); [SPEC/tests/dataQualityDimension.json:L5](openmetadata-spec/src/main/resources/json/schema/tests/dataQualityDimension.json)
- **Dimensional tests**:
  - Test case fields `dimensionColumns` and `topDimensions`. — [SPEC/tests/testCase.json:L176-190](openmetadata-spec/src/main/resources/json/schema/tests/testCase.json)
  - Result field `dimensionResults`. — [SPEC/tests/basic.json:L243-249](openmetadata-spec/src/main/resources/json/schema/tests/basic.json)
  - Seed parameters `dimensionFailurePolicy` and `minRowsPerDimension`, e.g. [SEED/columnValuesToBeBetween.json:L46-54](openmetadata-service/src/main/resources/json/data/tests/columnValuesToBeBetween.json)
- **Failure thresholds**: the `threshold`/`thresholdUnit` parameters on 22 of 25 definitions; the `appliedThreshold` and `configured*Bound` result fields. — [SPEC/tests/basic.json:L129-156, L223-234](openmetadata-spec/src/main/resources/json/schema/tests/basic.json)
- **Rule library / reusable SQL definitions**: `sqlExpression` and `validatorClass` on TestDefinition. — [SPEC/tests/testDefinition.json:L235-242](openmetadata-spec/src/main/resources/json/schema/tests/testDefinition.json)
- **Enable/disable of definitions**: `enabled`. — [SPEC/tests/testDefinition.json:L222-226](openmetadata-spec/src/main/resources/json/schema/tests/testDefinition.json)
- **Service scoping**: `supportedServices`. — [SPEC/tests/testDefinition.json:L227-234](openmetadata-spec/src/main/resources/json/schema/tests/testDefinition.json)
- **Run metadata**: `duration`, `errorDetails` and `evaluationScope` on results. — [SPEC/tests/basic.json:L250-261](openmetadata-spec/src/main/resources/json/schema/tests/basic.json)
- **Incident features**: `autoCloseIncident`, an inlined `incidentStatus`, `failureSummary` on statuses, and the `TestCaseIncidentGroup` aggregate. — [SPEC/tests/testCase.json:L130-142](openmetadata-spec/src/main/resources/json/schema/tests/testCase.json); [SPEC/tests/testCaseResolutionStatus.json:L92-95](openmetadata-spec/src/main/resources/json/schema/tests/testCaseResolutionStatus.json); [SPEC/tests/testCaseIncidentGroup.json](openmetadata-spec/src/main/resources/json/schema/tests/testCaseIncidentGroup.json)
- **Governance on tests**: `dataProducts`, `followers`, `reviewers` and `entityStatus` on TestCase; `reviewers` on TestSuite. — [SPEC/tests/testCase.json:L155-199](openmetadata-spec/src/main/resources/json/schema/tests/testCase.json); [SPEC/tests/testSuite.json:L183-187](openmetadata-spec/src/main/resources/json/schema/tests/testSuite.json)
- **Data contracts**:
  - `TestSuite.dataContract`. — [SPEC/tests/testSuite.json:L146-150](openmetadata-spec/src/main/resources/json/schema/tests/testSuite.json)
  - `DataContract.testSuite`, `qualityExpectations` and `odcsQualityRules`. — [SPEC/entity/data/dataContract.json:L293-346](openmetadata-spec/src/main/resources/json/schema/entity/data/dataContract.json)
- Other related schemas also exist but were not read: DQ report and batch report schemas (`SPEC/tests/dataQualityReport*.json`), bundle-suite bulk add/remove APIs (`SPEC/api/tests/bundleSuiteBulk*.json`), and `moveGlossaryTermRequest.json`, which sits oddly in `api/tests/`.

### Inferences
- The version attribution above is inferred from deprecation notes and from comparing the current schema with the known 1.x shape. I did not run a git history diff of each field, so the exact release that introduced each feature (for example 1.9 vs 1.10 vs 2.0) is not confirmed.

### Gaps
- I did not run `git log` per field to date when each feature was introduced.
- I did not read the `dataQualityReport*.json` schemas or the bundle-suite APIs.
