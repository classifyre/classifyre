# Data quality against the standards and competitors: where we stand

*2026-12-23. Input for [the phases](./README.md#phase-index--build-dependencies); [phase 0](./phase-0-trustworthy-results-and-odcs-conformance.md) came out of it.*

How sure each statement is:

- **[checked]** read or run by us: our code, the vendored ODCS schema, the ODCS documentation, the OpenLineage facet schema, the Soda Core licence file.
- **[research]** from the [OpenMetadata deep dive](./06-data-quality.md); not checked again.
- **[secondary]** from a summary or a third party, not from the original document. Read the original before using it in public.

## 1. In short

- **Ahead of open-source competitors:** checks run over the whole table in one query, on many kinds of sources; quality acts on Data Products (health, certification); contracts follow ODCS 3.2 with a report of what was not applied; everything is Apache-2.0.
- **Behind OpenMetadata's open-source version:** incidents with owner and status, results from dbt and Great Expectations, tests comparing two tables, reusable test templates, more test types.
- **Behind paid products only:** anomaly detection.
- **What we found in our own product** was more urgent than any of these: wrong or missing results, now fixed in phase 0.

## 2. Against competitors

| Capability | Classifyre today **[checked]** | OpenMetadata, open source **[research]** | DataHub, open source **[secondary]** | Soda Core |
| --- | --- | --- | --- | --- |
| Licence | Apache-2.0 | Server Apache-2.0, runner under Collate's licence | – | Elastic License 2.0 on `main` **[checked]** |
| Checks run by the product itself | Yes | Yes | No: running assertions is a cloud feature | Yes |
| True data freshness | **Yes, since phase 0** | Collate only | – | – |
| "Could not be measured" kept apart from passed | **Yes, since phase 0** | Runs no longer report success when tests never finished, since 2.0.6 | – | – |
| ODCS contracts | **3.2**, import with report, export that validates | 3.1, import report since 2.1 | – | – |
| Quality changes certification of a data product | **Yes** | Not found in the research | – | – |
| Incidents: acknowledge, assign, resolve | **No** (one open finding per failing rule) → DQ-3 | Yes | – | – |
| Results from dbt and Great Expectations | **No** → DQ-3 | Yes | – | – |
| Failing rows | **No** → DQ-2, read live and masked, never copied | Copies of rows, stored | – | – |
| Test types | 6 metrics, SQL, findings, scan facts → DQ-2 | About 25 | – | – |
| Compare two tables | **No** → DQ-6 | Yes | – | – |
| Quality in the lineage view | **No** → DQ-4 | Only in Collate's interface | – | – |
| Anomaly detection | **No** → DQ-5 | Collate only | – | – |

A dash means we did not look, not that it is missing.

## 3. Against the standards

### ODCS 3.2 **[checked]**

| Part | Before phase 0 | Now | Left |
| --- | --- | --- | --- |
| Library metrics (5) | All | All | – |
| Comparisons (8) | First one per rule | All | Comparing with `true`/`false` |
| Column promises (`required`, `unique`, `primaryKey`, `enum`, `pattern`) | Dropped silently | Applied | Length and range options → DQ-2 |
| `relationships` | Dropped silently | Named | Foreign-key rules → DQ-6 |
| `latency` | Exported wrongly, not imported | Both ways | – |
| Other SLAs (`frequency`, `timeOfAvailability`, …) | Dropped silently | Named | Not planned |
| `text`, Soda, Great Expectations | Misleading reason | Named with the true reason | Results through DQ-3 |

One of the standard's own examples (the IBAN pattern) is refused by the standard's own schema: `pattern` stands beside `arguments` there. We read it anyway.

### ISO/IEC 25012 (15 characteristics) **[secondary]**

Our seven dimensions are those of ODCS. Of the ISO's inherent ones, accuracy, completeness, consistency and currentness (our timeliness) have checks. **Credibility** has none; owner, certification and lineage are the nearest we have. The system-dependent ones (availability, portability, recoverability…) are about the system, not the rows. No change planned: adding dimensions would make contracts invalid. DQ-2's own dimensions map to one of the seven.

### Banks: ECB guide on risk data (RDARR, May 2024), BCBS 239 **[secondary]**

| Expected | Today | Phase |
| --- | --- | --- |
| Accuracy, integrity, completeness, timeliness measured | Accuracy, completeness, timeliness; integrity within one table | DQ-6 between tables |
| Critical data elements marked | Yes | – |
| Issue register: severity, root cause, impact, owner, deadline, evidence | Severity and owner | DQ-3, with due date, measured impact and proof added |
| Lineage down to the column | Yes for the sources that give it | Quality on it in DQ-4 |

### OpenLineage **[checked]**

There is a facet for exactly this, `dataQualityAssertions` (1-1-0). We neither write nor read it. DQ-4 writes it, DQ-3 accepts it: that covers every tool that already sends OpenLineage.

### EU AI Act, Article 10

Data governance for training data of high-risk systems; the date moved to 2 December 2027 **[secondary]**. We did not read the article for this analysis, so nothing here claims to meet it.

## 4. Order

1. **DQ-0**: done.
2. **DQ-1** (durable runs, stored status): a restart still loses running checks.
3. **DQ-3 beside DQ-2**: incidents and dbt results are the largest visible gap to OpenMetadata's open-source version.
4. DQ-4, DQ-5, DQ-6 as planned.

## Sources

- ODCS 3.2: [data quality](https://github.com/bitol-io/open-data-contract-standard/blob/v3.2.0/docs/data-quality.md), [SLA](https://github.com/bitol-io/open-data-contract-standard/blob/v3.2.0/docs/service-level-agreement.md); schema vendored in `apps/api/src/standards/`
- [OpenLineage DataQualityAssertionsDatasetFacet 1-1-0](https://openlineage.io/spec/facets/1-1-0/DataQualityAssertionsDatasetFacet.json)
- [Soda Core](https://github.com/sodadata/soda-core) (licence) · [DataHub Observe](https://docs.datahub.com/docs/managed-datahub/observe/overview)
- [ECB guide on RDARR](https://www.ssm.europa.eu/ecb/pub/pdf/ssm.supervisory_guides240503_riskreporting.en.pdf), read through [Reply's summary](https://reply.com/avantage-reply/en/Shared%20Documents/Data_quality_management_and_standards.pdf)
- ISO/IEC 25012, through [a CEUR paper](https://ceur-ws.org/Vol-3916/paper_03.pdf)
