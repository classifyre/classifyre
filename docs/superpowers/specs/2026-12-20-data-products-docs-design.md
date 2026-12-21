# Data Products User Documentation Rewrite — Design

**Date:** 2026-12-20  
**Scope:** `apps/documentation` (Data Products section rewrite, visual assets, sidebar/redirects, and cross-page terminology cleanup)

## 1. Intent & Why

Data Products is a major new Classifyre capability spanning design-first proposals, a visual ER/result-table builder with an in-app AI canvas chat, External Data Products (dbt, Databricks, Spark, Airflow), upstream owner consent and team-move re-approval, strict-floor masking and restricted-column protection, safe major versioning with blast-radius checks, deprecation/sunset automation, and Bitol ODPS v1.1.0 / ODCS v3.2.0 / MCP open standards.

Today, `apps/documentation/docs/data-products/` has only 4 brief pages (`index.mdx`, `ports-and-governance.mdx`, `external-data-products.mdx`, `odps-and-contracts.mdx`) with no screenshots or flow visuals, missing coverage of the Canvas Result Table and In-App AI Chat, and stale terminology (`shared datasets`, `data request`, `governed dataset`) remaining in global site metadata and neighboring docs.

We need a complete, user-facing rewrite organized around **what users want to do** (discover, propose, design visually with AI, bind external tables, govern/approve, consume/version, and export/import open standards), fast for humans to scan and optimized for search engines (Google Search + Google Images) and AI assistants (`llms.txt` / `.md`).

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- Replace the current 4-page Data Products section with a **7-page, task-oriented manual** grounded 100% in the real implemented UI labels, routes, API endpoints, MCP tools, and guardrails on `feat/data-products`.
- Cover every core component, open standard (Bitol ODPS v1.1.0, ODCS v3.2.0, MCP), persona walkthrough (Business Analyst / Consumer, Data Engineer / Publisher, Data Owner / Steward), and high-SEO "Why can't I…?" troubleshooting question.
- Pair written walkthroughs with **real UI screenshots** captured from a clean, business-named showcase workspace (realistic team and user names — never dev slugs or `admin` avatars) and **5 branded static `.webp` flow diagrams** (zero Mermaid) with descriptive kebab-case filenames, rich `alt` text, and captions.
- Keep the interactive `<VisualSchemaDemo scene="data-product" />` component on the Visual Builder & AI page.
- Enforce 100% consistent terminology and clean up remaining stale references (`shared datasets`, `data request`, `governed dataset`) across `apps/documentation`.
- Preserve URL continuity with client redirects for retired legacy routes (`/data-products/ports-and-governance`, `/data-requests`, `/shared-datasets`) and pass `docusaurus build` with zero broken links or broken anchor warnings.

### Non-Goals
- No videos or animated GIFs (videos will be produced separately in `apps/studio` for blog posts).
- No changes to product runtime code (`apps/web`, `apps/api`, `apps/cli`) or auto-generated catalogs (`src/_generated/*.json`).
- No rewrite of unrelated documentation sections beyond targeted cross-link, template-reference, and stale-terminology fixes.

### Anti-Goals
- **No Mermaid diagrams** in the Data Products section.
- **No inline `<svg>` or raw `<figure>` JSX in MDX** — `apps/documentation/src/plugins/llms-rehype.ts` strips `<svg>` tags when generating `llms.txt` and per-page `.md` files, and raw `<figure>` JSX can serialize awkwardly into Markdown. Use **standard Markdown image syntax** (`![Descriptive alt text](./images/filename.webp)`) followed by an italic caption line (`*Caption explaining the diagram or screen.*`), which preserves full image indexing for Google Images (`max-image-preview:large`), applies the theme's built-in hairline border (`docusaurus-theme.css`), and serializes cleanly into `llms.txt` and per-page `.md` files.
- **No backend-centric architecture prose or invented UI labels** — every bolded UI label, filter option, status badge, capability key, endpoint, and limit must match the real codebase.
- **No dev-looking screenshots** — never expose test workspace names (`dp-round-two`, `smoke_*`) or `admin` avatars in public documentation screenshots.

## 3. Approaches Considered

