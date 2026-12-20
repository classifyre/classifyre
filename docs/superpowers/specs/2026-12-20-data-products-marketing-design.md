# Classifyre Data Products — Marketing Website & Landing Page PRD (Design)

**Date:** 2026-12-20  
**Status:** Approved with refinements — executing Phase 1A  
**Scope:** `apps/marketing` (EN `/` and DE `/de/` — homepage animations & sections, dedicated `/data-products/` & `/de/data-products/` landing page, site-wide legacy terminology purge, SEO/GEO structured data, `llms.txt`, and OG cards)  
**Companion Docs Spec:** `docs/superpowers/specs/2026-12-20-data-products-docs-design.md`

---

## 1. Intent & Why

Classifyre has shipped a complete, runtime-enforced **Data Products** architecture on `feat/data-products`:
- **Two build paths in one storefront:** **Live SQL** (visual ER/Result-table canvas + in-app AI canvas chat, up to 8 live sources) and **External Data Products** (`Built elsewhere` — dbt, Databricks, Spark, Airflow Gold tables with explicit columns, 5-hop upstream lineage, and hourly drift detection).
- **Runtime-enforced governance:** strict-floor mask inheritance, hard-blocked **Restricted** columns refused across `SELECT`/`WHERE`/`JOIN`/`GROUP BY`/lineage, time-bound **Owner Consent** (`90d–2y` / until withdrawn) with re-approval on new columns or team moves, **Data Product Consent Reviewer** approve-by-exception agent with hard API guardrails, and instant fail-closed **Block**.
- **Self-policing trust & zero-downtime versioning:** upstream freshness/quality failures automatically degrade health and suspend `Certified` → `Certified · suspended`, while major schema changes run side-by-side (`products.<slug>.<port>_v2_0_0`) with a **Who uses this** blast-radius check before promoting to Main and require manual re-certification (`Certified · needs review`).
- **Open standards & AI-readiness:** Bitol **ODPS v1.1.0** + **ODCS v3.2.0** (validated against official Bitol JSON Schemas), PostgreSQL SQL Gateway (Power BI, Excel, Tableau, ODBC), and **MCP** delivering business instructions, caveats, health, and certification state under the signed-in user's real group permissions.

### Current State in `apps/marketing` (Codebase Audit)

Despite shipping Data Products, `apps/marketing` still presents the retired **"Data Requests & Shared Datasets"** story across key conversion surfaces and AI-crawler indexes:

1. **"Classifyre in the middle" animation (`src/components/landing/tension.tsx` → `ArchitectureDiagram`)**:
   - The right-hand **Governed consumption** column still lists **`Governed Shared Datasets`** (EN) / **`Gesteuerte Shared Datasets`** (DE) as the 4th item and completely omits **AI Agents (MCP)**.
   - The left-hand **Your existing stack** column does not highlight externally materialized pipeline tables (`dbt · Databricks · Spark`).
   - The centerpiece compresses Data Products into `"Data Products & Audit Trail"` instead of showing runtime contract enforcement & Data Product packaging clearly.
2. **Hero 6-step flow (`src/components/landing/governance-path.tsx` + `src/content/landing*.ts`)**:
   - Still runs `Integrate → Detect → Govern → Mask → Query & BI → Request & Share`, putting `Query & BI` before sharing and cycling outdated tags (`"Same floor on shares"`, `"Routed to data teams"`, `"Versioned shared datasets"`).
3. **Homepage Journey (`src/components/landing/journey.tsx`) & self-running demos (`src/components/demos/`)**:
   - `bi` (Stage 04) still precedes `share` (Stage 05), breaking the linear "Package → Consume" story.
   - `ShareDemo` only demonstrates a 2-table Live SQL join; it does not show **External Data Products (dbt / Databricks)**, **hard-blocked Restricted fields**, **Certified · v1.0.0**, or **ODPS v1.1 + ODCS v3.2**.
   - `BiDemo` queries raw `crm.customers, sales.orders` instead of a versioned Data Product (`products.customer_revenue.main`) and omits MCP AI consumption.
   - `GovernDemo` exports ODCS only (missing ODPS v1.1.0) and its prose still mentions `"shared dataset"` and `"Open data contracts (ODCS)"`.
   - `AgentsDemo` footer on Tab 02 still prints `Zero-Copy Shared Datasets` and does not reference the **Data Product Consent Reviewer** agent.
4. **No dedicated `/data-products/` or `/de/data-products/` landing page**:
   - Buyers searching for an open-source Data Products platform, Bitol ODPS v1.1 / ODCS v3.2 runtime enforcement, dbt/Databricks Data Products governance, or MCP AI-ready Data Products have no commercial landing page on `classifyre.com`.
5. **Residual legacy terminology across `apps/marketing` (90+ occurrences)**:
   - `src/content/topics/en.ts` (47 hits), `src/content/topics/de.ts` (27 hits), `src/content/landing.ts` (14 hits), `src/views/en/security.tsx` (6), `src/views/de/security.tsx` (6), `src/content/landing-de.ts` (2+), `src/lib/seo.tsx` (2 in `SoftwareApplication.featureList`), `src/components/about-pillars.tsx`, `src/views/en/support.tsx`, `src/views/en/made-in-europe.tsx`, `src/content/get.ts`, and `content/llms/{en,de}.md` (which still claims `"Dataset requests & governed Shared Datasets"` and an obsolete `"scheduled Parquet/Delta materialization is planned under Coming next"` note).

---

## 2. Core Positioning & 5 Marketing Pillars

**Category differentiator:**  
> **Enforced, Open-Standard Data Products — Without Moving Your Data.**  
> Classifyre is the 100% Apache-2.0 open-source platform that turns both live cross-source SQL and externally built tables (dbt, Databricks, Spark) into versioned, contract-enforced Data Products for Power BI, Excel, SQL, and AI agents over MCP — with zero data migration and zero per-seat lock-in.

