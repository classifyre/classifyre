# Objects

What people work with. Each entry says how the object is shown, so a card, a table and a page agree. The order of fields is binding: leave fields out where space is short, never reorder them.

**How they connect**

```mermaid
graph LR
  Source -->|scan finds| Asset
  Source -->|has| Scan
  Detector -->|reports| Finding
  Asset -->|has| Finding
  Workflow -->|builds| Asset
  Workflow -->|runs on| Source
  Asset -->|feeds| DataProduct[Data Product]
  Workflow -->|builds| DataProduct
  DataProduct -->|publishes| Metric
  Term -->|gives meaning to| Metric
  Term -->|gives meaning to| Asset
  Term -->|gives meaning to| Finding
  Inquiry[Watch] -->|matches| Finding
  Inquiry -->|feeds| Incident
  Incident -->|collects| Finding
  Incident -->|affects| Source
  Incident -->|affects| Workflow
  Incident -->|affects| DataProduct
  Agent[Automated agent] -->|reviews| Finding
```

**In every entry**

- **Name first.** The name is the link to the record. An id is never a name while there is a better one.
- **Time last** among the facts, then row actions at the end.
- **Statuses** are listed in the order of their life. Their colours come from one tone map per object, never from the screen.
- **Actions** list the main one first. Destructive ones come last, ask first, and say what is lost.

## Source

A connected system: a database, a bucket, Confluence.

- **Has:** assets, scans, findings, detectors, a schedule, owners
- **Fields:** name · type · status of the last scan · its numbers (new, updated, findings) · last scan · created
- **Status:** that of its latest scan
- **S3, PostgreSQL and Databricks sources can also be written to:** they keep results of workflows, S3 uploaded files too, in a folder or schema of their own that scans skip. Its Overview names what is kept there and lets managers open it for workflows; its assets, findings and connections include the results, its scans do not. Its detectors read them too. It cannot be deleted while it holds any
- **Actions:** run scan · open incident, or go to the open one · follow or mute · edit · full rescan · purge findings · purge assets · delete
- **A source that runs code, called a Spark engine,** holds no data itself and is never scanned. It is added and edited in one short form with a test (`engines/engine-form.tsx`), without detectors, schedule or sampling, also from where a workflow or Data Product asks for one (`engines/add-engine.tsx`). **Has:** the workflows that run on it, each with a link to its results, which are shown where they are kept. **Fields:** name · type · address · version · created; address and version only for people who can change it, like every configuration. **Status:** "Runs code". **Actions:** test connection · edit · delete, which is refused while a workflow runs on it
- **The results of a workflow** are a source of their own, found from the workflow, the source they are kept in or an asset, never in the list of sources. It links back to the workflow; edit, delete and run scan are done there. It cannot be selected for a bulk change, and neither can a Spark source
- **Code:** `sources-table.tsx`, `/sources/[id]`, `engine-source-view.tsx`

## Scan

One pass over a source. The code calls it a `runner`.

- **Belongs to:** a source. **Has:** assets, findings, a log
- **Fields:** started · source · status · trigger · duration · assets · findings
- **Status:** pending → running → completed / warning / error / stopped
- **Actions:** stop · go to the older or newer one. The next scan is started from the source above it
- **Page:** inside its source (`/sources/[id]/scans/[scanId]`), or inside the workflow whose results it read: header and tabs of the owner stay, Scans is the open tab. Link with `scanPath` or `workflowScanPath`; `/scans/[id]` is for links that know only the scan
- **Exception to "name first":** a scan has no name; its start time stands in for one, below the name of its source
- **Lists:** the Scans tab of `/sources` (all) and of `/sources/[id]` (that source only, without the source column and filter); the Scans tab of `/workflows/[id]` (its results). A scan is started from its source, one of a workflow's results from the workflow
- **Code:** `scans-view.tsx`, `runners-table.tsx`, `runner-status-badge.tsx`, `scans/`, `sources/source-header.tsx`

## Asset

A table, file, page or message found in a source, or built by a workflow or Data Product.

- **Belongs to:** a source. **Has:** findings, columns, terms, quality rules, an owner and stewards, connections
- **Fields:** name · governance status · quality · source type · asset type · status · detectors · top findings · priority · finding statuses · last scanned · updated
- **Status, two of them:** scan status (new, updated, unchanged, deleted) and governance status (ungoverned, draft, certified, deprecated, retired). Always label which one is meant
- **Actions:** open source · follow or mute · request access · add to an incident
- **Code:** `assets-table.tsx`, `asset-metadata-card.tsx`, `governance/governance-badge.tsx`

## Finding

Something a detector found in an asset.

