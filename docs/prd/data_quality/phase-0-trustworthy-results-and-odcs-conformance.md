# Phase 0 (DQ-0) · Results people can trust, and complete ODCS 3.2 contracts

*Part of [PRD DQ2 · Sovereign Data Quality Platform Evolution](./README.md). Comes before phases 1–6. Why: [standards and gap analysis](./07-standards-gap-analysis.md).*

| | |
| --- | --- |
| **Status** | Built, 2026-12-23 |
| **Size** | M |
| **Closes gaps** | G3 (true data freshness), G15 (wrong or silent results), G16 (contract checks dropped on import) |
| **Database migration** | None |

---

## 1. Problem

Phases 1–6 add features on top of results. Some of those results were wrong, and none of the research or the phases said so.

| # | What happened | Now |
| --- | --- | --- |
| 1 | Percentages were rounded to two decimals before they were compared: 400 empty values in 10 million rows were "0 %" and passed `mustBe 0` | Compared exactly; rounding is only for showing, and a value that is not 0 is never shown as 0 (`<0.01`) |
| 2 | A rule whose last run failed technically was left out: one passing LOW rule beside one CRITICAL rule that could not run scored 100, ticked the checklist and kept Data Products healthy | Counted and shown as *not measured* |
| 3 | On an empty table, counts came back as SQL `NULL` and the rule errored | They are 0 |
| 4 | "Hours since the last scan" was exported as the contract's `latency` | `latency` is the age of the data |
| 5 | Contract import ignored `required`, `unique`, `primaryKey`, `enum`, `pattern`, relationships, SLAs and every comparison after the first, without a word | Applied as rules, or named in the report |
| 6 | Contract import refused the standard's own examples | All of them are applied or named |
| 7 | `mustBeBetween [5, 5]` was exported as an invalid contract | Written as `mustBe: 5` |
| 8 | A schedule that can never match (`0 30 * * *`, `MON-FRI`, 30 February) was accepted; the rule then never ran, not even after scans | Refused with the reason |
| 9 | Two runs of one rule that began to fail at the same moment both tried to open its finding: the second broke off, the rules after it got no result, and the table read "measuring" for ten minutes | The second run uses the finding of the first; a finding that cannot be stored no longer stops the other rules. Of two runs that reopen a resolved finding, one announces it |
| 10 | Lists of values were compared as text only: in a DECIMAL column `1` is written `1.00`, so valid numbers counted as invalid and missing ones as present | Numbers are also compared as numbers |
| 11 | One pattern DuckDB cannot read (`(?!…)`) failed the query, and with it every rule of the table | Refused when saved or imported; one saved earlier is an error of its own rule only |

**Left as it is:** all rules of a table share one query, so one column that disappeared from the source leaves all of the table's rules unmeasured until the next scan. That is shown, not hidden. Measuring the other rules anyway is not planned in any phase yet.

---

## 2. Not measured

- `unmeasured` = enabled rules whose **latest** result is an error. A rule that never ran is not counted: it is new, not broken.
- It is on `AssetQuality`, asset lists, the governance dashboard (total and per dimension).
- The score's formula is unchanged (severity-weighted share of measured rules). It is **never green** while `unmeasured > 0`.
- Turning a rule off counts at once: Data Products work out their health again.
- The checklist's *quality* item needs `failing === 0 && unmeasured === 0` and a score.

### Data Products

- A port whose own table or inputs have an unmeasured rule is `degraded`, with a cause of kind `not_measured`. Failing rules come first among the causes.
- **It does not touch the certification.** `degraded` suspends a certificate, and a query that timed out is no reason to take one away. So the summary also keeps `measuredStatus`, the health without unmeasured rules, and `nextCertification` follows that. Products built on the product do the same.
- Certifying a product **for the first time** still needs `healthStatus === 'healthy'`: nobody should certify what could not be checked.

---

## 3. Data freshness

Library metric `dataFreshness`, on one column, in hours:

```sql
(EPOCH(CURRENT_TIMESTAMP) - EPOCH(MAX("updated_at"))) / 3600.0
```

- A time without a zone is read as UTC, whatever the session's zone. (The formula first planned for phase 2 was one hour off in a Berlin session.)
- Dates kept as text are read with the offset they name. So is a column whose type is missing or unknown to us, since `EPOCH(MAX(…))` over text would fail the table's whole query.
- A column that is no date is an error for that rule only: the other rules of the table still run.
- No date at all is an error, "No row has a date in this column.", never a pass.
- Up to 24 hours ahead counts as 0 hours old (clocks, local times stored without a zone); further ahead is an error.
- The scan metric `metadata/freshness` stays, labelled "Hours since last scan".

---

## 4. ODCS 3.2 contracts

### Import: applied

| In the contract | Rule | Key |
| --- | --- | --- |
| `required: true` | `nullValues mustBe 0` | `<column>-required` |
| `unique: true` | `duplicateValues mustBe 0` | `<column>-unique` |
| `primaryKey: true` | filled, and unique (together, in `primaryKeyPosition` order, when composite) | as above, or `primary-key` |
| `enum` | `invalidValues mustBe 0` with `validValues` | `<column>-allowed-values` |
| `logicalTypeOptions.pattern` | `invalidValues mustBe 0` with `pattern` | `<column>-pattern` |
| SLA `latency` with `element` | `dataFreshness mustBeLessOrEqualTo`, in hours | the SLA's `id`, or `<column>-latency` |
| several `mustBe…` on one rule | one rule each | the first keeps the key, others add the comparison |

- A derived rule is not added when the contract, or the asset, already has the same check. Importing twice changes nothing. If the asset's rule for it is turned off, it stays off and the report says so.
- Also read: `null` in `missingValues`; dimension synonyms (`cp`); the deprecated `rule`; `{table}`, `${table}`, `{column}`, `${column}`; severities `error` (HIGH) and `warning` (MEDIUM); rules without `id` or `name`.

### Import: named in `skipped`, with the reason

`relationships` (until phase 6), length and range options (until phase 2), SLAs other than `latency` and `retention`, `type: text`, other engines, comparisons with `true`/`false`, patterns RE2 cannot read, unknown severities, dimensions and schedules (the rule is applied with the default), and rules with an argument we do not know (**not** applied: without it they would measure something else).

### Export

- Only the five metrics ODCS defines are written as `library`; `dataFreshness` is `custom` with `engine: classifyre`.
- `latency` is written for `dataFreshness … at most N hours`, with its `element`.
- Columns with enabled, strict rules also carry `required`, `unique` and `enum`, for readers that ignore quality rules.

**Between** includes both ends here. The standard's text calls it equivalent to *greater than* plus *less than*, its schema does not say. The documentation states our reading.

---

## 5. Tests

- `apps/api/src/governance/odcs.spec.ts`: every example of the standard's data-quality chapter (`fixtures/odcs-v3.2.0-examples.yaml`) is applied or named; every rule type exports as valid ODCS and comes back unchanged with nothing skipped.
- `quality.service.spec.ts`, `quality-rules.spec.ts`, `quality-sql.spec.ts`: percentages, empty tables, not measured, freshness.
- `governance-import.spec.ts`: what an import creates, leaves alone and names. `quality-pattern.spec.ts`: patterns, with DuckDB's own verdicts.
- `data-products.service.spec.ts`: a check that could not run degrades the product and leaves its certification alone, one level down too.
- `apps/cli/tests/test_query.py`: the query gate accepts the freshness queries.
