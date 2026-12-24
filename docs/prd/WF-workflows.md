# WF · Workflows: governed custom code that builds tables

| Field       | Value                                                                                                                                                            |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **ID**      | `WF`                                                                                                                                                             |
| **Status**  | In progress, approved 2026-12-23                                                                                                                                 |
| **Related** | [DP · Data Products](DP-data-products.md), [DQ · Data query](DQ-data-query.md), [IAM](IAM-access-management.md), [QC · Query connectors](QC-query-connectors.md) |

## 1. Why

A Data Product is live SQL, or a table an outside tool such as dbt builds. Nobody can build one with their own code inside Classifyre, although custom sources already have a notebook editor, package installs, secrets and managed jobs.

A **workflow** is Python that reads tables its owner has access to, by name, and writes result tables. Each result is an asset: it has lineage, masks and quality checks, and can become a Data Product.

**What sets it apart:** in other platforms the ETL account is the exception to the masks. Here it reads through the same masks, row filters and audit as everyone else, and a result is checked for personal data before anyone can read it.

## 2. Goals, non-goals

- Goal: from an empty page to a governed result table without leaving Classifyre, with a chat that writes and tests the code.
- Goal: reuse the notebook, job, query, scan and Data Product machinery.
- Non-goal: replacing Spark, Airflow or dbt; a visual graph; GPU clusters; streaming. A slow start is acceptable.
- Later: packaging a workflow for another workspace (§9). Code never names a table, only an input, so this needs no change to existing workflows.

**Words:** _workflow_, _run_, _input_, _output_. Not "pipeline" (a menu group and a detector type here) and not "job" (a Kubernetes job).

## 3. What the author writes

```python
from classifyre import ctx

orders = ctx.read("orders")                  # a declared input, already masked; an Arrow table
eu = ctx.sql("SELECT * FROM orders WHERE region = 'EU'")   # SQL over declared inputs, run by the engine
ctx.write("monthly_revenue", result)         # a declared output: Arrow, pandas, polars or a list of dicts
```

Inputs map a name to a table in the workflow's settings; outputs are declared by name and description. `ctx.var`, `ctx.secret`, `ctx.log` and packages work as in custom sources; there is no `ctx.file` yet. `ctx.is_test` tells a test run apart, so code can skip calls that change something outside.

## 4. Rules

1. **Runs as its owner.** Rights are worked out again on every run (`IdentityService.principalFor`). An owner who lost access stops the run with the reason.
2. **Only the owner edits or runs it**, or an editor could use the owner's rights. Somebody else can _take it over_: it then runs with their rights.
3. **Always masked**, also on tables the owner reads in clear. Restricted columns are never delivered.
4. **The owner needs `workflow.manage`, `code.author` and `data.export`, and query access to every input.** Code can reach the network, so reading into it is taking data out.
5. **Checked before readable:** staged, scanned, then published. The scan looks for personal data and secrets in 200 rows from a random place in each result: detectors read a row at a time, so all of a large result would take days. If the run or the scan fails, readers keep the previous version.
6. **Private at first:** the owner, stewards, and people given access to that table. A workspace-wide reader role does not open a result, since its rows are what the _owner_ may see. The owner and stewards read it even without that role; for every other table stewardship still gives no access to rows (GOV R3). Wider sharing goes through a Data Product.
7. **Stricter rules reach old results:** a new mask, restriction or row filter on an input closes the result until the next run.
8. **No silent cuts:** a read over the export limits (1 million rows by default, 256 MB) fails the run and says to filter.

## 5. Design

A workflow has a hidden built-in source of type `WORKFLOW`, as Data Products have one of their own, so scans, assets, SQL names, lineage and quality apply.

| Need                                 | Reused                                                      | New                                                                                                                                                                                                |
| ------------------------------------ | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Editor, packages, secrets, files     | `components/notebook/*`, `src/notebook/*`                   | scope `workflow`                                                                                                                                                                                   |
| Isolated job                         | `runNotebookJob` (no callback key, no database URL)         | own memory and time limit, no automatic retry, picked up again after an API restart                                                                                                                |
| Governed reads                       | `QueryRunService`, `QueryCatalogService.catalog(principal)` | channel `workflow`, a principal that never reads in clear                                                                                                                                          |
| Result files                         | the S3 or local folder object store of uploaded files       | prefix `workflows/<workspace>/<workflow>/<run>/<output>.parquet`; the last 3 published versions are kept                                                                                           |
| Personal data check, columns, assets | scan runner                                                 | source type `workflow` over the staged files                                                                                                                                                       |
| SQL on results                       | `object_storage.py`                                         | location `<workflow>.main.<output>` → the published file                                                                                                                                           |
| Schedule                             | pg-boss, `schedule-card.tsx`                                | queue `workflows-tick`                                                                                                                                                                              |
| Data Product                         | any port that reads a result, by SQL or as a finished table | no build kind of its own: the tables behind the result become Input Ports, so their owners are asked, for all columns. The workflow cannot run with an input the Data Product was not approved for |
| Chat                                 | the embedded assistant (`apps/api/src/assistant`)           | surface `workflow` (§6)                                                                                                                                                                            |