- **Belongs to:** an asset, and through it a source; a detector. **In:** incidents
- **Fields:** category · finding type · asset · source · matched content · priority · status · confidence · detected
- **Status:** open → resolved / false positive / ignored
- **Actions:** change status · change priority · add to an incident
- **Take care:** matched content is the personal data or secret itself. Show it only through `matched-content-block.tsx`, never in a title, an address, a toast or analytics
- **Code:** `findings-table.tsx`, `finding-detail-drawer` and `severity-badge` in `packages/ui`

## Detector

A rule or model that reports findings. Built-in ones are chosen on a source; the Detectors page lists **custom** ones only.

- **Has:** findings, tests, training runs. **Used by:** sources
- **Fields:** name · type · status · sources · updated
- **Actions:** train · test · edit · delete
- **Code:** `custom-detectors-table.tsx`, `detector-type-badge.tsx`

## Tag

> **Planned,** not in the app yet: [PRD TAG](../../../docs/prd/tags/README.md). Today a tag is a detector of type Tag that only notebooks can set, and its value is a finding.

A fact people record about the data, with a fixed kind of value: "Department: Finance", "Keep for: 10 years".

- **Set on:** assets, columns, Data Products, links between assets. **Set by:** a person or a notebook. What a person set counts, and no scan changes it
- **Kinds:** just a label · one choice · several choices · business value (email, period, country) · basic value · pattern · JSON. Chosen first, and fixed once the tag is used
- **Fields:** name · kind · status · where it is used · updated. Where it is set: name · value · who set it, or "from a scan" · when
- **Status:** active → off. A value is right or "No longer allowed"
- **When a notebook says something else:** a second, quiet line, "Scan says: Retail"
- **May protect:** a tag with a level masks the columns it is on. The word and the shield stand beside its name, never the shield alone
- **Actions:** set · change · remove · use what the scan says. The tag itself: edit · switch off · delete, which names how often it is used
- **Not a term:** a term says what something means, a tag records a fact about it
- **Code:** will be `components/tags/`; the list stays `custom-detectors-table.tsx`

## Data Product

Tables made ready for others to use, with a contract and masks that stay on.

- **Has:** output ports, metrics, versions, access grants and requests, domains (terms). **Reads:** assets, other Data Products
- **How it is built:** live query, a workflow, or elsewhere. Chosen once, the same for all its ports. Its tables may come from several workflows; one that builds another product is listed, but cannot be chosen (`create/workflow-picker.tsx`). A port built by a workflow names it, what it runs on and its last run, and says when it still waits for the first one
- **Fields:** name · what it reads · status · domains · how it is built · ports · owner · version · updated
- **Status:** proposed → draft → active → deprecated → retired. Health (healthy, degraded, blocked, unavailable) is a second, separate badge
- **Actions:** request access · open incident, or go to the open one · follow or mute · edit · add output port · publish next version (also from the page of a draft whose workflow made its table) · lifecycle and certify · take along as standard files (ODPS with its contracts; metrics, business objects and mapping as Ossie)
- **Code:** `data-products/data-products-table.tsx`, `data-product-storefront.tsx`, `data-product-badges.tsx`, `standard-files-dialog.tsx`

## Metric

One number with one agreed calculation, such as net revenue. It belongs to a Data Product and is published with it.

- **Has:** a calculation (simple, or a formula in SQL), a meaning, at most one term. **Belongs to:** one output port, or several for a formula. **Needs:** a key on every table it uses, and links that lead to one
- **Fields:** metric · meaning · table · unit · for you
- **For you:** ready → ready, your rows (a row rule applies) → not with your access (a masked column) → no access. It says what this person gets, never what is hidden from them. In the draft also: new, changed, removed
- **Where:** the Metrics tab of its Data Product, as a list or in *Try it*; a row opens in place (`?metric=`), adding and editing have a page of their own
- **Actions:** try it · add · edit · remove · suggest · ask AI · check · publish metrics · check the keys on every scan (makes a quality rule) · open in Query · import · export · copy the call
- **Code:** `data-products/metrics/metrics-tab.tsx`, `metrics-table.tsx`, `metric-details.tsx` (the open row), `metric-explorer.tsx` (Try it), `metric-editor-page.tsx`, `watch-keys.tsx`, `metrics-import-dialog.tsx`

## Workflow

Someone's own Python that reads tables they may query and builds new ones.