**The 5 Pillars (embedded consistently across homepage, `/data-products/`, JSON-LD, and `llms.txt`):**
1. **Enforced, Not Just Documented:** Masks, hard-blocked Restricted columns, owner consent, and freshness rules execute live on every BI, SQL, and MCP read — never passive YAML slideware.
2. **Build Here or Build Elsewhere:** Govern live cross-source SQL alongside tables already materialized in dbt, Databricks, Spark, or Airflow in one unified Data Product storefront.
3. **AI-Ready by Design (MCP + Context Contracts):** Every Data Product ships machine-readable instructions, caveats, live health, and certification state so Claude, ChatGPT, and Copilot query verified metrics under the signed-in user's real group permissions.
4. **Zero Broken Dashboards & Self-Policing Trust:** Breaking schema changes run side-by-side (`_v2_0_0`) until promoted after a blast-radius check, and `Certified` badges automatically suspend themselves when upstream data goes stale or fails quality checks.
5. **Open Standards & Sovereign Control:** Native Bitol ODPS v1.1.0 + ODCS v3.2.0 (Linux Foundation), 100% Apache-2.0, self-hosted on Docker/Kubernetes/OpenShift, built in Austria to EU standards.

### Business Translation Dictionary (Enforced Copy Standard)

| Engineering / App Term | Buyer / Executive Copy (EN) | Buyer / Executive Copy (DE) |
|---|---|---|
| `live_sql` + `external` (`build_kind`) | Live SQL & Pipeline-Built Data Products (dbt, Databricks, Spark) | Live-SQL- & Pipeline-Data-Products (dbt, Databricks, Spark) |
| Strict-floor mask inheritance | Unbreakable Masking / Zero-Downgrade Privacy | Unabschwächbare Maskierung / Strikte Schutz-Untergrenze |
| `restrict` column refusal across SQL & lineage | Hard-Blocked Sensitive Fields (blocked in SELECT, WHERE, JOIN, GROUP BY & lineage) | Hart gesperrte sensible Felder (weder abfrag-, filter- noch auslesbar) |
| Input Port Owner Consent + Expiry + Re-ask | Time-Bound Owner Sign-Off (re-checked on new columns or team moves) | Befristete Owner-Freigabe (erneute Prüfung bei neuen Spalten oder Teamwechsel) |
| Data Product Consent Reviewer Agent | Automated Governance for Safe Masked Use (Approve-by-Exception) | Automatisierte Freigabe für sicher maskierte Nutzung (Approve-by-Exception) |
| `certification_state` (`active` / `suspended` / `needs_review`) | Live, Self-Policing Certification | Sich selbst prüfende Zertifizierung |
| Versioned port addresses + `makeMain` | Zero-Downtime Breaking Changes & Blast-Radius View | Unterbrechungsfreie Schema-Updates mit Auswirkungsanalyse |
| `proposed → draft → active` | Design-First Data Products (replaces ticket queues) | Design-First Data Products (ersetzt Ticket-Warteschlangen) |
| Bitol ODPS v1.1.0 + ODCS v3.2.0 + `context` | Open Data & AI Context Contracts (zero vendor lock-in) | Offene Daten- & KI-Kontextverträge (kein Vendor-Lock-in) |
| Product-scoped SQL Gateway & MCP | One Governed Storefront for Power BI, SQL & AI Agents | Ein gesteuerter Data-Products-Katalog für Power BI, SQL & KI-Agenten |

*DACH German phrasing rule:* In DACH enterprise teams, buyers naturally say and search **"Data Products"** (e.g., *Data Products Plattform*, *Gesteuerte Data Products*), using **Datenprodukte** as a secondary synonym in running prose. German pages pair both naturally (e.g., `Data Products (Datenprodukte)` in hero/meta) and avoid awkward compounds like *Datenprodukt-Storefront*.

---

## 3. Goals, Non-Goals & Anti-Goals

### Goals (Phase 1A — `apps/marketing` Core Launch)
- **Upgrade the homepage animations & flow (EN + DE):**
  - Replace all `Shared Datasets` / `Data Requests` wording in **`ArchitectureDiagram` ("Classifyre in the middle")**, adding dbt/Databricks/Spark sources on the left, runtime-enforced Data Products in the centerpiece, and Power BI / Excel / SQL / MCP AI Agents on the right.
  - Upgrade the **6-step `GovernancePath`** hero flow to `Connect → Detect → Govern → Protect → Package → Consume`.
  - Reorder and enrich **`Journey`** (moving **Data Products** to Stage 04 ahead of **Consume: Power BI, SQL & MCP AI** at Stage 05), upgrading `ShareDemo` → interactive 2-mode **`DataProductsDemo`** (`Live SQL` + `Built Elsewhere (dbt / Databricks)`), upgrading `BiDemo` to consume `products.customer_revenue.main` + MCP, upgrading `GovernDemo` to export ODPS v1.1.0 + ODCS v3.2.0, and cleaning `AgentsDemo`.
  - Add a crisp **`DataProductsSpotlight`** section on the homepage showcasing the unified storefront (Live SQL + External tables) with a real UI preview and direct CTA to `/data-products/` (EN) / `/de/data-products/` (DE).
- **Launch the dedicated 8-section `/data-products/` (EN) and `/de/data-products/` (DE) landing page:**
  - Bespoke React landing page (`src/pages/data-products.tsx`) matching Classifyre's brutalist dark/paper rhythm, combining bespoke interactive animations (`DataProductHeroVisual`, `DataProductsDemo`, new `TrustVersioningDemo`) with crisp, real `.webp` product screenshots captured from the running local Skaffold stack (clean business-named workspace, zero dev slugs or `admin` avatars).
  - Real, official-schema-valid Bitol ODPS v1.1.0 + ODCS v3.2.0 YAML preview inside crawlable `<details>` blocks.
  - Honest Boundaries section + 8 answer-first Buyer FAQ items.
  - Wired as **item #1** under `Product` / `Produkt` in the Navbar, **item #1** under `Governance` in the Footer, sitemap priority `0.9`, generated EN + DE OG PNG cards (`scripts/og.tsx`), and `BreadcrumbList` + `SoftwareApplication` + `FAQPage` JSON-LD.
- **Purge legacy terminology & align SEO/GEO site-wide:**
  - Replace every remaining `"Shared Dataset(s)"` and `"data request(s)"` across `landing*.ts`, `about-pillars.tsx`, `views/{en,de}/*`, `content/get*.ts`, `content/topics/{en,de}.ts`, `lib/seo.tsx`, `lib/seo-schemas.ts`, `i18n-data/{en,de}.json`, and `content/llms/{en,de}.md`.
  - Add client redirects `/shared-datasets` → `/data-products/`, `/data-requests` → `/data-products/`, and in DE `/de/shared-datasets`, `/de/data-requests`, `/de/datenprodukte` → `/de/data-products/`.
  - Verify `llmsRehype` produces clean, complete Markdown in `build/llms.txt`, `build/de/llms.txt`, `build/data-products.md`, and `build/de/data-products.md`.