1. **Approach A — 7-Page Task-Oriented Manual with Dedicated Visual Builder & AI Page (Chosen):**
   Follows the marketing brief's 6 task pages and gives the Canvas Result Table, Suggested/auto-linking, and Ask AI canvas chat their own dedicated page (`visual-builder-and-ai.mdx`), while embedding persona scenarios on the task page where users look for them.
   - *Trade-off:* 7 sidebar items instead of 6, in exchange for tighter per-page focus, cleaner SEO intent per page, and full room for visual builder screenshots.
2. **Approach B — Strict 6-Page Marketing Structure:**
   Folds Visual Builder, Result Table, and Ask AI into `creating-and-proposing.mdx`.
   - *Trade-off:* Shorter sidebar, but `creating-and-proposing.mdx` becomes overly long and mixes lifecycle/proposal workflows with deep visual canvas + AI mechanics.
3. **Approach C — 6 Core Pages + Dedicated `scenarios.mdx` Cookbook:**
   Moves all persona walkthroughs and troubleshooting onto a separate cookbook page.
   - *Trade-off:* Splits "how to do X" away from the page explaining X, causing duplication or extra navigation hops.

**Decision:** **Approach A**, approved with static `.webp` screenshots and `.webp` flow diagrams.

## 4. Information Architecture (7 Pages)

All files live in `apps/documentation/docs/data-products/` with co-located `.webp` images in `apps/documentation/docs/data-products/images/`.

```text
Data Products (category, link: data-products/index)
├── 1. Overview & Concepts         (index.mdx)
├── 2. Creating & Proposing        (creating-and-proposing.mdx)
├── 3. Visual Builder & AI Canvas  (visual-builder-and-ai.mdx)
├── 4. External Data Products      (external-data-products.mdx)
├── 5. Governance, Consent & Trust (governance-and-trust.mdx)
├── 6. Consuming & Versioning      (consuming-and-versioning.mdx)
└── 7. Open Standards: ODPS & ODCS (odps-and-contracts.mdx)
```

### Page-by-Page Blueprint

#### Page 1: `index.mdx` — Data Products Overview & Concepts
- **Frontmatter:** `title: Data Products`, `sidebar_label: Overview & Concepts`, SEO `description` & `keywords`.
- **Opening 2-sentence plain-English definition:** What a Data Product is (ready-to-use governed data with an owner, contract, strict-floor masks, and one SQL address `products.<slug>.<port>`), who it serves (analysts, data engineers, data owners, AI agents), and the standards behind it (PostgreSQL SQL Gateway, MCP, Bitol ODPS v1.1.0 & ODCS v3.2.0).
- **Sections:**
  - **How a Data Product differs from a Catalog table and a Governed Asset** (3-column comparison table + `data-product-architecture-flow.webp`).
  - **Two ways a Data Product is built** (**In Classifyre / Live SQL** vs. **Elsewhere / Built elsewhere** external tables — side-by-side table, noting build kind is fixed at creation).
  - **Core building blocks** (Output Ports `products.<slug>.<port>`, Input Ports & derivation, Domains from the Glossary `Domains` vocabulary, and the Three Roles kept strictly separate: **Owning team**, **Owner & Stewards**, **Reader groups**).
  - **Where Data Products appear in Classifyre** (Storefront filters: Search, **Domain**, **Badge**, **Health**, **All / Mine**, **Lifecycle**, sort by **Most used / Rising / Newest / Name**, Card grid / Table view, **Built elsewhere** badge; Dashboard **Data Products** summary card, **Your Data Products** (`Mine`), and **Waiting on you**; plus the 5 product detail tabs: **Overview**, **Output ports**, **Access**, **Activity**, **Versions**).
  - **Where to go next** (task-routing table linking to pages 2–7).
- **Visuals:** `data-product-architecture-flow.webp`, `storefront-overview.webp`, `product-detail-overview.webp`.