**Tables:** `workflows` (owner, source, inputs, outputs, schedule, published run) and `workflow_runs` (status, code as it ran, inputs read with their masks and row filters, outputs, error).

**Run token.** The job gets a random token and an address, nothing else. The token reads declared inputs and stages declared outputs of one run, while that run is active. It is stored as a hash.

The code asks for a read, then waits for it: `POST reads`, `GET reads/:id` (held open up to 20 s), `GET reads/:id/result` as Arrow. Results go up as Parquet with `POST outputs/:name`, and `POST result` ends the run. The job repeats calls for 5 minutes, so an API restart costs nothing.

**Limits of a test:** `ctx.read` delivers at most 1,000 rows. `ctx.sql` runs over whole tables, and its result is cut to 1,000 rows.

**Taking over** removes the secrets, switches the schedule off, stops active runs, closes the published result until the next run, moves the owner role of the result and tells the former owner.

**Lineage.** Every input read gets an edge to every output; columns with the same name get column lineage. Classifications are not carried over: a result's columns are classified by its scan and its steward.

## 6. The chat in the editor

The same chat as beside the Data Product canvas: it proposes, the person applies, undo works, conversations are kept. It never writes by itself.

It has to know three things, and none of them from memory:

1. **The data.** It looks tables up with `suggest_data_product_inputs`, `list_queryable_tables`, `query_data` and `lookup_glossary`, as the person. The page context carries each declared input's real columns, types and masks, so it knows for example that a column arrives hashed (can be joined on) or redacted (cannot).
2. **The SDK.** The prompt contains a reference generated from the code that runs (`src/workflow/sdk.py`), not a hand-written copy. A test fails when the two differ.
3. **Whether its code works.** Before it proposes code, the API checks it, feeds any problem back, and lets it correct itself, up to 3 times:
   - _names_: its tables exist and the person may query them; every `ctx.` call exists; inputs, outputs, variables and secrets named in the code are declared or part of the same proposal;
   - _test run_: the whole notebook in the same isolated job, as the person. Syntax, imports and packages show here. `ctx.write` returns the columns and row count and stores nothing.

The proposal says what was checked: **test run passed** with the result's columns and row counts, **test run failed** with the last error, or **not tested** with the reason. The API writes that line, never the model. Code, inputs, outputs and packages that belong together come as one change (`set_workflow`), so they are tested, applied and undone together; `patch_fields` sets name and description. Running for real and saving stay the person's.

**Test runs are real code:** they can call outside services, for example. So in a workflow with secrets or variables the chat tests nothing until the person switches that on, beside the chat; it is off again on the next visit. Rows and values are not sent to the model from a test run, only columns, counts and errors, with secrets removed.

## 7. Security

- Notebook code runs as the same user as the process that starts it. Checked 2026-12-23: a child could read the callback key from its parent's `/proc/<pid>/environ`, and the request file from `/tmp`. Fixed for Kubernetes jobs in `src/utils/process_secrets.py`; workflow jobs do not hold the key at all.
- **Open:** in the all-in-one image all processes share one user, so notebook code can still read what the API holds. It needs its own user there.
- Network access is limited only by the cluster's network policy, which is off by default.

## 8. Known limits

- Code hides how a column was made: a renamed column relies on the scan, which may sample. Its values are still masked.
- Results are copies. A row deleted upstream leaves them on the next run, and older versions keep it until they are removed.

## 9. Build order

| Phase | What                                                                                                                                                            | State                                                                                                                   |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| WF0   | This document; notebook code cannot read its parent's credentials                                                                                               | built, checked in a live scan on Kubernetes; the all-in-one image is not covered (section 7)                            |
| WF1   | Tables, API, run token, `ctx.read`, `ctx.sql`, runs                                                                                                             | built, checked live on the skaffold stack (including an API restart in the middle of a run) and in the all-in-one image |
| WF2   | `ctx.write`, stage, scan, publish; rules 6 and 7; lineage                                                                                                       | built, checked live                                                                                                     |
| WF3   | Pages, schedule, Data Products built by a workflow, user docs                                                                                                   | built, checked live, including the approval of the input owners                                                         |
| WF4   | The chat, with the SDK reference, static check and test run                                                                                                     | built, checked live with a real model                                                                                   |
| Later | Start after a scan or another workflow; export and import with input mapping, then templates; MCP tools; writing to a customer's warehouse; incremental results |                                                                                                                         |

## 10. Acceptance

- Owner loses access: the run stops. Somebody else cannot edit or run. An owner with clear access still gets masked values. Restricted columns are absent.
- An undeclared input, an expired token and a finished run are refused. An oversized read fails.
- A failed scan keeps the old version. A stricter mask closes the result. A workspace-wide reader cannot see it.
- The chat: given a question about data that exists, it finds the tables, proposes code whose test run passed, and applying and running it publishes a result. Given code that fails, it corrects it or says it is not tested.
- Live on the skaffold stack with a real model, including an API restart in the middle of a run.
