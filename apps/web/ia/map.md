# Map

Where everything is. Checked against the code by `lib/ia-map.spec.ts`: change a page, the sidebar or a settings tab, and change its row here.

## Where does it go?

Take the first answer that fits:

1. **It describes one record** → a section or tab on that record's page.
2. **It is another way to see an existing list** → a tab, filter or saved view on that list.
3. **It is a step of an existing task** → inside that task, as a step, drawer or dialog.
4. **It is set once and rarely changed** → a settings tab. For the whole tenant: `/tenant`. For one person: the account menu.
5. **It is a new object people come back to daily** → its own list page. A sidebar entry needs a person's decision.

A page's address is the plural object, then the record: `/assets`, `/assets/[id]`, `/assets/[id]/edit`, `/assets/new`. A tab is `?tab=`. An address that moves keeps a redirect.

## Sidebar

In this order. An entry is hidden from people who lack the capability.

| Group        | English             | German              | Address          | Capability          |
| ------------ | ------------------- | ------------------- | ---------------- | ------------------- |
| Intelligence | Dashboard           | Dashboard           | `/dashboard`     | `asset.view`        |
| Intelligence | Data Products       | Datenprodukte       | `/data-products` | `data_product.view` |
| Intelligence | Assets              | Assets              | `/assets`        | `asset.view`        |
| Intelligence | Findings            | Befunde             | `/findings`      | `finding.view`      |
| Intelligence | Query data          | Daten abfragen      | `/query`         | –                   |
| Pipeline     | Sources             | Quellen             | `/sources`       | `source.view`       |
| Pipeline     | Workflows           | Workflows           | `/workflows`     | `workflow.view`     |
| Pipeline     | Custom Detectors    | Custom-Detektoren   | `/detectors`     | `detector.view`     |
| Pipeline     | Entities & glossary | Entitäten & Glossar | `/glossary`      | `glossary.view`     |

**Planned** ([PRD TAG](../../../docs/prd/tags/03-web.md)): *Custom Detectors* becomes **Detectors & tags**, in German *Detektoren & Tags*. Same place, same address. Tags are a view of that list and get no entry of their own; `/detectors/new?type=tag` creates one. Approved with the plan on 2027-01-02, changed here and in the table together with the code.

- **Intelligence:** where you start, what the data is and what was found in it.
- **Pipeline:** what feeds and shapes it. Scans have no entry: they are a tab of Sources, which is also the entry marked on a scan's page.

The header holds what is not a place in the workspace: language, theme, notifications, documentation, settings, account. At the foot of the sidebar, apart from the groups:

- **Incidents** (`/incidents`, `case.view`): what needs somebody now, whichever part of the workspace it came from.
- **All workspaces:** a way out, not a destination.

## Pages in a workspace

Types are explained in [patterns.md](patterns.md).