#### Page 2: `creating-and-proposing.mdx` — Creating & Proposing a Data Product
- **Frontmatter:** `title: Creating & Proposing a Data Product`, `sidebar_label: Creating & Proposing`, SEO `description` & `keywords`.
- **Opening 2-sentence plain-English summary:** How any viewer proposes a Data Product without access to raw tables, how publishers claim or build Live SQL products in four guided steps (or in 1 click from the SQL Workbench / Visual Schema), and how products move through lifecycle states.
- **Sections:**
  - **Three ways to start** (Storefront **New Data Product** / **Propose a Data Product**, SQL Workbench **Publish as Data Product**, Visual Schema **Start a Data Product**).
  - **Propose a Data Product without raw table access** (design-first analyst scenario: choose **No team yet, propose it** under **Owning group**, draft columns/tables on the canvas even on locked tables, click **Propose**; how publishing teams see it in **Dashboard → Waiting on you → Proposed Data Products without a team** and click **Claim**; mention optional **Data Product Proposal Triage** automated agent).
  - **Publish a Live SQL Data Product from the SQL Workbench in 1 minute** (write or test query in **Query data**, click **Publish as Data Product**, complete **Basics**, **Design**, **Access**, **Review**, click **Publish Data Product** or **Save and ask for approval**).
  - **Create and edit a Data Product step by step** (4-step **New Data Product** flow: **Basics**, **Design**, **Access**, **Review** vs. 4-step **Edit** flow: **Basics**, **How to use it** — `Intended audience`, `Tags`, `Freshness target`, `Support channel`, `Instructions for AI agents and consumers`, `Limits, one per line` — **Design**, **Review**; autosave & optimistic locking `Reload` banner; **Save details** vs. publishing a draft).
  - **Organize products with Domains and glossary terms** (picking multiple domains from the `Domains` vocabulary, first = main domain, inline creation, delete protection).
  - **Manage lifecycle states** (table + `data-product-lifecycle-flow.webp`: **Proposed**, **Draft**, **Active**, **Deprecated**, **Retired**; note Data Products are retired, never deleted).
- **Visuals:** `data-product-lifecycle-flow.webp`, `create-basics-step.webp`, `product-review-step.webp`.

