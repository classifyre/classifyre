# WF · Workflows: governed custom code that builds tables

| Field       | Value                                                                                                                                                            |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **ID**      | `WF`                                                                                                                                                             |
| **Status**  | In progress, approved 2026-12-23                                                                                                                                 |
| **Related** | [DP · Data Products](DP-data-products.md), [DQ · Data query](DQ-data-query.md), [IAM](IAM-access-management.md), [QC · Query connectors](QC-query-connectors.md) |

## 1. Why

A Data Product is a live query, or a table an outside tool such as dbt builds. Nobody can build one with their own code inside Classifyre, although custom sources already have a notebook editor, package installs, secrets and managed jobs.

A **workflow** is Python that reads tables its owner has access to, by name, and writes result tables. Each result is an asset: it has lineage, masks and quality checks, and can become a Data Product.

**What sets it apart:** in other platforms the ETL account is the exception to the masks. Here it reads through the same masks, row filters and audit as everyone else, and a result is checked for personal data before anyone can read it.

## 2. Goals, non-goals

- Goal: from an empty page to a governed result table without leaving Classifyre, with a chat that writes and tests the code.
- Goal: reuse the notebook, job, query, scan and Data Product machinery.
- Non-goal: replacing Airflow or dbt, or being a Spark of our own (workflows can run on one you have, §5b); a visual graph; GPU clusters; streaming. A slow start is acceptable.
- Later: packaging a workflow for another workspace (§9). Code never names a table, only an input, so this needs no change to existing workflows.

**Words:** _workflow_, _run_, _input_, _output_. Not "pipeline" (a menu group and a detector type here) and not "job" (a Kubernetes job).

## 3. What the author writes

```python
from classifyre import ctx

orders = ctx.read("orders")                  # a declared input, already masked; an Arrow table
eu = ctx.sql("SELECT * FROM orders WHERE region = 'EU'")   # SQL over declared inputs, run by the engine
large = ctx.open("orders")                   # the same rows on disk, for tables larger than memory
ctx.write("monthly_revenue", result)         # a declared output: Arrow, pandas, polars or a list of dicts
```

Inputs map a name to a table in the workflow's settings; outputs are declared by name and description. `ctx.var`, `ctx.secret`, `ctx.log` and packages work as in custom sources; there is no `ctx.file` yet. `ctx.is_test` tells a test run apart, so code can skip calls that change something outside.

## 3a. Starting from the canvas

An empty notebook is the hardest part, so a workflow starts with the canvas Data Products and queries use. Each output has one: tables, joins, filters and result columns. From it come

- the **inputs**: a table on a canvas is one, under a name that can be changed;
- the **code**: one cell per output, `ctx.sql` and `ctx.write`, or `ctx.spark_read` with `ctx.spark.sql` on Spark (`apps/web/lib/workflow-starter.ts`). Tables that are not linked yet are read, with a comment that says so;
- the **columns**, when somebody sets a description, type or fixed order.

**Whose code it is.** The cell starts with `# From the canvas` and is written again as long as it is exactly what the canvas would write. One edit makes it the author's: from then on the canvas only offers to replace it.

**Stored** on the output, in the `outputs` of the workflow and its versions: `design` (the canvas) and `columns`. Lists and agents do not get `design`; an agent that saves outputs keeps it.

**Columns are a promise, and optional.** If they are declared, a run or test that misses one or returns another type fails before anything is published and names the column. More columns than declared are fine.

**No outputs** is allowed: such a run ends after its code and needs no storage.

**The chat beside the canvas** (surface `workflow-table`) looks for tables, writes the SQL and sets columns, as on a Data Product. Its SQL is tried with one row before the proposal is shown, and becomes tables and joins on the canvas, not text. The notebook has its own chat (§6).

## 4. Rules