### Non-Goals (Tracked Explicitly as Subsequent Phases — Not Coupled to Phase 1A)
- **Phase 1B — Live Showcase Upgrade & Case Files (`showcases/` + `content/blog/cases/*` + `i18n/de/...blog-cases/*`):** Upgrading the 11 live showcase workspaces (including `mcp-for-every-team` from `shared.commerce.accounts_with_orders` → `products.commerce.accounts_with_orders`) and updating the corresponding case walkthrough MDX files & screenshots must ship together with a `showcase.classifyre.com` redeploy so published case pages never contradict the live interactive showcase.
- **Phase 1B — 90-Second Product Walkthrough Video (`apps/studio`):** Produced separately using the `video-studio` skill and embedded once rendered.
- **Phase 2 — Cornerstone Blog Articles & New Comparison Pages (Days 15–45):** The 3 technical blog articles and 2 new architecture comparison pages (`Passive Catalogs vs. Enforced Data Products`, `Classifyre vs. DataHub vs. Collibra vs. Entropy Data`) ship as dedicated editorial PRs linking back to `/data-products/`.
- **Phase 3 — External Ecosystem Distribution (Days 45–60):** Bitol/Linux Foundation adopters PR, 5-minute `dbt jaffle_shop` Docker demo repo, and monthly LLM visibility audits.

### Anti-Goals
- **No hidden-DOM SEO/GEO traps & clean animation text:** Because `apps/marketing/src/plugins/llms-rehype.ts` strips `<button>`, `<input>`, `<select>`, `<svg>`, and `aria-hidden="true"` nodes, **no core marketing copy, guarantee explanation, FAQ answer, or ODPS/ODCS YAML example may be hidden behind JS-only conditional rendering (`activeTab === ...`)** where static HTML and `llms-full.txt` would drop it. Use always-rendered semantic HTML, sticky jump navigation, or native `<details><summary>` elements so 100% of copy is indexed by Google and LLMs. Conversely, mark purely decorative/animated schematic frames inside `DataProductHeroVisual`, `ShareDemo`, and `TrustVersioningDemo` with `aria-hidden="true"` while keeping crisp `<figcaption>` and surrounding semantic copy visible so `build/data-products.md` stays clean prose + real YAML rather than fragmented UI labels.
- **No dev-looking screenshots:** Every screenshot captured from Skaffold must use a realistic business workspace (e.g., **Alpenwerk Analytics**) and realistic user names (e.g., **Anna Müller**), never `admin`, `dp-round-two`, or `smoke_*`.
- **No heavy GIFs or autoplaying videos:** Use lightweight, accessible React/CSS timeline animations (respecting `prefers-reduced-motion`) paired with compressed `.webp` screenshots.
- **No invented product claims:** Every metric, limit, YAML field, and workflow must match the verified `feat/data-products` implementation and `docs/superpowers/specs/2026-12-20-data-products-docs-design.md` (e.g., up to 8 live sources in SQL joins, 5-hop external lineage, 90d–2y owner consent, 2-year max deprecation sunset).

---

## 4. Approaches Considered

1. **Approach A — Bespoke `/data-products/` Page + Upgraded Homepage Animations + Homepage Spotlight Band (Chosen):**
   - Build `src/pages/data-products.tsx` (automatically serving `/data-products/` and `/de/data-products/` via Docusaurus i18n) using a dedicated modular component suite (`src/components/data-products/*`) and typed EN/DE copy (`src/content/data-products.ts` & `data-products-de.ts`).
   - Upgrade `ArchitectureDiagram`, `GovernancePath`, `Journey`, `ShareDemo` → `DataProductsDemo`, `BiDemo`, `GovernDemo`, and `AgentsDemo`, plus add a concise `DataProductsSpotlight` section to the homepage.
   - Pair interactive React animations (`DataProductHeroVisual`, `DataProductsDemo`, `TrustVersioningDemo`) with real Skaffold `.webp` UI screenshots.
   - *Trade-off:* Adds ~6 focused React components and 2 typed copy files, in exchange for 100% fidelity to the 8-section commercial blueprint, exact `/de/data-products/` URL parity, full SEO/GEO crawlability, and zero distortion of the existing `TopicPage` comparison template.
2. **Approach B — Force Data Products into `localized-topics-plugin.ts` (`TopicPage`):**
   - Register `data-products` in `topic-slugs.json` and extend `TopicPage` with optional section props.
   - *Trade-off:* Reuses the topic route generator, but `TopicPage` is structurally locked to Hero → single Demo → 4 numbered points → detail prose → comparison table → `notDo` → FAQ. Bending it to support a split Hero product card, 3-card Problem Strip, side-by-side Live SQL vs. External comparison, 5 Production Guarantees with screenshots + animations, 4-step lifecycle, and collapsible ODPS/ODCS YAML turns `TopicPage` into a fragile kitchen-sink component.
3. **Approach C — Homepage-Only Refresh (Defer `/data-products/`):**
   - Only update `tension.tsx`, `governance-path.tsx`, `journey.tsx`, and copy.
   - *Trade-off:* Fastest to ship, but leaves high-intent buyers and SEO/AI queries (`open source data product platform`, `Bitol ODPS v1.1`, `govern dbt models as data products`) with no dedicated conversion landing page or `FAQPage` target.

**Decision:** **Approach A** — bespoke `src/pages/data-products.tsx` (EN + DE) + upgraded homepage animations + homepage spotlight + site-wide legacy purge.

---

## 5. Detailed Design — Homepage (`/` and `/de/`)

### 5.1 Hero 6-Step Positioning Flow (`GovernancePath` + `landing*.ts`)

Upgrade `enPath` / `de.path` and icons in `src/components/landing/governance-path.tsx`:

| Step | Icon | EN Verb & Rotating Sub-Copy | DE Verb & Rotating Sub-Copy |
|---|---|---|---|
| 1 | `Database` | **Connect** — `40+ sources · Zero migration`, `PostgreSQL · CRM · Lakehouse`, `dbt · Databricks · Spark`, `Custom connectors` | **Verbinden** — `40+ Quellen · Ohne Migration`, `PostgreSQL · CRM · Lakehouse`, `dbt · Databricks · Spark`, `Eigene Konnektoren` |
| 2 | `FileSearch` | **Detect** — `PII, secrets & lineage`, `Column-level lineage`, `Custom regex & Python`, `Local CPU AI & LLMs` | **Erkennen** — `PII, Secrets & Lineage`, `Spalten-Lineage`, `Regex & Python-Regeln`, `Lokale KI & LLMs` |
| 3 | `Users` | **Govern** — `Contracts, owners & row rules`, `Entra ID & AD groups`, `Time-bound owner consent`, `ODCS v3.2 rules` | **Steuern** — `Verträge, Owner & Zeilenregeln`, `Entra ID & AD-Gruppen`, `Befristete Owner-Freigabe`, `ODCS v3.2 Regeln` |
| 4 | `EyeOff` | **Protect** — `Unbreakable mask floor`, `Hard-blocked Restricted fields`, `Hashed joins · Last-four IBAN`, `Zero-downgrade privacy` | **Schützen** — `Unabschwächbare Masken`, `Hart gesperrte Felder`, `Gehashte Joins · IBAN-Maske`, `Datenschutz ohne Lücken` |
| 5 | `Package` | **Package** — `Versioned Data Products`, `Live SQL or dbt / Databricks`, `Self-policing Certified badge`, `Bitol ODPS v1.1 + ODCS v3.2` | **Bündeln** — `Versionierte Datenprodukte`, `Live-SQL oder dbt / Databricks`, `Live-Zertifizierung`, `Bitol ODPS v1.1 + ODCS v3.2` |
| 6 | `BarChart3` | **Consume** — `Power BI · SQL · MCP AI`, `Excel & ODBC live feed`, `Claude, ChatGPT & Copilot`, `Every SQL read audited` | **Nutzen** — `Power BI · SQL · MCP-KI`, `Excel- & ODBC-Livezugriff`, `Claude, ChatGPT & Copilot`, `Jeder SQL-Zugriff protokolliert` |

Also update Hero `lede` (EN + DE) to mention Live SQL + external tables (dbt, Databricks, Spark) and Bitol ODPS/ODCS open-standard Data Products without bloating length.

### 5.2 "Classifyre in the Middle" Animation (`ArchitectureDiagram` in `tension.tsx`)

Upgrade all three columns of `ArchitectureDiagram` (and `enTension.diagram` / `de.tension.diagram`) so Data Products replace Shared Datasets cleanly and AI Agents (MCP) appear prominently on the right:

```text
┌─────────────────────────────┐      ┌────────────────────────────────────────┐      ┌─────────────────────────────┐
│ YOUR EXISTING STACK (Left)  │      │ CLASSIFYRE GOVERNANCE LAYER (Center)   │      │ GOVERNED CONSUMPTION (Right)│
│ [In place]                  │      │ Open Source · Self-Hosted · In-Place   │      │ [Live]                      │
│                             │ ───▶ │ 01 · PII, Secrets & Column Lineage     │ ───▶ │ • Power BI & Tableau        │
│ • PostgreSQL · MySQL · CRM  │ ───▶ │ 02 · Group Access, Owners & Row Rules  │ ───▶ │ • Excel, psql & ODBC/JDBC   │
│ • Iceberg · Delta · Parquet │ ───▶ │ 03 · Strict Masks & Hard-Blocked PII   │ ───▶ │ • AI Agents via MCP         │
│ • dbt · Databricks · Spark  │ ───▶ │ 04 · Certified Data Products (ODPS/CS) │ ───▶ │ • Governed SQL & Storefront │
│ • S3 · Azure · GCS · Custom │      │ ────────────────────────────────────── │      │                             │
│                             │      │ Existing IAM: Entra ID · AD · Okta     │      │ Masked by group · Audited   │
└─────────────────────────────┘      └────────────────────────────────────────┘      └─────────────────────────────┘
```

- **Icon upgrades in `tension.tsx`:**
  - `PILLAR_ICONS`: `[ScanSearch, Users, EyeOff, PackageCheck]` (04 = Certified Data Products + ODPS/ODCS)
  - `TOOL_ICONS`: `[BarChart3, Table2, Bot, Terminal]` (Power BI & Tableau, Excel & ODBC Clients, AI Agents via MCP, Governed SQL & Storefront)
- **Bottom micro-strip & `notes[2]`:**
  - Replace `"plus a structured workflow for business users to request new shared datasets"` with `"plus a curated Data Products storefront where teams and AI agents consume certified, versioned datasets under one set of rules."` (EN + DE).
  - Add a subtle interactive footer CTA inside `<figcaption>` linking straight to `/data-products/` (`"See how Data Products work →"` / `"Wie Datenprodukte funktionieren →"`).

### 5.3 Reordered Homepage `Journey` + Enriched Animations (`journey.tsx` & `src/components/demos/`)

Reorder the 6 `Journey` stages to match the upgraded 6-step `GovernancePath` story (preserving `id="how-share"` and `id="how-bi"` anchors so no inbound hash links break):