#### Page 3: `visual-builder-and-ai.mdx` — Visual Builder & AI Canvas
- **Frontmatter:** `title: Visual Builder & AI Canvas`, `sidebar_label: Visual Builder & AI Canvas`, SEO `description` & `keywords`.
- **Opening 2-sentence plain-English summary:** How to design Live SQL Output Ports visually on the Data Product canvas using the Result table contract, automatic table/link suggestions, bidirectional SQL editing, 20-row live preview, and the read-only in-app AI canvas chat.
- **Sections:**
  - **Try the interactive canvas** (`<VisualSchemaDemo scene="data-product" height={430} />`).
  - **Start from the Result table or from your data** (Result table as the port's contract: **Add a column, or paste a list**, `needs a source`, **Link columns** & **Which one?** disambiguation, drag-to-reorder rows to order `SELECT`, contract enforcement at publish with inline-code problem messages, and publishing descriptions & glossary terms into column notes / ODCS / MCP).
  - **Find tables automatically with Suggested and the Catalog rail** (**Suggested** tab reasons: name/description match, semantic search, foreign key, lineage, shared key column, plus **Ask AI** re-ranking; Catalog rail's 3 groups: **Catalog**, **Governed assets**, **Data Products** with consent status marks; **Data Product lineage** & **Column lineage** overlays).
  - **Connect tables, calculate columns, and sync with SQL** (**Find links** & suggested dashed links, right-click **Calculate**: `Count rows`, `Count distinct`, `Sum`, `Average`, `Minimum`, `Maximum`, **Formula…**, automatic `GROUP BY` chip, Filter/Sort/Limit/Distinct chips; bidirectional **View SQL** tab, extra SQL clauses preserved, typed-SQL mode for `WITH`/`UNION`/subqueries + **Rebuild from canvas**; honest limits callout: up to 12 tables, 8 sources, 48 joins, 200 result columns).
  - **Preview 20 rows before publishing** (**Preview** on Result, **Peek rows** on any table, **Changed since this ran** staleness badge, **Run again**, and **Try it** on the Review step — always running with your own rights and masks).
  - **Design faster with the in-app AI chat** (non-modal **AI chat** overlay via **Ask AI** — exclusive to the Data Product canvas, needs **In-app AI** provider + `agent.use`; triggers: **Fill with AI**, **Describe with AI**, **Describe all with AI**, **Find sources for N**, **Ask AI about this table**; **Ask next** and **Ask for a change** chips; read-only MCP lookup + explicit **Proposed change** cards with line-by-line SQL diff, **Apply** / **Not this** / **Undo** / **Redo**, **Save as draft** / **Publish** on its own turn; **reload-safe Undo** that persists across page reloads on the same product and warns **Changed since** → **Undo anyway** before overwriting newer manual edits; **Earlier** per-product history & draft carryover).
- **Visuals:** Interactive `<VisualSchemaDemo scene="data-product" />`, `visual-builder-canvas-result.webp`, `visual-builder-preview-panel.webp` (or `visual-builder-ai-chat.webp` when In-app AI is active).

#### Page 4: `external-data-products.mdx` — External Data Products
- **Frontmatter:** `title: External Data Products`, `sidebar_label: External Data Products`, SEO `description` & `keywords`.
- **Opening 2-sentence plain-English summary:** How to publish an existing table built in dbt, Databricks, Spark, Airflow, or another pipeline as a governed Data Product at `products.<slug>.<port>` with explicit column selection, automatic upstream lineage/masking, schema drift checks, and certification rules.
- **Sections:**
  - **When to use an External Data Product** (table already built elsewhere, scanned & queryable in Classifyre; ports of other Data Products cannot be bound as external targets, **but Live SQL Data Products can chain on top of an External Data Product**, carrying upstream lineage masks, restrictions, and health degradation down the chain; build kind cannot be changed after creation).
  - **Publish a dbt, Databricks, or Spark table as an External Data Product** (step-by-step scenario: choose **Elsewhere** under **How is it built?**, search & pick the table, tick explicit columns with **All** / **None** — why there is no `SELECT *`, add **Where it is built** URL and optional **Notebook or pipeline** link, inspect inherited masks and disabled **Restricted** / **Restricted in `<table>`** columns, set Access & publish).
  - **Understand lineage badges and inherited protections** (table of the 3 badges: **Column lineage**, **Table lineage**, **Lineage unknown**; 5-hop lineage walk; monotonic growth between publishes; warning when table-only lineage touches a table with restricted columns; `masking-and-lineage-flow.webp`).
  - **Who approves an External Data Product** (only owners/stewards of the shared table itself — not upstream tables the external pipeline already copied, while upstream masks, restrictions, and health issues still apply).
  - **How schema drift and Unavailable checks work** (runs after every scan, when a steward restricts a column, and hourly; exact drift triggers: dropped table, dropped column, retyped column, column now traced to a restricted column, indirect lineage filtering/joining on a restricted column; auto-recovery when fixed or republished).
  - **Certification and ODPS/ODCS export** (`external_lineage` gate check, `classifyre.buildKind: external`, `transformationImplementation`, `physicalType: table`, cross-workspace import behavior).
  - **Honest limits callout** (no `SELECT *`, blocking/governance governs reads through Classifyre rather than external batch compute, unknown lineage blocks certification).
- **Visuals:** `masking-and-lineage-flow.webp`, `external-product-designer.webp`.

#### Page 5: `governance-and-trust.mdx` — Governance, Consent & Trust
- **Frontmatter:** `title: Governance, Consent & Trust`, `sidebar_label: Governance, Consent & Trust`, SEO `description` & `keywords`.
- **Scannability rule:** Lead with a compact **On this page** jump table; keep Roles, Consent statuses, Re-approval triggers, Agent guardrails, Health states, Trust badges, and Capabilities as tight reference tables (zero redundant prose); link troubleshooting Q&A to Page 6 rather than repeating it here.
- **Opening 2-sentence plain-English summary:** How Classifyre separates product roles, enforces upstream owner approval and strict-floor masking, stops reads immediately with fail-closed blocking, rolls up health across chains and lineage, and keeps Certification badges honest.
- **Sections:**
  - **On this page** (compact jump table by role/task).
  - **Keep the three roles separate** (tight 3-row table: **Owning team**, **Owner & Stewards**, **Reader groups**).
  - **How upstream owner approval (consent) works** (`upstream-consent-flow.webp`, compact status table: **No approval needed**, **Approved automatically**, **Waiting for approval**, **Approved**, **Rejected**; who decides: Owner, Steward, or `asset.govern` — custodians trigger auto-approval when on the team but do not decide pending requests; what the consent card shows; approval durations: 90 days, 180 days, One year, Two years max, Until I withdraw it; 7-day reminders; compact re-approval triggers table: `new_columns`, `owning_group_changed`, `expired` vs. what never re-asks).
  - **Review and approve (or reject) a Data Product request** (concise Data Owner walkthrough from **Dashboard → Waiting on you → Data Products asking to use your tables** or table **Governance** tab).
  - **Automate safe masked approvals with the Data Product Consent Reviewer agent** (what the template does + tight 6-row table of hard API guardrails it can never bypass).
  - **Move a Data Product to another owning team** (concise **Move** walkthrough explaining team-bound consent and immediate pause to **Unavailable** until re-approved).
  - **Security boundaries: mask floors, restricted columns, and fail-closed Block** (strict-floor mask inheritance; hard-blocked **Restricted** columns refused across `SELECT`, `SELECT *`, `WHERE`, `JOIN`, `GROUP BY`, `HAVING`, `ORDER BY`, window functions, CTEs, and lineage without leaking column names; concise **Stop a consuming Data Product immediately** walkthrough comparing **Withdraw** vs. **Block** on **Governance → Consuming Data Products**, plus honest limit callout that blocking stops reads through Classifyre, not external batch compute).
  - **Health Rollup and cause messages** (5-state priority table: **Retired**, **Blocked**, **Unavailable**, **Degraded**, **Healthy** + concrete worked example of `erp_orders` freshness failure cascading to `regional_sales`).
  - **Trust badges and self-suspending Certification** (compact table for **Standard**, **Promoted**, **Certified**, **Certified · suspended**, **Certified · needs review** + Certification Gate checklist including **Settings → General → Data Products → Certified products use governed inputs only** and known external lineage).
  - **Permissions and capabilities reference** (exact table for `data_product.view`, `data_product.publish`, `data_product.manage`, `data_product.certify`, **Data product publisher**, and **Data consumer**).
- **Visuals:** `upstream-consent-flow.webp`, `waiting-on-you-consent.webp`, `product-certification-health.webp`.

#### Page 6: `consuming-and-versioning.mdx` — Consuming, Versioning & Troubleshooting
- **Frontmatter:** `title: Consuming & Versioning`, `sidebar_label: Consuming & Versioning`, SEO `description` & `keywords`.
- **Opening 2-sentence plain-English summary:** How analysts and AI agents query Output Ports at `products.<slug>.<port>`, how publishers chain products and ship breaking schema changes without breaking dashboards, how deprecation and sunset work, and how to resolve common errors.
- **Sections:**
  - **Output Port addresses and pinned versions** (`products.<slug>.<port>` for Main vs. `products.<slug>.<port>_v1_0_0` for pinned Available versions; reading on **Output ports → Data** or **Query data**; **Request access**).
  - **Connect Power BI, Tableau, DBeaver, or psql to a Data Product** (enable **Open to SQL connections** under **Access**, open **Connect a tool → SQL**, create personal product-scoped connection `data_product:<id>`, download `classifyre-sql-ca.crt`, copy client settings; note optional Delta Sharing access via the [Delta Sharing bridge](/sql-connections/delta-sharing-bridge/) over a personal SQL connection for Spark, pandas `delta_sharing`, and Power BI Delta Sharing).
  - **Connect AI agents via MCP** (**Connect a tool → AI agent (MCP)**, personal bearer token, what agents receive: column notes, **Instructions for AI agents and consumers**, **Limits**, health status & causes, certification state/reason, and `sunset` metadata; exact signed-in permissions & masks enforced).
  - **Read trust badges, health warnings, and deprecation banners** (analyst action table for **Degraded**, **Certified · suspended**, **Certified · needs review**, and **Ends `<date>` · use `<replacement>`**).
  - **Chain one Data Product on top of another** (picking another product's Output Port as input — including Live SQL on top of an External Data Product; cycle prevention; honest limits callout: warns at depth **3**, hard limit at **5** including downstream products; transitive health & blocking).
  - **Publish a breaking schema change without breaking dashboards** (`versioning-and-certification-flow.webp`; version states table: **Draft**, **Main**, **Available**, **Retired**; checking **Who uses this** blast-radius panel — downstream Data Products, SQL connections, MCP reads over 30 days; **Publish next version** options with default **Leave vX as the main version** for breaking changes; side-by-side `_v2_0_0` migration; promoting with **Make it the main version**; rolling back or retiring with **Retire version** / **Make it readable again**).
  - **Deprecate and sunset a Data Product** (**Lifecycle & Certify → Deprecated**, **Readable until** max 2 years, **Use instead** replacement, **Note for readers**, immediate + 7-day reminders, all 6 UI/API/MCP/ODPS warning locations, automatic retirement on the sunset date).
  - **Troubleshooting: "Why can't I…?"** (4 high-SEO Q&A blocks with concrete fixes):
    1. *Why was my query rejected for a restricted column?*
    2. *Why did my External Data Product become Unavailable?*
    3. *Why did my Certified badge turn Certified · suspended or Certified · needs review?*
    4. *Why did reads pause after moving the Data Product to another team?*
- **Visuals:** `versioning-and-certification-flow.webp`, `product-versions-blast-radius.webp`, `product-connect-dialog.webp`.

#### Page 7: `odps-and-contracts.mdx` — Open Standards: ODPS, ODCS, REST API & MCP
- **Frontmatter:** `title: Open Standards: ODPS & ODCS`, `sidebar_label: Open Standards (ODPS & ODCS)`, SEO `description` & `keywords`.
- **Opening 2-sentence plain-English summary:** How Classifyre exports and validates Bitol ODPS v1.1.0 Data Product manifests and linked ODCS v3.2.0 Output Port contracts, and how to automate Data Products through the REST API and MCP tools.
- **Sections:**
  - **How ODPS v1.1.0 and ODCS v3.2.0 fit together** (product manifest linking each Output Port via `contractId` to its ODCS v3.2.0 contract; validated against official Bitol JSON Schemas).
  - **Export standard files and ZIP bundles** (**Standard files** button, `GET /data-products/:id/odps`, `GET /data-products/:id/bundle` ZIP layout `product.odps.yaml` + `contracts/<port>.odcs.yaml`, port **Governance → Contract**, plus a copy-paste self-validation command using `check-jsonschema` against the official Bitol ODPS v1.1.0 / ODCS v3.2.0 JSON schemas).
  - **How Classifyre fields map to ODPS v1.1.0 YAML** (compact mapping table + realistic, schema-valid YAML snippet covering `apiVersion: v1.1.0`, `kind: DataProduct`, `status`, `deprecated`, `team.members`, `inputPorts`, `outputPorts` with `contractId` and `inputContracts`, `authoritativeDefinitions`, `managementPorts`, `context.instructions` / `context.constraints`, and `customProperties`).
  - **How Output Ports map to ODCS v3.2.0 contracts** (compact verified mapping table covering `apiVersion: v3.2.0`, `physicalType: view` vs. `table`, PostgreSQL SQL Gateway `servers`, column schema/classifications/`access`/`maskKind`/`accessFrom`, table & column `quality` rules, `slaProperties`, `team.members` — explicitly noting that AI `context` lives in the ODPS v1.1.0 manifest and reader-group grants are governed live in Classifyre rather than in ODCS `roles`).
  - **Import ODPS files and run dry-run validation** (**Import ODPS file** + **Validate (dry run)** via `POST /data-products/import-odps`; exact schema errors; missing SQL / unapproved tables / unmatched external target tables created safely as drafts).
  - **Security Invariant callout** (`<Callout type="warning">`: Importing ODPS YAML **never** weakens upstream masks, bypasses row filters, grants access, or skips owner consent — governance always comes from your live workspace).
  - **REST API quick reference** (grouped table of key endpoints under `/<workspace>/data-products/...`).
  - **Complete MCP tool reference (13 tools)** (exact table of all 13 `data_products` MCP tools — read-only vs. write, what each returns/does, and confirmation that MCP enforces the signed-in user's exact permissions, masks, and agent consent guardrails).

## 5. Visual Assets & SEO Strategy

### Image Format & Markdown Convention (Locked)
- **Format:** All static flow diagrams and UI screenshots are committed as optimized `.webp` files under `apps/documentation/docs/data-products/images/`.
- **Embed syntax:** Standard Markdown images (`![Descriptive alt text](./images/filename.webp)`) followed by an italic caption line (`*Caption text.*`). Docusaurus applies a hairline border and rounded corners via `.markdown :where(img):not(.not-prose *)` in `docusaurus-theme.css` so light-mode screenshots stay cleanly framed against white backgrounds, and `llms-rehype.ts` preserves `![alt](url)` + caption text cleanly in `llms.txt` and per-page `.md`.

### Static SEO-Friendly Flow Diagrams (5 `.webp` Images — Zero Mermaid)
Rendered deterministically via Playwright from a styled HTML template using Classifyre's brutalist tokens (`#f5f5f5`, `#ffffff`, `#0a0a0a`, `#b7ff00`, `#ff2b2b`, `#0ea5e9`, `IBM Plex Sans`, `IBM Plex Mono`, `Archivo Black`) at 2× DPR and converted with `cwebp`:

1. `data-product-architecture-flow.webp` — Catalog Table & Governed Asset → Live SQL / Built elsewhere Data Product (`products.<slug>.<port>`) → Power BI / Tableau / SQL / Delta Sharing / MCP with strict-floor masks & audit trail.
2. `data-product-lifecycle-flow.webp` — `Proposed` → (Claim) → `Draft` → (Publish + Owner Approval) → `Active` → (Deprecate, ≤ 2y) → `Deprecated` → (Auto-retire on sunset date) → `Retired`.
3. `upstream-consent-flow.webp` — Governed Input Request → Owner Queue (**Waiting on you**) or **Data Product Consent Reviewer** Agent (with 6 hard guardrails) → Approved (90d–2y / until withdrawn, 7d reminder) vs. Re-approval triggers (`new_columns`, Team **Move** pause, `expired`).
4. `masking-and-lineage-flow.webp` — Upstream masks + Restricted column hard-block (`SELECT`, `WHERE`, `JOIN`, `GROUP BY`, lineage) + External 5-hop lineage coverage (`Column lineage`, `Table lineage`, `Lineage unknown`) + hourly drift check → `Unavailable`.
5. `versioning-and-certification-flow.webp` — Safe major rollout (`v1.0.0` Main stays live while `v2.0.0` serves at `_v2_0_0` → Blast-radius check → `Make it the main version`) + Certification decay (`Certified` → `Certified · suspended` auto-recover vs. `Certified · needs review` manual recertify).

### Real UI Screenshots (~10 `.webp` Images from a Clean Showcase Workspace)
Captured via Playwright from a **clean, business-named showcase workspace** (e.g., `alpenwerk-analytics` / **Alpenwerk Analytics**) signed in as a realistic business persona (e.g., **Anna Müller**, `anna.mueller`) with realistic team names (e.g., `Revenue Data`, `Finance Analysts`) — never dev slugs (`dp-round-two`, `smoke_*`) or `admin` avatars:
- `storefront-overview.webp` — Storefront with filters, usage sparklines, Certified/Promoted badges, **Built elsewhere**, and deprecation sunset pill.
- `product-detail-overview.webp` — Product Overview tab with Input→Output flow, Certification checks, and Inputs approval list.
- `create-basics-step.webp` — New Data Product Basics step showing **In Classifyre** vs. **Elsewhere**, domains, SQL address preview, and Owning group.
- `product-review-step.webp` — Review step showing output columns, inherited masks, Input Ports approvals, and **Try it**.
- `visual-builder-canvas-result.webp` — Visual builder showing joined table cards, **Result** table contract card, and Catalog/Suggested rail.
- `visual-builder-preview-panel.webp` — Visual builder showing **Result** column properties + 20-row **Preview** dock (or **AI chat** overlay if an In-app AI provider is configured on the local instance).
- `external-product-designer.webp` — External Data Product Design step showing table picker, explicit column checkboxes, inherited masks, **Restricted** badge, and lineage coverage badge.
- `waiting-on-you-consent.webp` — Dashboard **Waiting on you** showing a Data Product asking to use a governed table with columns, masks, and Approve/Reject controls.
- `product-certification-health.webp` — **Lifecycle & Certify** dialog or Certification & Health card showing trust badges and deprecation controls.
- `product-versions-blast-radius.webp` — **Versions** tab with Main / Available / Retired versions and **Who uses this** blast-radius list.
- `product-connect-dialog.webp` — **Connect a tool** dialog showing **SQL** and **AI agent (MCP)** tabs.

## 6. Cross-Site Updates, Navigation & Redirects

1. **`apps/documentation/sidebars.ts`**: Update the `Data Products` category items to the 7 new page IDs in order.
2. **Delete old page**: Remove `apps/documentation/docs/data-products/ports-and-governance.mdx`.
3. **`apps/documentation/docusaurus.config.ts`**:
   - Keep existing `{ from: "/data-requests", to: "/data-products/" }` redirect (the only deleted legacy route in git history).
   - Add `{ from: "/data-products/ports-and-governance", to: "/data-products/governance-and-trust/" }` and `{ from: "/shared-datasets", to: "/data-products/" }`.
   - Update `llms-txt` `siteDescription` (`governed shared datasets` → `governed Data Products`).
4. **Cross-page stale terminology, broken fragments, agent templates & link cleanup**:
   - `apps/documentation/src/components/docs-home.tsx`: Update `ODPS v1.0 contracts` → `ODPS v1.1.0 & ODCS v3.2.0 contracts`, `governed shared datasets` → `governed Data Products`, and add **Data Products** to the `DIRECTORY` grid.
   - `apps/documentation/docs/how-it-works/index.mdx`: Update `Governed Tables & Shared Data Products` / `live SQL views and governed tables` → `Governed Assets & Data Products` / `Live SQL and external Data Products`.
   - `apps/documentation/docs/how-it-works/in-the-app.mdx`: Fix the broken merge fragment in the **Data Products** bullet (lines 134–138) and update `shared with a group as a governed dataset` (line 153) to **Data Product**.
   - `apps/documentation/docs/data-query/index.mdx`: Update links `/data-products/ports-and-governance/` → `/data-products/governance-and-trust/` and `/data-products/#propose-one-without-a-team` → `/data-products/creating-and-proposing/#propose-a-data-product-without-raw-table-access`.
   - `apps/documentation/docs/settings/mcp-server.mdx`: Update `taking part in a data request` → `deciding Data Product consent and access requests`.
   - `apps/documentation/docs/access/roles.mdx`: Add **Data product publisher** to the plain-English roles summary table so it matches `<RoleTable />` and Page 5.
   - `apps/documentation/docs/agents/index.mdx` and `apps/documentation/docs/agents/creating.mdx`: Add **Data Product Consent Reviewer** alongside **Data Product Proposal Triage** with links to `/data-products/governance-and-trust/` and `/data-products/creating-and-proposing/`.
   - `apps/documentation/docs/visual-schema.mdx`: Keep existing general ER / Query-data Result-table sections and `#the-result-table` / `#ask-about-the-canvas` anchors intact, update the Data Product builder row (`/data-products/:id/edit`, **Edit**), and link Data Product–specific authoring/AI contract details to `/data-products/visual-builder-and-ai/`.
   - `apps/documentation/docs/notifications.mdx`: Verify notification recipient copy against the API implementation and align if needed.
   - *Delta Sharing:* Keep `apps/documentation/docs/sql-connections/delta-sharing-bridge.mdx` focused on the bridge itself, and add a short consumption bullet on Page 6 (`consuming-and-versioning.mdx`) linking to it since the bridge queries any Data Product accessible over a personal SQL connection.

## 7. Verification Criteria

- `bun run --cwd apps/documentation typecheck` exits 0.
- `bun run --cwd apps/documentation build` exits 0 with zero broken links (`onBrokenLinks: "throw"`) and zero broken anchor warnings on any Data Products pages or links pointing to them.
- Verify `build/llms.txt` and `build/data-products/**/index.md` contain all 7 pages with clean Markdown, preserved `![alt](url)` image descriptions and captions (zero raw `<figure>`/`<svg>` HTML), and zero residual `shared dataset`, `data request`, `governed dataset`, or `governed_table` phrasing.
- Visually inspect every captured `.webp` screenshot and rendered `.webp` flow diagram (`read_file` on images) to confirm crisp typography, readable alignment, realistic business names (no dev slugs or `admin` avatars), and clean framing.
- Clean up any temporary scripts from the repo (keep generation scripts in conversation scratch space only).

## 8. Left to the Builder

- Exact Playwright script implementation for seeding the clean showcase workspace (if needed), capturing live screenshots, and rendering the 5 flow diagrams to `.webp`.
- Exact HTML/CSS layout of each flow diagram within Classifyre's brutalist design tokens.
- Exact table/column names used in worked prose examples (realistic business names like `erp_orders`, `regional_sales`, `crm_customers`).