- **Has:** a notebook, inputs, outputs (assets), each drawn on a canvas of its own, runs, detectors and scans of its results, versions, a schedule. **Runs as:** its owner. **Runs on:** Classifyre, or a Spark source; asked only where there is one to choose. **Keeps results in:** a bucket, database or catalog of an S3, PostgreSQL or Databricks source; asked once it has an output. **Builds:** at most one Data Product; **Make it a Data Product** on its page starts one or adds to one (`make-data-product.tsx`)
- **Tables:** the canvas of an output writes the cell that builds it, until somebody edits that cell; then it only offers to replace it. Inputs come from the canvases, more can be added below. Columns are optional; once set, every run is checked against them. A workflow may have no tables at all
- **A run:** status · in use · when, and who started it · how long · ran as · version · rows written or why it failed · **Logs**: what each cell printed, only for the person it ran as (`workflow-run-log.tsx`)
- **A version:** note or what changed · version number · who, and through which agent · when. Every save is one; a run names the version it ran
- **Fields:** name · what it builds · last run · schedule · owner · updated
- **Below its name:** who it runs as · what it runs on · its results: assets, findings, connections (`workflow-facts.tsx`)
- **Run status:** pending → running → checking → success / error / cancelled. Pending means it waits for other workflows to finish, and the page says so
- **Actions:** run · test · open incident, or go to the open one · follow or mute · stop · save · scan the results · choose detectors · connect an agent · restore a version · take over
- **Without a schedule** it says "Manual only", as a source does
- **Code:** `workflows/workflows-table.tsx`, `new-workflow-page.tsx`, `workflow-page.tsx`, `workflow-tables.tsx`, `workflow-canvas.tsx`, `workflow-scans.tsx`, `workflow-versions.tsx`, `connect-agent.tsx`, `workflow-run-badge.tsx`

## Incident

Something is wrong with the data: what it affects, the evidence, and how it was resolved.

- **Has:** affected sources, workflows and Data Products, findings, evidence, hypotheses, watches, leads, threads, an assignee
- **Fields:** priority · opened automatically · status · title · description · what it affects (the failing first) · numbers (findings, assets, hypotheses, watches) · assignee · updated. On the card, priority and status sit above the title, over the picture of the board
- **Status:** open → in progress → resolved → archived
- **An affected object** is failing, recovered, listed (nothing was wrong since it was added) or deleted. Its card shows icon · name · what is wrong · since when · state; its signals open in a drawer
- **Built on it:** below what is affected, the Overview panel lists workflows and Data Products that use something still failing and are not on the incident: icon · name · what it uses · add. It suggests; only a person or a signal adds
- **Opens** by hand, or by itself when scans or scheduled runs keep failing, a Data Product is unhealthy or findings rise suddenly (Settings, General). It resolves itself after recovery only while nobody has touched it
- **Actions:** open the board · add evidence · add what it affects · take snapshot · export · resolve
- **Code:** `cases/case-card.tsx`, `incidents/`, `case-board/`, `case-status-badge.tsx`

## Watch

A saved question that keeps matching findings as they arrive.

- **Matches:** findings. **Feeds:** incidents
- **Fields:** title, with its scope underneath · matches (and how many are new) · incidents · status · updated
- **Status:** active → archived
- **Actions:** add matches to an incident · edit query · re-scan · archive · delete
- **Code:** `inquiries-table.tsx`, `inquiry-form.tsx`

## Term

A word with an agreed meaning: a **concept** (Customer) or an **entity** (ACME GmbH).

- **Has:** broader and narrower terms, a scheme, bindings, mentions. **Given to:** assets, findings, Data Products
- **Fields:** term · scheme · type · labels · where it is used · status
- **Status:** draft → approved → deprecated
- **Actions:** approve · edit · bind · merge · show on map · deprecate. All terms: import and export as CSV or SKOS; business objects also as Ossie
- A concept is a **word**, a **business object** (Customer) or a **value type** (Customer number); the badge beside the name says so, a word has none
- A business object **has** properties, its own and those of its broader objects, and is **held by** tables of Data Products. One of the properties tells one from another; without it the object stays a draft
- Rules that came with an imported file are shown on the Properties tab and exported again. Nobody runs them
- **Code:** `glossary/terms-panel.tsx`, `glossary/glossary-ui.tsx`, `glossary/model/`

## Automated agent

An AI worker that reacts to events and leaves review items. It lives in the settings.

- **Has:** a trigger, a scope, tools, an owner, review items
- **Fields:** name · status · trigger · scope · owner · last ran
- **Status:** active → paused; stopped when its owner loses access
- **Actions:** test · edit · pause · delete
- **Code:** `agents/workspace-agents-tab.tsx`, `agents/agent-badges.tsx`

## Around them

- **Workspace:** the walls around all of the above. In code: _namespace_. Filed under **categories**.
- **Tenant:** the organisation that owns workspaces.
- **Connections:** SQL connections, MCP connections and webhooks let other tools in or out. Always say which kind.