1. **01 · `discover` (`DiscoverDemo`)** — Connect any source & detect PII, secrets, and column lineage.
2. **02 · `access` (`AccessDemo`)** — Group rules from Entra ID/AD/Okta + time-bound owner sign-off & approve-by-exception.
3. **03 · `mask` (`ReadersPanel`)** — Row rules, 5 column masking modes, strict-floor inheritance onto Data Products, and hard-blocked **Restricted** columns.
4. **04 · `share` (`DataProductsDemo` — upgraded `ShareDemo`) — Governed Data Products (Moved BEFORE Consume!)**:
   - **Title:** `"Package live SQL or external pipeline tables into certified Data Products."` (DE: `"Live-SQL oder externe Pipeline-Tabellen als zertifizierte Datenprodukte bereitstellen."`)
   - **Bullets/Facts:**
     - `Propose, claim & publish — no ticket queue`
     - `Live SQL & dbt / Databricks / Spark tables`
     - `Time-bound owner consent & safe v2 versioning`
     - `Bitol ODPS v1.1 + ODCS v3.2 with AI context`
   - **Links:** Primary → `/data-products/` (`Explore Data Products`), Secondary → `https://docs.classifyre.com/data-products/` (`Read the docs`).
   - **Upgraded Animation (`ShareDemo` → interactive 2-mode `DataProductsDemo`, keeping `DemoId = "share"` alias for backwards compatibility):**
     - Adds a compact brutalist 2-mode switcher at the top of the frame (auto-cycles smoothly between modes if user hasn't clicked, pauses/switches cleanly on click):
       - **Mode A — `Live SQL (Visual Canvas)`:** `crm.public.customers` + `lake.sales.orders` (locked · columns only) showing `email [hashed]`, `national_id [RESTRICTED · blocked]`, animated SVG join connector, live SQL tape generating `products.customer_revenue.main`, time-bound `Approved by customers owner · 90d`, and brutalist green stamp **`Certified · v1.0.0`** + `ODPS v1.1 · ODCS v3.2`.
       - **Mode B — `Built Elsewhere (dbt / Databricks)`:** Select materialized Gold table `dbt_gold.customer_orders` → explicit column picker (checkboxes, no `SELECT *`, `national_id` locked & disabled with `Restricted in crm.customers`) → **5-hop Column lineage verified** badge tracing back to `crm.public.customers` with inherited `email [hashed]` → owner approval → published into the exact same storefront as `products.customer_orders.main` (`Built elsewhere · Certified · v1.0.0`).
5. **05 · `bi` (`BiDemo` — enriched) — Consume Anywhere: Power BI, Excel, SQL & MCP AI**:
   - Upgrade `BiDemo` to query the published Data Product **`products.customer_revenue.main`** (`Certified · v1.0.0`) rather than raw tables, and add a clean **MCP AI Agent strip** right beside/below the Power BI chart showing `Claude / ChatGPT via MCP` reading the same Data Product with `Context + Healthy + Certified` and identical `email [hashed]` masks — with both Power BI and MCP reads landing in the SQL audit log line!
6. **06 · `govern` (`GovernDemo` — enriched) — Self-Policing Trust, Quality & Open Contracts**:
   - Update prose from `"shared dataset"` → `"Data Product"` and `"Open data contracts (ODCS)"` → `"Open Data Contracts & Products (ODCS v3.2 + ODPS v1.1)"`, highlighting self-suspending Certification when freshness/quality fails.
   - Update `GovernDemo`'s exported YAML preview to show a clean toggle or combined header referencing **`ODPS v1.1.0 + ODCS v3.2.0`** (`apiVersion: v1.1.0 / kind: DataProduct` linked via `contractId` to `apiVersion: v3.2.0 / kind: DataContract`).

### 5.4 New Homepage Section: `DataProductsSpotlight` (`src/components/landing/data-products-spotlight.tsx`)

Placed cleanly between `Journey` (dark band) and `Sectors` (light/muted band) as a tight, visual **"Inside the Data Products Storefront"** paper band — deliberately distinct from Journey Stage 04's schematic animation (does NOT repeat the 5 pillars):
- **Headline:** `"Inside the real Data Products storefront."` (DE: `"Einblick in den echten Data-Products-Katalog."`)
- **Left column (5 cols):** Compact visual-first overview with 3 crisp proof points:
  1. One governed address (`products.<slug>.<port>`) for both Live SQL and dbt/Databricks/Spark tables.
  2. Live health status, 30-day usage sparklines, and self-policing `Certified` badges.
  3. Open Bitol ODPS v1.1 + ODCS v3.2 contracts and MCP AI context built in.
  Plus prominent primary CTA → **`/data-products/`** (`"Explore Data Products →"`) and secondary CTA → `docs.classifyre.com/data-products/`.
- **Right column (7 cols):** Crisp 2px brutalist-framed real `.webp` screenshot of the **Data Products Storefront** (`storefront-overview.webp`, captured from the clean business-named Skaffold workspace) with subtle badge captions (`Certified`, `Built elsewhere`, `Healthy`).
- **Sectors visual transition:** Give `Sectors` a subtle `border-t-2 border-foreground/15 bg-muted/25` surface so `DataProductsSpotlight` (crisp paper) → `Sectors` (muted paper) → `Convert` (dark) → `Faq` (paper) maintains crisp visual separation.

### 5.5 Homepage FAQ & `AgentsDemo` Updates
- **`enFaq` / `de.faq`:** Rewrite Q4 (`"Can business users request and share governed datasets?"` → `"How do teams propose, build, and publish governed Data Products?"`) to describe design-first proposals, Live SQL + External tables (dbt, Databricks, Spark), time-bound owner consent, self-suspending Certification, and safe side-by-side versioning. Clean up `"shared datasets"` in Q3, Q7, Q9, and Q10.
- **`AgentsDemo` (`src/components/demos/agents-demo.tsx`):** Replace `"Zero-Copy Shared Datasets"` on line 546 with `"Governed Data Products"` (EN) / `"Gesteuerte Datenprodukte"` (DE), and mention the **Data Product Consent Reviewer** alongside Access Request Reviewer in Tab 01/copy.

---

## 6. Detailed Design — Dedicated `/data-products/` & `/de/data-products/` Landing Page

**Route:** `apps/marketing/src/pages/data-products.tsx`  
- Renders `/data-products/` in EN and `/de/data-products/` in DE automatically via Docusaurus i18n.
- **Navigation & Discoverability:**
  - Navbar (`docusaurus.config.ts`): **1st item** under `Product` (`Data Products` → `/data-products/`) and `Produkt` (`Datenprodukte` → `/data-products/` with Docusaurus locale prefix `/de/data-products/`).
  - Footer (`Footer/index.tsx` + `topics/index.ts`): **1st item** under `Governance`.
  - Sitemap (`docusaurus.config.ts`): Priority **`0.9`**, `lastmod` set to release date (`2026-12-20`), bidirectional EN/DE `hreflang`.
  - OG Cards (`scripts/og.tsx`): Generates `static/og/en-data-products.png` and `static/og/de-data-products.png`.
  - JSON-LD (`<MarketingHead schemas={[...]} />`):
    1. `BreadcrumbList` (`Classifyre / Data Products`)
    2. `SoftwareApplication` (dedicated Data Products–enriched featureList citing `Bitol ODPS v1.1.0`, `Bitol ODCS v3.2.0`, `MCP`, `Apache-2.0`, `Live SQL & External Data Products`)
    3. `FAQPage` (all 8 buyer Q&As)

### 8-Section Commercial Blueprint (Full EN + DE Parity)

| # | Section | Tone | Visual / Interactive Element | SEO / GEO Role |
|---|---|---|---|---|
| **1** | **Hero** (`Data Products That Enforce Themselves.`) | Dark | **`DataProductHeroVisual`** — animated split card: left toggle (`Live SQL · 8 sources` ↔ `External · dbt / Databricks`), center **Customer Orders · v1.0.0** card (`Healthy`, `Certified`, `Column Lineage Verified`, `ODPS v1.1 · ODCS v3.2`), right fan-out (`Power BI`, `psql`, `MCP AI`) with live audit pulse. | H1 + answer-first 2-sentence quotable definition + Phase 1A primary CTAs: **`Deploy with Docker or Helm`** (`/get/`), **`Read the Docs`** (`docs.classifyre.com/data-products/`), and **`See live demo below ↓`** (`#two-ways`) — avoiding premature `showcase.classifyre.com` links until Phase 1B upgrades the live showcase. |
| **2** | **The Problem Strip** (`Why Most Data Product Catalogs Fail`) | Paper | 3 high-contrast brutalist cards: (1) *Static Contracts Rot*, (2) *Siloed Pipelines*, (3) *Fragile Dashboards & Broken Trust*. | Captures category-pain & passive-catalog contrast queries. |
| **3** | **Two Ways to Build, One Governed Storefront** | Dark | Side-by-side structured comparison (**Built in Classifyre: Live SQL** vs. **Built Elsewhere: dbt, Databricks, Spark, Airflow**) + live interactive **`DataProductsDemo`** (`Live SQL` ↔ `External Table`) underneath. | Targets `govern dbt models as data products`, `Databricks data products governance`, `data mesh without migration`. |
| **4** | **The 5 Production Guarantees** | Paper | Sticky 5-item left jump-index (desktop) + **all 5 guarantee blocks rendered in semantic DOM** (100% crawlable by Google & `llms-full.txt`!), pairing concise buyer copy with real Skaffold `.webp` screenshots AND the new **`TrustVersioningDemo`** interactive animation (see §6.1). | Core technical proof & Google Images indexing. |
| **5** | **From Idea to Certified (4-Step Flow)** | Muted | Numbered 4-stage horizontal progression (**01 Propose** → **02 Build & Consent** → **03 Certify & Publish** → **04 Consume Anywhere**) + crisp `storefront-overview.webp` screenshot. | Cleanly replaces legacy "Data Requests" workflow story. |
| **6** | **Open Standards & Zero Lock-In** | Dark | Badge **`Validated against official Bitol JSON Schemas`** + native crawlable `<details open>` for **`product.odps.yaml` (Bitol ODPS v1.1.0)** and `<details>` for **`contracts/customer_orders.odcs.yaml` (Bitol ODCS v3.2.0)** with Copy buttons + Apache-2.0 zero-paywall bullets + compact `DockerRunBlock` / Helm deploy strip. | Fastest-win low-competition SEO/GEO cluster (`Bitol ODPS v1.1`, `ODCS v3.2`, `context contracts for AI`). |
| **7** | **Honest Boundaries** | Paper | Classifyre's signature candid 4-item trust box (interactive BI/AI vs. multi-TB batch ETL; Classifyre reads blocked vs. external compute; join-safe GDPR pseudonymisation vs. mathematical anonymisation; ODPS import never weakens workspace masks). | High architect trust + strong LLM authority signal. |
| **8** | **Buyer FAQ** | Muted | 8 concise, answer-first Q&As rendered with `FaqList` + `FAQPage` JSON-LD + bottom CTA links to docs (`docs.classifyre.com/data-products/`), Live Showcase, and `/get/`. | Direct featured-snippet & AI Overview citations. |

### 6.1 New Interactive Animation: `TrustVersioningDemo` (`src/components/demos/trust-versioning-demo.tsx`)

Purpose-built for Section 4 (Guarantees #3 and #4) and reusable across blog articles (`DemoId = "trust-versioning"`):
- **Two interactive modes** (both captions/summaries always present in semantic DOM for SEO/GEO):
  1. **Self-Policing Certification (`certification`):**
     - Timeline starts `Healthy` + `Certified` on `products.commerce.customer_orders (v1.0.0)`.
     - Upstream table `erp.public.orders` misses freshness target (`> 24h stale`) — or an external table drops a column triggering schema drift — causing health to flip to `Degraded`/`Unavailable` and badge to auto-suspend **`Certified` → `Certified · suspended`** with plain-English cause (`"Upstream erp.public.orders freshness check failed"`).
     - Freshness recovers → badge auto-restores to `Certified`.
     - Then a breaking `v2.0.0` is **promoted to Main** (or a new ungoverned input is added) → badge flips to **`Certified · needs review`** (human re-certification required — never auto-restored).
  2. **Zero-Downtime v2 Rollout & Blast Radius (`versioning`):**
     - Shows **Who uses this** blast-radius panel (`14 Power BI readers · 2 downstream Data Products · 38 MCP reads / 30d`).
     - Publisher ships `v2.0.0` side-by-side at `products.commerce.customer_orders_v2_0_0` while `v1.0.0` remains **`Main`** (`0 broken dashboards`).
     - Downstream teams validate `_v2_0_0` → publisher clicks **`Make it the main version`** → `v2.0.0` becomes Main and `v1.0.0` stays `Available` with sunset countdown (`Ends 2027-06-30`).

### 6.2 Real UI Screenshots Strategy (From Running Skaffold Stack)

Store marketing `.webp` screenshots in `apps/marketing/static/marketing/data-products/` (2× DPR, compressed `.webp`, descriptive kebab-case filenames for Google Images SEO, rich localized `alt` text and `<figcaption>`):

| Filename | Where Used | What It Shows |
|---|---|---|
| `storefront-overview.webp` | Homepage `DataProductsSpotlight` + `/data-products/` Section 5 | Storefront grid with domains, `Certified` / `Promoted` / `Built elsewhere` badges, `Healthy` pills, and 30-day usage sparklines. |
| `external-product-designer.webp` | `/data-products/` Guarantee #1 (Unbreakable Privacy) | External table picker (`Built elsewhere`), explicit column checkboxes, inherited `Hashed` masks, disabled `Restricted` column, and **Column lineage** verified badge. |
| `waiting-on-you-consent.webp` | `/data-products/` Guarantee #2 (Time-Bound Owner Consent) | Dashboard **Waiting on you** card showing exact requested columns, inherited mask floor, owning team, expiry selector (`90d–2y`), and Approve/Reject controls. |
| `product-certification-health.webp` | `/data-products/` Guarantee #3 (Self-Policing Trust) | Certification & Health view showing active/suspended/needs-review trust state and freshness/quality gate checks. |
| `product-versions-blast-radius.webp` | `/data-products/` Guarantee #4 (Zero-Downtime Versioning) | **Versions** tab with `Main` + `Available` versions and **Who uses this** blast-radius breakdown (Power BI, SQL connections, MCP, downstream products). |
| `product-connect-dialog.webp` | `/data-products/` Guarantee #5 (AI-Ready MCP + SQL) | **Connect a tool** modal showing product-scoped SQL Gateway (`products.<slug>.<port>`) and **AI agent (MCP)** bearer token & context contract. |

**Capture & Locale Policy:**
- Reuse the verified clean Skaffold `.webp` screenshots from `apps/documentation/docs/data-products/images/` (captured from the clean business-named workspace **Alpenwerk Analytics** / **Anna Müller** — zero dev slugs or `admin` avatars) by copying them into `apps/marketing/static/marketing/data-products/` so both sites stay visually consistent.
- For Phase 1A, `/de/data-products/` uses the same verified EN UI `.webp` screenshots paired with localized German `alt` text and `<figcaption>` descriptions (keeping maintenance lean while maintaining crisp German SEO/Google Images metadata).

---

## 7. Site-Wide Legacy Terminology Purge & SEO / GEO Alignment

### 7.1 Structured Data (JSON-LD) & Metadata
- **`apps/marketing/src/lib/seo.tsx` (`generateSoftwareSchema`):**
  - Update `description` and `featureList` (EN + DE) to replace `"shared datasets"` / `"dataset requests"` with **Live SQL & External Data Products (dbt, Databricks, Spark)**, **strict-floor masking & hard-blocked Restricted columns**, **Bitol ODPS v1.1.0 & ODCS v3.2.0 contracts enforced at runtime**, **self-suspending certification & safe side-by-side versioning**, and **MCP context contracts for AI agents**.
- **`apps/marketing/src/lib/seo-schemas.ts` & `apps/marketing/src/i18n-data/{en,de}.json`:**
  - Ensure `WebSite` schema, footer blurb, and homepage keywords include `open source data products`, `Bitol ODPS`, `ODCS`, `MCP`, and German DACH equivalents (`Data Products Plattform`, `DSGVO-konforme Datenprodukte`, `souveräne Data Governance Open Source`).
- **`apps/marketing/docusaurus.config.ts`:**
  - Add `Data Products` / `Datenprodukte` as the 1st item under `Product` / `Produkt`.
  - Add `/data-products/` and `/de/data-products/` to the `priority = 0.9` sitemap tier and attach `contentLastmod` (`2026-12-20`).
  - Add client redirects: `{ from: "/shared-datasets", to: "/data-products/" }`, `{ from: "/data-requests", to: "/data-products/" }`, plus German locale redirect `{ from: "/datenprodukte", to: "/data-products/" }` (Docusaurus i18n builds EN and DE separately under `/` and `/de/`, so `/shared-datasets`, `/data-requests`, and `/datenprodukte` automatically generate `/de/shared-datasets`, `/de/data-requests`, and `/de/datenprodukte` → `/de/data-products/` in the DE build!).

### 7.2 Curated `llms.txt` (`apps/marketing/content/llms/en.md` & `de.md`)
- Rewrite both curated `llms.txt` files so AI crawlers (ChatGPT, Claude, Perplexity, Google AI Overviews) cite accurate 2026 architecture:
  - Lead Core Capabilities with **Governed Data Products (Live SQL + External Tables for dbt, Databricks, Spark)**, **Bitol ODPS v1.1.0 & ODCS v3.2.0 runtime enforcement**, **time-bound owner consent + Data Product Consent Reviewer**, **self-suspending Certification**, **safe side-by-side versioning**, and **MCP context contracts**.
  - Add `[Data Products](https://www.classifyre.com/data-products/)` (EN) and `[Datenprodukte](https://www.classifyre.com/de/data-products/)` (DE) at the top of **Key pages**, plus `[Data Products documentation](https://docs.classifyre.com/data-products/)`.
  - Remove every occurrence of `"Shared Datasets"`, `"dataset requests"`, and the stale `"(scheduled Parquet/Delta materialization is planned under Coming next)"` note.

### 7.3 Site-Wide Legacy Copy Cleanup (Every Non-Case Marketing File)
- `apps/marketing/src/components/about-pillars.tsx` (EN + DE: Capabilities 03, 05, 06 — update title `"05 · Governed Data Products"`, link to `/data-products/` + docs, mention ODPS v1.1 + ODCS v3.2).
- `apps/marketing/src/views/en/security.tsx` & `apps/marketing/src/views/de/security.tsx` (6 hits each: `"Shared Datasets strict floor"` → `"Data Products strict floor"`, explain both Live SQL & External Data Products, hard-blocked Restricted columns, and fail-closed Block).
- `apps/marketing/src/views/en/support.tsx`, `apps/marketing/src/views/de/support.tsx`, `apps/marketing/src/views/en/made-in-europe.tsx`, `apps/marketing/src/views/de/made-in-europe.tsx`.
- `apps/marketing/src/content/get.ts` & `apps/marketing/src/content/get-de.ts`.
- `apps/marketing/src/content/topics/en.ts` (47 hits) & `apps/marketing/src/content/topics/de.ts` (27 hits) — replace every `"Shared Dataset(s)"` / `"dataset requests"` / `"geteilte Datensätze"` with **Data Product(s)** / **Datenprodukt(e)** across all 8 evergreen topic & comparison pages, preserving historical citations where a competitor's own term is quoted, and adding cross-links to `/data-products/` / `/de/data-products/` where natural.

---

## 8. Phased Marketing Roadmap (Beyond Phase 1A)

To give the team one unified execution plan while keeping Phase 1A cleanly shippable:

- **Phase 1A (This Implementation Plan — `apps/marketing` Core Launch, Week 1):**
  - Homepage animations & spotlight + `/data-products/` & `/de/data-products/` + screenshots + JSON-LD + `llms.txt` + site-wide legacy purge.
- **Phase 1B (Coordinated Showcase & Video Track, Week 2):**
  - Upgrade `showcases/` workspaces (starting with `mcp-for-every-team`: `shared.commerce.accounts_with_orders` → versioned `products.commerce.accounts_with_orders` with live health, Certification badge, and MCP context) and redeploy `showcase.classifyre.com`.
  - Update the 11 `apps/marketing/content/blog/cases/*` (EN + DE) walkthroughs and screenshots once the live showcase matches.
  - Produce the 90-second Data Products walkthrough video in `apps/studio` and embed it in `/data-products/` and the launch post.
- **Phase 2 (Demand Capture & Category Authority, Days 15–45):**
  - Publish 3 high-intent cornerstone articles (EN + DE) linked from `/data-products/`:
    1. *ODPS v1.1 & ODCS v3.2 Enforced at Runtime: Moving Data Contracts Beyond YAML*
    2. *Live SQL vs. External Data Products: How to Govern dbt and Databricks Tables Without Rewriting Them*
    3. *Why Certified Data Products Must Suspend Themselves (And How Safe Versioning Stops Broken Dashboards)*
  - Publish 2 fair, source-cited architecture comparisons: *Passive Data Catalogs vs. Runtime-Enforced Data Products* and *Open-Source Data Product Platforms Compared (Classifyre vs. DataHub vs. Collibra vs. Entropy Data)*.
- **Phase 3 (Community & Ecosystem Distribution, Days 45–60):**
  - Submit Classifyre to official Bitol / Linux Foundation ODPS & ODCS adopters lists.
  - Ship a reproducible 5-minute open-source Docker demo repo (*Govern a dbt `jaffle_shop` table as an ODPS v1.1 Data Product in 5 minutes*).
  - Run monthly AI visibility audits across ChatGPT, Claude, Perplexity, and Google AI Overviews for core Data Product / ODPS / ODCS / MCP prompts.

---

## 9. Verification Criteria (Phase 1A Gate)

1. `bun run --cwd apps/marketing typecheck` exits `0`.
2. `bun run --cwd apps/marketing lint` exits `0`.
3. `bun run --cwd apps/marketing build` (which runs `scripts/og.tsx`, `docusaurus build` for EN & DE, and `scripts/finish-build.ts`) exits `0` with zero broken links (`onBrokenLinks: "throw"`).
4. **Zero legacy terminology leaks:** `rg -i "shared dataset|data request|geteilte datens|datensatz-anfrag" apps/marketing/src apps/marketing/content/llms` returns `0` unintended hits; also audit `rg -i "governed_table|governed table" apps/marketing/src apps/marketing/content/llms` to confirm only intentional catalog-asset references remain (zero unintended Data Product port hits).
5. **Mandatory Bitol JSON Schema validation of inline landing-page YAML:** Extract both inline YAML snippets (`product.odps.yaml` and `contracts/customer_orders.odcs.yaml`) from `src/content/data-products.ts` (and DE if localized) and validate them strictly against `apps/api/src/standards/odps-v1.1.0.schema.json` and `apps/api/src/standards/odcs-v3.2.0.schema.json` — zero validation errors.
6. **SEO / GEO & `llms.txt` verification:**
   - `apps/marketing/build/llms.txt` and `apps/marketing/build/de/llms.txt` prominently feature `/data-products/` and `/de/data-products/`, ODPS v1.1.0, ODCS v3.2.0, Live SQL + External tables, and zero `"Shared Datasets"`.
   - `apps/marketing/build/data-products.md` and `apps/marketing/build/de/data-products.md` contain ALL 5 Production Guarantees, BOTH `<pre><code>` YAML snippets (verifying `llms-rehype.ts` serializes both `<details open>` AND closed `<details>` cleanly — otherwise render both `<details open>`), Honest Boundaries, all 8 FAQ items, and zero fragmented decorative animation text.
   - `apps/marketing/build/sitemap.xml` includes `/data-products/` and `/de/data-products/` with `priority` `0.9` and paired `hreflang`.
   - `apps/marketing/static/og/en-data-products.png` and `de-data-products.png` exist and render cleanly.
7. **Visual QA (Playwright + image inspection):**
   - Visually inspect every `.webp` screenshot in `apps/marketing/static/marketing/data-products/` (zero dev slugs, zero `admin` avatars, crisp light-mode contrast).
   - Render both `/` and `/data-products/` (plus `/de/` and `/de/data-products/`) in headless Chromium at desktop (`1440×900`) and mobile (`390×844`) viewports in light and dark mode to verify zero overflow, crisp animations, working interactive toggles, and proper `prefers-reduced-motion` behavior.

---

## 10. Calls Made for Human Assessment

The following concrete calls are proposed in this spec — please confirm or adjust before implementation begins:
1. **German URL slug:** `/de/data-products/` (using `src/pages/data-products.tsx`, matching the marketing brief's explicit `/de/data-products` and high DACH search volume for `"Data Products Plattform"`) instead of `/de/datenprodukte/`. (Happy to add a `/de/datenprodukte` → `/de/data-products/` redirect too.)
2. **Homepage `Journey` reorder:** Swapping Stage 04 (`Data Products`) ahead of Stage 05 (`Consume: Power BI, SQL & MCP AI`) so the vertical Journey matches the upgraded 6-step Hero `GovernancePath` (`Package → Consume`) while keeping `#how-share` and `#how-bi` anchor IDs intact.
3. **Homepage `DataProductsSpotlight` section:** Adding a crisp 2-column spotlight band between `Journey` and `Sectors` with a real Storefront screenshot and direct CTA to `/data-products/`.
4. **Phase 1B boundary for `content/blog/cases/*`:** Holding edits to the 11 showcase case walkthrough MDX files until the live `showcases/` workspaces are upgraded and deployed to `showcase.classifyre.com`, so prose and live links stay 100% consistent.
5. **Screenshot reuse vs. fresh capture:** Reusing any clean Skaffold `.webp` screenshots already produced for the docs rewrite (copying into `apps/marketing/static/marketing/data-products/`), and capturing any missing views cleanly from the running Skaffold stack via Playwright.