1. **Runs as its owner.** Rights are worked out again on every run (`IdentityService.principalFor`). An owner who lost access stops the run with the reason.
2. **Only the owner edits or runs it**, or an editor could use the owner's rights. Somebody else can _take it over_: it then runs with their rights.
3. **Always masked**, also on tables the owner reads in clear. Restricted columns are never delivered.
4. **The owner needs `workflow.manage`, `code.author` and `data.export`, and query access to every input.** Code can reach the network, so reading into it is taking data out.
5. **Checked before readable:** staged, scanned, then published. The scan looks for personal data and secrets in 200 rows from a random place in each result: detectors read a row at a time, so all of a large result would take days. If the run or the scan fails, readers keep the previous version.
6. **Private at first:** the owner, stewards, and people given access to that table. A workspace-wide reader role does not open a result, since its rows are what the _owner_ may see. The owner and stewards read it even without that role; for every other table stewardship still gives no access to rows (GOV R3). Wider sharing goes through a Data Product.
7. **Stricter rules reach old results:** a new mask, restriction or row filter on an input closes the result until the next run.
8. **No silent cuts:** a read over the workspace's limit for workflows (as many rows as an export until an admin sets another number) or over 5 GB (256 MB while results are kept in a database, §5e) fails the run and says to filter.

## 5. Design

A workflow has a hidden built-in source of type `WORKFLOW`, as Data Products have one of their own, so scans, assets, SQL names, lineage and quality apply.

