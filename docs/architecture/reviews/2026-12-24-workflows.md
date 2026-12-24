# Review: Workflows and Spark

Reviewed as if it were a proposal. Compared `v1.0.3` with `develop` (93ab39b36) plus the uncommitted work of 2026-12-24. Based on reading the code: nothing was run, unless it says so. Design: [WF](../../prd/WF-workflows.md). Decisions to take: [ADR 0013](../../adr/0013-workflows-build-governed-tables.md), [ADR 0014](../../adr/0014-spark-is-an-optional-engine-over-spark-connect.md).

> **What became of it, 2026-12-24.** Closed: G-16, G-17, G-18. The binding of result tables to workflows (G-19) is accepted, and Spark is released without a preview label. The text below is the review as it was written.

## Verdict

**It fits, with conditions.** The parts that protect data are reused, not rebuilt: a workflow reads through the same masks, row filters and record as everyone else, and its result is scanned before anyone sees it. Three things need work:

1. **Before the release:** limit how many workflows run at once, and close two gaps in how runs are started and cleaned up ([G-17](../gaps.md#g-17), [G-18](../gaps.md#g-18)).
2. **Next:** give result tables a home of their own, so that they no longer belong to workflows ([G-19](../gaps.md#g-19)). This is the coupling to fix, and it is cheapest now.
3. **Spark:** ship it as a preview. The wiring is sound, but at 1 GB per input it rarely beats what a workflow does without it.

## The problem

A Data Product is live SQL, or a table that somebody else builds. A customer without dbt, Airflow or Databricks has only live SQL: every read computes everything again, on the source, and nothing can be prepared, combined or cleaned beforehand. Classifyre needs a way to build a table itself.

## What is reused

| Need | Verdict | What happens |
| --- | --- | --- |
| Governed reads | reused | `QueryRunService` and `QueryCatalogService`, with a principal that never reads in clear |
| Check for personal data | reused | the normal scan. The new connector is 140 lines on top of the object storage family |
| Running cells in the CLI | reused | `execute_notebook`, packages, redaction and time limit of custom sources; `workflow` is one more scope |
| Rights and audit | reused | the owner's rights are worked out again on every run |
| Object store | reused | the storage classes of uploaded files, extended with links, checks and moves |
| Lineage, schedules, editor | reused | same edges, cron rules and notebook components |
| Data Products | hardly touched | 36 changed lines. A result is an input like any other table |
| **Running code from the API** | **built again** | see below |
| **Versions** | **built again** | Data Products have their own; custom source notebooks have only a revision number |

### Custom source runner and workflow runner

Inside the CLI they are one runner. In the API they are two: `NotebookExecutionService` with `notebook_executions`, and `WorkflowRunsService` with `workflow_runs`. `cli-runner.service.ts` has three near-identical launchers, for notebooks, code detectors and workflows.

Not extending the old one was right. It could not do the job:

| | Custom source, detector | Workflow |
| --- | --- | --- |
| Result comes back through | the job's log | the API, with a token for this one run |
| API restarts during a run | the run stays "running" until somebody cancels it | picked up again within minutes |
| Job name, cancel, snapshot of the code | yes | yes |

So the new runner is the better one, and **the old one should move to it**, not the other way round ([G-20](../gaps.md#g-20)).

## How tightly it is bound to its outputs

| Binding | Today | Judgement |
| --- | --- | --- |
| To Data Products | a workflow does not know it feeds one, except for two checks: is the input approved, may it be deleted | loose, good |
| Run needs an output | no output, no run; every output must be written every time | right for "build a table". It rules out workflows that only send data somewhere |
| Whole table replaced | no append, no update | simple and safe; costly for large tables that change little |
| All outputs published together | one published run per workflow | good: tables that belong together never disagree |
| **Tables belong to workflows** | data query, scans, assets, findings and explore import from `workflows` | **too tight** |

The last row matters. The files, their versions, the rules they were read under and the check before publishing are a general thing: a **managed table**. It lives inside `workflows`, so nothing else can produce one, for example a scheduled SQL statement or a materialised Data Product. It also pulled `workflows` into the import cycle, which now has 41 of 50 folders (40 of 49 at `v1.0.3`).

## Options: how to serve customers without ETL

| Option | For | Against | |
| --- | --- | --- | --- |
| A. Only connect to outside tools | nothing to build or run | exactly these customers have none | no |
| B. Extend custom sources with governed reads | one runner, one concept | a custom source describes data, it keeps no rows; it has no owner whose rights apply | no |
| C. **Own workflows, results as files** (built) | governed from read to result; no new service | we own a scheduler, versions and clean-up | **yes** |
| D. Include Airflow or Dagster | mature scheduling and retries | another service with its own state, users and upgrades, against ADR 0003; reads would bypass our masks unless rebuilt | no |
| E. Scheduled SQL tables | no Python, no user code, far less risk; enough for joins and totals | not enough for custom logic or calling an API | **add later, on managed tables** |

E is worth more than it looks: many people without ETL know SQL, not Python. Today they have to wrap one statement in Python and need the right to write code (`code.author`).

## Options: where results are kept

| Option | For | Against | |
| --- | --- | --- | --- |
| **Parquet, whole table per version** (built) | jobs get a link to one file, never a storage key; simple to check, publish and undo | 5 GB per table, no append | **yes, for now** |
| DuckLake | catalogue in PostgreSQL, which we run; append, history; [1.0 since April 2026](https://ducklake.select/2026/04/13/ducklake-10/) | readers need the catalogue and the storage, not one link; a young format | **look at again** for append or tables over 5 GB |
| Iceberg | widest support; DuckDB [writes it through a REST catalogue](https://duckdb.org/docs/current/core_extensions/iceberg/writing) | a catalogue service to run | when a customer has a catalogue |
| PostgreSQL | nothing new | large tables in the database that also runs the platform | no |
| The customer's warehouse | data stays where they work | we would need write access to sources we only read today | on request, as its own decision |

## Spark

**The wiring is right.** It is optional and chosen per workflow. The connection test and the run share the same code (`workflow/spark.py`). Spark gets masked rows only, no storage key, and a sign-in of its own, never that of a data source. Rights are checked on every run, and each use is in the activity log.

| Point | Judgement |
| --- | --- |
| **Rows go through the notebook job**, up to 1 GB per input, two to three minutes to send | The main limit. Without Spark a workflow handles 5 GB per table from disk with DuckDB. Today Spark pays off for existing Spark code, its libraries, or work that grows far beyond its input. It is not yet the answer to large tables |
| A source type that is no source | Reuses encryption, test, grants and audit. The price: exceptions in 6 API files so that it is not scanned or scheduled, and 11 places that show its workflows' assets instead. Fine for one engine. Before a second, let each source type say what it can do, instead of keeping lists |
| The author's code can read the sign-in | Documented. Needs an account that can only compute; the setup guide should insist on it |
| Client installed when the run starts | Needs a package index. In the all-in-one image user code cannot be pointed at a private one, since `notebook-env.ts` lets no such setting through. In a closed network Spark does not work there |
| Tests | 11 unit tests, and one smoke test that is skipped unless a Spark address is set. No workflow file in `.github` mentions Spark |

**Options for more than 1 GB:** let Spark read the masked copy, which already lies in object storage, with a credential limited to that run's folder. This needs storage that can issue such credentials, and was not tried. Starting Spark ourselves through an operator would add a large part to every installation, and is not advised.

## The eleven questions

| | Answer |
| --- | --- |
| 1 Isolation | **No.** Workflows have no limit of their own: many at once can take the cluster's memory from everyone (G-17) |
| 2 One way to read rows | Yes |
| 3 Least privilege | Yes: a token per run, links to single files. Spark's sign-in is the exception |
| 4 Several replicas | Mostly. Two starts at the same moment can both succeed (G-18) |
| 5 Failure | Yes, better than custom sources. Never repeated by itself, since code may have acted outside |
| 6 Both deployments | Yes. The all-in-one image separates less, as documented |
| 7 Closed networks | Workflows yes, without extra packages. Spark: see above |
| 8 Growth | **Not yet:** clean-up gets slower with every published run (G-18) |
| 9 Operations | Partly: the owner hears of a failed scheduled run; an operator has no figures (G-11) |
| 10 Fewer parts | Yes: no new service |
| 11 Boundaries | **No:** `workflows` joined the import cycle (G-19) |

## What to do

| When | What | Effort |
| --- | --- | --- |
| Before the release | Limit per workspace and installation, the rest waits (G-17) | S |
| Before the release | One run at a time guaranteed by the database; clean-up that touches only what is new (G-18) | S |
| Before the release | Delete result files with their workspace (G-16) | S |
| Before the release | Call Spark a preview, and state what it is good for | XS |
| Next | Managed tables as their own component (G-19) | M |
| Next | Custom sources and detectors on the workflow runner (G-20) | M |
| Then | Scheduled SQL tables as the second producer | M |
| When asked for | Append and larger tables; Spark reading from storage | L |