| Address                            | Type     | Shows                                                                                                                                                                                                                           |
| ---------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`                                | redirect | the dashboard                                                                                                                                                                                                                   |
| `/dashboard`                       | overview | the data you answer for: governance, quality, Data Products, what waits on you                                                                                                                                                  |
| `/data-products`                   | list     | Data Products, as cards or a table                                                                                                                                                                                              |
| `/data-products/new`               | form     | first how it is built (live query, workflow, workflow on Spark, elsewhere), then create or propose a Data Product, or add an output port; a new workflow is made in the same form, or tables of several existing ones are taken |
| `/data-products/[id]`              | record   | a Data Product: overview, output ports, metrics, access, activity, versions                                                                                                                                                     |
| `/data-products/[id]/edit`         | form     | the design of a Data Product                                                                                                                                                                                                    |
| `/data-products/[id]/metrics/new`  | form     | a new metric: basics, calculation, display, check                                                                                                                                                                               |
| `/data-products/[id]/metrics/[metricId]/edit`| form     | a metric in the draft, with the same steps                                                                                                                                                                                      |
| `/data-products/[id]/build`        | redirect | the edit page                                                                                                                                                                                                                   |
| `/assets`                          | list     | assets: map (Explore), governed, raw                                                                                                                                                                                            |
| `/assets/[id]`                     | record   | an asset: overview, governance, findings, connections, activity, data                                                                                                                                                           |
| `/query`                           | tool     | SQL over the tables you may read                                                                                                                                                                                                |
| `/incidents`                       | list     | incidents, filtered by what they affect or by those that opened by themselves; watches as a tab                                                                                                                                 |
| `/incidents/new`                   | form     | open an incident: details, what is affected, watches, evidence, clean-up                                                                                                                                                        |
| `/incidents/[id]`                  | canvas   | an incident as a board with drawers                                                                                                                                                                                             |
| `/incidents/[id]/edit`             | redirect | the incident with its overview open                                                                                                                                                                                             |
| `/incidents/[id]/evidence/add`     | form     | add findings to an incident                                                                                                                                                                                                     |
| `/incidents/watches/new`           | form     | a new watch                                                                                                                                                                                                                     |
| `/incidents/watches/[id]`          | record   | a watch: matches, history                                                                                                                                                                                                       |
| `/incidents/watches/[id]/edit`     | form     | a watch's question                                                                                                                                                                                                              |
| `/findings`                        | list     | findings, with counts by priority and a trend                                                                                                                                                                                   |
| `/findings/[id]`                   | record   | a finding                                                                                                                                                                                                                       |
| `/sources`                         | list     | connected systems; the scans of all of them as a tab                                                                                                                                                                            |
| `/sources/new`                     | form     | connect a source                                                                                                                                                                                                                |
| `/sources/[id]`                    | record   | a source: overview, scans, findings, governance, assets, connections, data; an S3, PostgreSQL or Databricks source also shows results of workflows kept in it; one that runs code (Spark): overview, activity                   |
| `/sources/[id]/edit`               | form     | a source's settings                                                                                                                                                                                                             |
| `/sources/[id]/scans/[scanId]`     | record   | a scan, inside its source: overview, assets, logs; to the older and newer scan                                                                                                                                                  |
| `/workflows`                       | list     | workflows                                                                                                                                                                                                                       |
| `/workflows/new`                   | form     | name a workflow, draw its tables on a canvas, choose what it runs on, where results are kept and its schedule                                                                                                                   |
| `/workflows/[id]`                  | record   | a workflow: notebook, inputs and outputs, runs, scans, versions, activity, settings                                                                                                                                             |
| `/workflows/[id]/scans/[scanId]`   | record   | a scan of the workflow's results, inside the workflow                                                                                                                                                                           |
| `/detectors`                       | list     | custom detectors                                                                                                                                                                                                                |
| `/detectors/new`                   | form     | create a custom detector                                                                                                                                                                                                        |
| `/detectors/[id]`                  | record   | a custom detector: overview, results                                                                                                                                                                                            |
| `/glossary`                        | list     | terms: map (taxonomy, network, model), concepts, entities, schemes, unbound vocabulary, proposals                                                                                                                               |
| `/glossary/terms/[key]`            | record   | a term: overview, mentions, properties, evidence, bindings, incidents and watches, activity                                                                                                                                         |
| `/scans`                           | redirect | the Scans tab of sources (old address), filters kept                                                                                                                                                                            |
| `/scans/[id]`                      | redirect | the scan inside its source or workflow; the address in notifications and webhooks                                                                                                                                               |
| `/notifications`                   | list     | your notifications; Preferences as a tab: what you are told, in the app or by email, and what you follow                                                                                                                        |
| `/settings`                        | settings | the workspace's settings, one tab each                                                                                                                                                                                          |
| `/settings/agents/new`             | form     | create an automated agent                                                                                                                                                                                                       |
| `/settings/agents/[id]`            | record   | an automated agent                                                                                                                                                                                                              |
| `/settings/agents/[id]/edit`       | form     | an automated agent's settings                                                                                                                                                                                                   |
| `/settings/ai/providers/new`       | form     | add an AI provider                                                                                                                                                                                                              |
| `/settings/ai/providers/[id]/edit` | form     | an AI provider                                                                                                                                                                                                                  |
| `/discovery`                       | redirect | the dashboard (old address)                                                                                                                                                                                                     |
| `/explore`                         | redirect | the Explore tab of assets (old address)                                                                                                                                                                                         |
| `/fingerprints`                    | redirect | the asset map, coloured by duplicates (old address)                                                                                                                                                                             |
| `/duplicates/[[...path]]`          | redirect | the same map, one pair, or the settings (old address)                                                                                                                                                                           |

## Settings tabs

| Tab               | English         | Holds                                                                                               |
| ----------------- | --------------- | --------------------------------------------------------------------------------------------------- |
| `general`         | General         | workspace details, version, language and time, data query, Data Products, automatic incidents, scan limits, Hugging Face |
| `agents`          | Agents          | automated agents                                                                                    |
| `ai`              | AI & Models     | providers, embedding model, semantic index                                                          |
| `mcp`             | MCP Connections | connections of AI assistants                                                                        |
| `webhooks`        | Webhooks        | the tenant webhooks that cover this workspace                                                       |
| `sql-connections` | SQL connections | database logins for BI tools                                                                        |
| `duplicates`      | Duplicates      | how duplicates are found                                                                            |
| `workers`         | Workers         | pause the workspace, worker queues                                                                  |
| `cleanup`         | Cleanup         | feature switches, data clean-up                                                                     |
| `access`          | Access          | public workspace, who may do what                                                                   |
| `activity`        | Activity        | audit history                                                                                       |

## Pages outside a workspace

| Address                               | Type     | Shows                                   |
| ------------------------------------- | -------- | --------------------------------------- |
| `/`                                   | list     | workspaces, grouped by category         |
| `/namespaces/categories`              | list     | workspace categories                    |
| `/namespaces/categories/[categoryId]` | record   | a category and its workspaces           |
| `/account/mcp`                        | settings | your MCP connections, across the tenant |
| `/tenant`                             | settings | the tenant: access, activity            |
| `/tenant/webhooks`                    | list     | the tenant's webhooks                   |
| `/tenant/webhooks/new`                | form     | add a webhook                           |
| `/tenant/webhooks/[id]`               | record   | a webhook and its deliveries            |
| `/tenant/webhooks/[id]/edit`          | form     | a webhook's settings                    |
| `/platform`                           | settings | all tenants, for operators              |
| `/docs`                               | overview | the way into the documentation site     |