| Need                                 | Reused                                                                                                     | New                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Editor, packages, secrets, files     | `components/notebook/*`, `src/notebook/*`                                                                  | scope `workflow`                                                                                                                                                                                                                                                                                                                                             |
| Isolated job                         | `runNotebookJob` (no callback key, no database URL)                                                        | own memory and time limit, no automatic retry, picked up again after an API restart                                                                                                                                                                                                                                                                          |
| Governed reads                       | `QueryRunService`, `QueryCatalogService.catalog(principal)`                                                | channel `workflow`, a principal that never reads in clear                                                                                                                                                                                                                                                                                                    |
| Results                              | an S3, PostgreSQL or Databricks source (§5e)                                                               | prefix `workflows/<workspace>/<workflow>/<run>/<output>.parquet`; the last 3 published versions are kept                                                                                                                                                                                                                                                     |
| Personal data check, columns, assets | scan runner                                                                                                | source type `workflow` over the staged files                                                                                                                                                                                                                                                                                                                 |
| SQL on results                       | `object_storage.py`                                                                                        | location `<workflow>.main.<output>` → the published file                                                                                                                                                                                                                                                                                                     |
| Schedule                             | pg-boss, `schedule-card.tsx`                                                                               | queue `workflows-tick`                                                                                                                                                                                                                                                                                                                                       |
| Data Product                         | build kind `workflow`: a port with `workflow_id` and `workflow_output`; a table port once the table exists | filled after the first run, published then if asked ([DP §3a](DP-data-products.md#3a-built-by-a-workflow)). The tables behind the result become Input Ports, so their owners are asked, for all columns. The workflow cannot run with an input the Data Product was not approved for. A shared output cannot be renamed or removed, nor its workflow deleted |
| Chat                                 | the embedded assistant (`apps/api/src/assistant`)                                                          | surfaces `workflow` (§6) and `workflow-table` (§3a)                                                                                                                                                                                                                                                                                                          |

**Tables:** `workflows` (owner, source, inputs, outputs, schedule, published run) and `workflow_runs` (status, code as it ran, inputs read with their masks and row filters, outputs, error).

**Run token.** The job gets a random token and an address, nothing else. The token reads declared inputs and stages declared outputs of one run, while that run is active. It is stored as a hash.

The code asks for a read, then waits for it: `POST reads`, `GET reads/:id` (held open up to 20 s), which answers with where the rows are (§5a). A result goes up in three steps: `POST outputs/:name/upload` names the place, the job uploads, `POST outputs/:name` hands it in. `POST result` ends the run. The job repeats calls for 5 minutes, so an API restart costs nothing.

**Limits of a test:** `ctx.read` delivers at most 1,000 rows. `ctx.sql` runs over whole tables, and its result is cut to 1,000 rows.

**Taking over** removes the secrets, switches the schedule off, stops active runs, closes the published result until the next run, moves the owner role of the result and tells the former owner.

**Lineage.** Every input read gets an edge to every output; columns with the same name get column lineage. Classifications are not carried over: a result's columns are classified by its scan and its steward.

## 5a. Large tables

Up to 5 GB per table as a Parquet file (what one S3 upload holds; `api.cliJobs.workflow.maxTableBytes` can lower it). Reads of a workflow that keeps its results in a database have a lower limit (§5e). Rows never pass through the API's memory or the database: jobs and object storage exchange files directly.

**Reading.** The query job writes the masked rows to a Parquet file and asks `POST query-runs/:id/upload` where to put it, with its run token. The answer is a link signed for that one object and that exact size, good for 10 minutes. It then posts only what the file is. The API checks that the file is there, settles the read and audits it like any other. The workflow job gets a link to download it. A sum over whole numbers is cast before it is written, since Parquet would round it.

**Writing.** `ctx.write` streams to disk and uploads to `incoming/`. The author's code can use that link again until it expires, also after the check for personal data. So the API copies the file away from there, bound to the ETag it checked, to a key of its own that no link for writing was ever made for. The key is recorded only while the run is active, so a copy that arrives late replaces nothing.

**Their own jobs.** Reads of a run or a cell skip the shared query worker, so they never take a slot from people using Query data. They count against the workspace's limit of extra jobs; when all are taken, the job asks again for up to 15 minutes. A read may take 20 minutes (`readTimeoutSeconds`).

**Clean-up.** The masked copies (`reads/`) and `incoming/` are deleted when the run ends, and once more when no upload link can work any more. The second time is repeated by the tick until it has worked, however long the worker was down (`copiesDeletedAt`). A table that is handed in again, because a call was repeated, replaces the file before it. After a new version is published, the files of older ones are deleted, each run once (`filesDeletedAt`), and with them what its cells printed. What a failed run had staged is deleted with its copies, and its row stays until that has worked, so nothing is left without a trace. With a workspace or a tenant go all its files: uploads, results and scan logs (`WorkspaceFilesService`).

**Disk.** A job writes to its own disk. In a cluster it asks for 6 GB and may fill 40 GB, a query job 1 and 20 (`api.cliJobs.workflow` and `query`, `ephemeralStorageLimit`), so that one job cannot fill a node. A result is refused while it is written, not when it is complete. Folders of a job that was killed are swept by the next one.

**The check** reads the footer and the row groups it looks at, by byte range.

Test runs, and installations without object storage, get their rows as Arrow through the API as before: they are small. In the all-in-one image a "link" is a path. There too the API copies the file, from the one it has opened and checked, and does not follow links.

## 5e. Where results are kept

People choose a source they already have, and the part of it that takes the tables. Three types, so that each is tested end to end (`packages/schemas/src/storage-sources.ts`, the one list that API, web and catalogue read):

| Source     | Part     | Kept as                                                     | Rows arrive                                               |
| ---------- | -------- | ----------------------------------------------------------- | --------------------------------------------------------- |
| S3         | bucket   | Parquet under `classifyre/workflows/…`                      | uploaded by the job through a signed link (§5a)           |
| PostgreSQL | database | tables in the schema `classifyre_results`                   | streamed by the job to the API, which `COPY`s them        |
| Databricks | catalog  | managed tables in `classifyre_results`, through one volume  | the same, as a Parquet file the SQL warehouse reads       |

Uploaded files go to S3 only: they are not tables.

**The job never gets the sign-in.** For S3 a signed link is enough. A database has no such thing, so `POST outputs/:name/upload` answers `{ rows: "csv" | "parquet" }`, and the job sends the rows to `PUT outputs/:name/rows` with its run token. The API pipes them through without keeping them, and holds the sign-in. Handing it to the job would hand it to the author's code, and with it every raw table of that database.

**Staged, checked, published**, as for files. A run fills tables of its own, which the scan reads. A table is named by a hash of its key (`r_…`), and its comment holds the key, so that everything of a run or a workflow can be found and dropped. The three last versions stay. Publishing points a view at the new table, `<output>_<six characters of the workflow>`, for people who read the database itself.

**One schema is ours.** Scans leave `classifyre_results` out, or a result would be an asset twice, and queries refuse it for tables of the source itself: only a result's own entry in the catalogue opens it (`storedIn`), with the masks and rules of that result.

**Reading an input** for such a workflow has no bucket to go through, so the rows come as Arrow through the API, as in a test. One read (`ctx.read`, `ctx.sql` or `ctx.open`) is limited to 256 MB there (`MAX_EXPORT_BYTES`), before the 5 GB of §5a. Over it the run fails, and the message says to filter or to keep the results in S3.

**A source in use stays where it is.** While something is kept in it, a source can get new keys or another scope, but not another type or server, nor lose what writing needs (`storageChangeProblem`): its tables would be out of reach, and never cleaned up.

**Reading** goes through the connector of the source, like any of its tables: Classifyre applies masks and row filters. So SQL on such results follows the limits of that connector.

**Who may write there:** as for S3 (§5a), a manager of sources, or somebody who may query the source once a manager opened it for workflows. Checked on every run that writes there, also when only the masked copies of its reads go there.

**What outsiders see.** Whoever may read the schema in the database itself reads rows without masks of theirs, only with those the owner had. The form says so.

**Tried:** S3 (SeaweedFS) and PostgreSQL 16 against real servers, by the smoke test; Databricks only against a stand-in of its HTTP interface.

## 5d. Waiting for a place

A workflow job reserves 4 GB, so not all of them may start at once. `MAX_CONCURRENT_WORKFLOWS` holds for the installation (2; the chart sets 4), `MAX_CONCURRENT_WORKFLOWS_PER_WORKSPACE` for one workspace (no limit; the chart sets 2); 0 means no limit. Tests and single cells are counted apart, with the same limits, so that people who edit do not wait for schedules: at most twice the limit runs at once. A place is taken while the job runs; the scan after it counts against the limit for scans. The others stay `PENDING` and the page says they wait: first what a person started, then what a schedule did, each in the order they came. They start when a job of the same workspace ends, or at the next tick. A paused workspace starts nothing.

A run gets its token when it starts, not while it waits. The database allows one active run per workflow and kind (run, test, cell).

## 5b. Running on Spark

The notebook stays in its own job. Only `ctx.spark` talks to a Spark server, over Spark Connect.

**Two choices.** What a workflow runs on, and where its results are kept (§5e): Spark computes and keeps nothing.

**A source, not a new kind of setting.** `SPARK_CONNECT` keeps the address, version, token and TLS like every source: encrypted, tested, granted, audited. It runs code instead of holding data, so `packages/schemas/src/engine-sources.ts` lists it, and scans, schedules, sampling, bulk changes and the count of connected sources leave it out. People meet it as a **Spark engine**: one form with its settings and a test (`apps/web/components/engines/engine-form.tsx`), without detectors, schedule or sampling, the same under Sources, in a workflow and in a Data Product. A source in use cannot be deleted; the refusal names the workflows.

**The sign-in of a data source is never reused for code.** With Query data our SQL check stands between the person and the sign-in. Code has no such check: with the token of a Databricks source it could read every raw table in clear. Spark therefore has a sign-in of its own, for an account that may only compute.

**Who.** The owner needs query access to the Spark source, asked again on every run (`WorkflowEnginesService.connection`), and each sign-in handed out is an event on the source (`sources.run-workflow`). The choice is part of the definition, so versions carry it. Agents see it and cannot change it.

**Rows.** An input is read and masked as ever, then sent through the connection: Spark needs no storage key, and any storage works. The client is `pyspark-client` in the server's version, installed at run time into a folder of its own, once per version.

- Sent in pieces of 48 MB or a million rows, one after the other, each put on Spark's disk (`localCheckpoint`). The server unpacks a piece to about ten times its size; three at once ran a 1.5 GB heap out of memory.
- `spark.sql.session.localRelationCacheThreshold` is raised above a piece. By default Spark Connect keeps everything over 1 MB in memory until the session ends; without the change a 1 GB table stopped the server at the 15th piece.
- At most 1 GB per input. Tried on 2026-12-24 against Spark 4.3.0 with a 1.5 GB heap: two round trips one after the other on the same server, 150 to 200 s to send, 8 to 15 s to aggregate, about 40 s back, with the same free memory after every piece. 5 GB was not tried.

**The end.** The session is closed before the result is handed in, and when the run fails or is stopped (SIGTERM). Spark drops one that was left behind by itself after an hour. The masked pieces stay on Spark's disk until its next clean-up, by default every 30 minutes (`spark.cleaner.periodicGC.interval`).

**Its page.** The source holds no data, so its page has the connection, the workflows that run on it and who may use it, with a link from each workflow to its results. What was built is shown where it is kept: asked for an S3 source, the lists of assets and findings, the export and the connections also answer for the results whose published run is in one of its buckets (`apps/api/src/workflows/stored-results.ts`). Scans stay with the workflow. Rights are those of the results: access to the S3 source or the Spark opens none of them.

**Memory.** Spark's Java takes as much again outside its heap as inside unless told otherwise. A 1.5 GB heap in a 2.5 GB container was killed after a few large runs; with `-XX:MaxDirectMemorySize=512m` five in a row stayed at or below 2.3 GB. When the server restarts, the run says so (`spark.explain`).

**Not covered:** Databricks (same protocol, never tried by us); servers older than 4.3 (their clients have the calls we use, but no such server was tried); Amazon EMR Serverless, whose tokens last an hour; starting Spark ourselves; inputs over 1 GB, which need Spark to read storage directly.

## 5c. Scanning the results

Results are scanned like any source: by every run before it publishes, and by hand (`POST workflows/:id/scan`) for what is published now, never for tables of a run that is still being checked. There is no other way: starting a scan on the hidden source itself is refused, since that would go past the owner. If a run ends during a scan by hand, its own scan waits for it.

The owner chooses the detectors, custom ones included, and how many rows they read (`PUT workflows/:id/scan`, `WorkflowScanService`): 200 from a random place at first, up to 10,000, or every row. They are kept on the hidden source, validated like those of uploaded files, recorded in the audit log, and not part of the versions, so a restore cannot weaken them.

The detectors of the S3 source the results are kept in are added when a scan starts (`apps/api/src/storage/storage-detectors.ts`), with that source's settings where both name one. The owner sees them and cannot take them away. Results on this server have no such source.

Findings of earlier versions stay open until somebody closes them, as with every random sample. One that fits no column keeps the result closed; its owner sets it to false positive.

PII and SECRETS cannot be switched off: rule 5 rests on them. Their settings can be changed, which gives the owner nothing new, as the owner may also reclassify a column of the result.

## 6. The chat in the editor

The same chat as beside the Data Product canvas: it proposes, the person applies, undo works, conversations are kept. It never writes by itself.

It has to know three things, and none of them from memory:

1. **The data.** It looks tables up with `suggest_data_product_inputs`, `list_queryable_tables`, `query_data` and `lookup_glossary`, as the person. The page context carries each declared input's real columns, types and masks, so it knows for example that a column arrives hashed (can be joined on) or redacted (cannot).
2. **The SDK.** The prompt contains a reference generated from the code that runs (`src/workflow/sdk.py`), not a hand-written copy. A test fails when the two differ.
3. **Whether its code works.** Before it proposes code, the API checks it, feeds any problem back, and lets it correct itself, up to 3 times:
   - _names_: its tables exist and the person may query them; every `ctx.` call exists; inputs, outputs, variables and secrets named in the code are declared or part of the same proposal;
   - _test run_: the whole notebook in the same isolated job, as the person, on what the page shows under "Runs on", saved or not. Syntax, imports and packages show here. `ctx.write` returns the columns and row count and stores nothing.

The proposal says what was checked: **test run passed** with the result's columns and row counts, **test run failed** with the last error, or **not tested** with the reason. The API writes that line, never the model. Code, inputs, outputs and packages that belong together come as one change (`set_workflow`), so they are tested, applied and undone together; `patch_fields` sets name and description. Running for real and saving stay the person's.

**Test runs are real code:** they can call outside services, for example. So in a workflow with secrets or variables the chat tests nothing until the person switches that on, beside the chat; it is off again on the next visit. Rows and values are not sent to the model from a test run, only columns, counts and errors, with secrets removed.

## 6a. Versions

Every save is kept in `workflow_versions`: the workflow as it was, who saved it and through what (`user:<id>@mcp:<token>` for an agent), when, what changed in words, and an optional note, which its owner can also write or correct later. The code asks for no commit: saving is enough. A save that changes nothing makes no version.

- A version holds everything but secret values. A secret is named when it was added, changed or removed.
- **Comparing** happens in the browser, line by line per cell, with the version before or with what is stored now ("what restoring would change"). The second leaves out what restoring leaves alone, also where the workflow runs when the Spark source of then is gone or closed to the person. What counts as the same package or the same order is shared with the API (`packages/schemas/src/workflow-versions.ts`).
- **Restoring** saves the old state as a new version, so nothing is lost. The schedule and the secrets stay as they are now, because both act by themselves. An agent that restores leaves the variables too (§6b, rule 3) and is told which ones differ.
- A run names its version. Taking over is a version too, and so is a new time for a schedule that is off.
- Workflows from before this got one version without a person when the table was created.

## 6b. Agents over MCP

Many people do not write code any more; they have an agent that does. Beside the chat (§6), which needs a provider set up in Classifyre, somebody can connect the agent they already use: Claude Code, Codex, GitHub Copilot, the Claude app, Copilot Studio or any other MCP client.

**Tools** (group `workflows`): `get_workflow_guide`, `list_workflows`, `get_workflow`, `create_workflow`, `update_workflow`, `test_workflow`, `run_workflow`, `get_workflow_run`, `list_workflow_runs`, `cancel_workflow_run`, `list_workflow_versions`, `get_workflow_version`, `restore_workflow_version`. The guide holds the SDK reference generated from the code (§6). An update is checked the way the chat's proposals are; with a problem nothing is saved and the agent is told what to correct. A call waits at most 45 seconds for a run, since clients give up after 60, and then says how to go on waiting.

**The rules:**

1. The agent acts as the person whose token it uses, through the same service as the page. Only the owner's agent changes or runs anything.
2. Even then only in a workflow where the owner switched on **Agents may edit and run this workflow**. It is off until the owner connects an agent: the panel shows it switched on and saves that with the first step (create a token, choose a connection, copy the prompt), so opening the panel alone lets nobody in. It is on in a workflow the agent created itself, and off again after a take-over. Without it an agent only reads the definition, not what cells printed. The reason: the agent's code runs with the owner's rights, secrets and schedule.
3. An agent cannot set variables, secrets or the schedule, not even by restoring a version, delete, take over, or flip that switch.
4. Automated agents, which nobody watches, never get the changing tools (`AGENT_HARD_BLOCKED_TOOLS`).
5. Every call that went through is in the activity log with the person and the token, reads included; a change also with the versions, what changed and the agent's note. The workflow's **Activity** tab shows its own.

**The page** asks every 4 seconds, while it is visible, whether something happened (`GET /workflows/:id/state`). A new version is shown at once, with the changed cells marked; when the person has unsaved changes it waits for their decision instead. An agent's test or run is followed like the person's own.

**Connecting:** the panel starts with a new connection: it creates a token that reaches this workspace only, shows it once, in full, and the setup for the chosen client with the token filled in. Somebody who has connected an agent before can choose that connection instead: there is nothing to paste again, and one that does not reach this workspace yet is let in with one click. Tokens are stored as hashes, so an old one cannot be shown. Then the panel gives a prompt with the workflow's id to paste. Checked against the clients' documentation on 2026-12-24: [Claude Code](https://code.claude.com/docs/en/mcp), [Codex](https://learn.chatgpt.com/docs/extend/mcp), [GitHub Copilot in VS Code](https://code.visualstudio.com/docs/agents/reference/mcp-configuration), [Claude connectors](https://support.claude.com/en/articles/11175166), [Copilot Studio](https://learn.microsoft.com/microsoft-copilot-studio/mcp-add-existing-server-to-agent). ChatGPT in the browser has no way to send a token, so it cannot connect until Classifyre's MCP server supports OAuth. Copilot Studio was not tried: whether it adds "Bearer" itself is not documented.

## 6c. The notebook

Learned from JupyterLab and Databricks: a cell is either written in or selected, and the same keys work (Shift+Enter, Ctrl/Cmd+Enter, A, B, D D, M, Y). Beyond that: how each cell went and how long it took, a table of contents with those states, a jump to the failed cell, folding of code and output, undo of a deleted cell, and a note when an output is older than its code. There is no kernel: running a cell runs the ones above it in a fresh process, and the notebook says so above its cells. The same cells are used for custom sources and code detectors.

## 7. Security

- Notebook code runs as the same user as the process that starts it. Checked 2026-12-23: a child could read the callback key from its parent's `/proc/<pid>/environ`, and the request file from `/tmp`. Fixed for Kubernetes jobs in `src/utils/process_secrets.py`; workflow jobs do not hold the key at all.
- **Open:** in the all-in-one image all processes share one user, so notebook code can still read what the API holds. It needs its own user there.
- The code of a workflow on Spark can read that source's token and whatever its account may read. Access to the source means trust with it. Without TLS a token is refused, by the API when the source is saved and by the job.
- Addresses that are never a Spark server, such as a cloud's metadata service, are refused in both places. `networkPolicy.cliJobs` in the chart blocks them in the network, for every job; it is off by default because workload identity needs the metadata service.
- Open-source Spark Connect does not isolate the users of one server from each other. Teams that must not see each other's rows need a server and a source each.
- Everything else a job may reach is limited only by the cluster's network policy, which is off by default.

## 8. Known limits

- Code hides how a column was made: a renamed column relies on the scan, which may sample. Its values are still masked.
- Python functions on Spark need the job's Python version (3.12) on the server; the official Spark image has 3.10.
- Results are copies. A row deleted upstream leaves them on the next run, and older versions keep it until they are removed.

## 9. Build order

| Phase | What                                                                                                                                                                           | State                                                                                                                                                                                                                                                      |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| WF0   | This document; notebook code cannot read its parent's credentials                                                                                                              | built, checked in a live scan on Kubernetes; the all-in-one image is not covered (section 7)                                                                                                                                                               |
| WF1   | Tables, API, run token, `ctx.read`, `ctx.sql`, runs                                                                                                                            | built, checked live on the skaffold stack (including an API restart in the middle of a run) and in the all-in-one image                                                                                                                                    |
| WF2   | `ctx.write`, stage, scan, publish; rules 6 and 7; lineage                                                                                                                      | built, checked live                                                                                                                                                                                                                                        |
| WF3   | Pages, schedule, Data Products built by a workflow, user docs                                                                                                                  | built, checked live, including the approval of the input owners                                                                                                                                                                                            |
| WF4   | The chat, with the SDK reference, static check and test run                                                                                                                    | built, checked live with a real model                                                                                                                                                                                                                      |
| WF5   | Versions, agents over MCP, a page that follows both, the notebook's keys and outline                                                                                           | built, checked live with an MCP client: created, corrected after a failed test, published and restored a workflow                                                                                                                                          |
| WF6   | Large tables: files instead of rows through the API (§5a)                                                                                                                      | built, checked live on the skaffold stack: 8 million rows, a masked table of 487 MB with the API's memory unchanged; a cancel during a read and the all-in-one image are not checked yet                                                                   |
| WF7   | Running on Spark (§5b)                                                                                                                                                         | built, checked live against Spark 4.3.0 behind TLS and a token: 8 million masked rows in 2 to 5 minutes, five such runs in a row, a client of 4.1.4, an API restart in the middle, a cancel, a Spark that restarted or is down. Databricks was never tried |
| Later | Start after a scan or another workflow; export and import with input mapping, then templates; OAuth for the MCP server; writing to a customer's warehouse; incremental results |                                                                                                                                                                                                                                                            |

## 10. Acceptance

- Owner loses access: the run stops. Somebody else cannot edit or run. An owner with clear access still gets masked values. Restricted columns are absent.
- An undeclared input, an expired token and a finished run are refused. An oversized read fails.
- A failed scan keeps the old version. A stricter mask closes the result. A workspace-wide reader cannot see it.
- The chat: given a question about data that exists, it finds the tables, proposes code whose test run passed, and applying and running it publishes a result. Given code that fails, it corrects it or says it is not tested.
- An agent without the switch, or with somebody else's token, changes nothing. With it, its save shows on the open page, and never replaces unsaved changes by itself.
- On Spark: a masked column arrives masked, a wrong token and another version are named, an owner without access to the source is refused, and the source cannot be scanned or deleted while in use.
- Live on the skaffold stack with a real model, including an API restart in the middle of a run.
