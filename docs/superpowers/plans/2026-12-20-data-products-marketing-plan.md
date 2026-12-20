# Classifyre Data Products — Marketing Website & Landing Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reposition `apps/marketing` (EN `/` and DE `/de/`) around runtime-enforced Data Products by upgrading the homepage animations (`ArchitectureDiagram` "Classifyre in the middle", `GovernancePath`, `Journey`, `ShareDemo` → `DataProductsDemo`, `BiDemo`, `GovernDemo`, `AgentsDemo`), adding a homepage `DataProductsSpotlight` section, launching the bespoke 8-section `/data-products/` & `/de/data-products/` commercial landing page with real Skaffold `.webp` screenshots and interactive animations, purging all residual `"Shared Datasets"` / `"Data Requests"` terminology site-wide, and updating JSON-LD, OG cards, sitemap, and curated `llms.txt`.

**Architecture:** Keep the homepage modular under `apps/marketing/src/components/landing/` and `apps/marketing/src/components/demos/` with strict TypeScript EN/DE parity (`LandingCopy`). Build `/data-products/` and `/de/data-products/` as a dedicated Docusaurus i18n page (`apps/marketing/src/pages/data-products.tsx`) backed by typed EN/DE content (`src/content/data-products.ts` + `data-products-de.ts`) and modular section/animation components (`src/components/data-products/*` + `src/components/demos/trust-versioning-demo.tsx`), ensuring 100% of marketing copy, all 5 Production Guarantees, both Bitol ODPS v1.1.0 & ODCS v3.2.0 YAML manifests, and all 8 FAQs remain present in static HTML and survive `llms-rehype.ts`.

**Tech Stack:** Docusaurus v3.10, React 19, TypeScript, Tailwind CSS v4, Lucide icons, `@signalwire/docusaurus-plugin-llms-txt`, Satori + Resvg (`scripts/og.tsx`), Playwright (headless Chromium) + `cwebp` for Skaffold screenshots and visual QA.

**Spec:** `docs/superpowers/specs/2026-12-20-data-products-marketing-design.md`

## Global Constraints
- Full EN (`/`) and DE (`/de/`) parity at compile time via strict TypeScript widening types (`LandingCopy`, `DataProductsPageCopy`) — zero untranslated fallback strings on `/de/`.
- Strict terminology consistency across all non-case marketing files: **Data Product(s)** (in German DACH copy, mix natural **Data Products** in headings/meta/key phrases with **Datenprodukte** as a secondary synonym in running prose — avoid awkward compounds like *Datenprodukt-Storefront*; never *Shared Dataset(s)*, *Data Request(s)*, *geteilte Datensätze*, or *Datensatz-Anfragen*), **Live SQL** + **Built elsewhere** (dbt, Databricks, Spark, Airflow), **Hard-blocked (Restricted)** & **Unbreakable mask floor**, **Time-bound owner consent**, **Self-policing Certification** (`Certified` / `Certified · suspended` / `Certified · needs review`), **Bitol ODPS v1.1.0 + ODCS v3.2.0**, **MCP**.
- SEO/GEO crawlability rule: `apps/marketing/src/plugins/llms-rehype.ts` strips `<button>`, `<input>`, `<select>`, `<svg>`, and `aria-hidden="true"`. All 5 Production Guarantees, both ODPS v1.1.0 and ODCS v3.2.0 YAML blocks (inside native `<details><summary>`, verified in `build/data-products.md`), Honest Boundaries, and all 8 FAQs MUST render in static HTML DOM — never conditionally unmounted behind JS-only tab state. Conversely, mark purely decorative/animated schematic frames inside `DataProductHeroVisual`, `ShareDemo`, and `TrustVersioningDemo` with `aria-hidden="true"` while keeping crisp `<figcaption>` and surrounding semantic prose unhidden.
- Phase 1A Hero CTA rule: `/data-products/` Hero CTAs use **`Deploy with Docker or Helm`** (`/get/`), **`Read the Docs`** (`docs.classifyre.com/data-products/`), and **`See live demo below ↓`** (`#two-ways`) — never sending traffic to `showcase.classifyre.com` under "Inspect Live Storefront" until Phase 1B upgrades the live showcase.
- Delta Sharing accuracy rule: Do NOT claim Data Products are served over the Delta Sharing bridge (keep Delta Sharing scoped to catalog governed tables; omit from `/data-products/` and `ArchitectureDiagram`).
- Mandatory Bitol JSON Schema validation: Inline `product.odps.yaml` and `contracts/customer_orders.odcs.yaml` snippets on `/data-products/` MUST pass strict schema validation against `apps/api/src/standards/odps-v1.1.0.schema.json` and `apps/api/src/standards/odcs-v3.2.0.schema.json`.
- Every interactive animation MUST respect `window.matchMedia("(prefers-reduced-motion: reduce)")` and render meaningful static state immediately when reduced motion is enabled or JS is disabled.
- Every UI screenshot under `apps/marketing/static/marketing/data-products/` MUST be `.webp` (2× DPR, crisp light-mode framing) captured from a clean business-named Skaffold workspace (e.g. **Alpenwerk Analytics** / **Anna Müller**) — zero dev slugs (`dp-round-two`, `smoke_*`) or `admin` avatars.
- Do NOT edit `apps/marketing/content/blog/cases/*` or `apps/marketing/i18n/de/docusaurus-plugin-content-blog-cases/*` in Phase 1A (held for Phase 1B when `showcase.classifyre.com` is re-seeded and deployed).
- `bun run --cwd apps/marketing typecheck`, `bun run --cwd apps/marketing lint`, and `bun run --cwd apps/marketing build` must all exit `0` with zero broken links (`onBrokenLinks: "throw"`).

## Review Focus
1. **Hidden-DOM drop in `llms-full.txt` / `/data-products.md`** — if any guarantee text or YAML manifest is conditionally omitted on initial SSR render, `llms-rehype.ts` omits it from AI crawlers; Task 6 & Task 8 verify all 5 guarantees, both ODPS/ODCS YAML blocks, and all 8 FAQs exist verbatim in `build/data-products.md` and `build/de/data-products.md`.
2. **Broken anchor links after reordering Homepage `Journey`** — moving Data Products (Stage 04) before Consume (Stage 05) must preserve `id="how-share"` and `id="how-bi"` so no inbound links break; Task 2 verifies anchor IDs and full build.
3. **Asymmetric / missing EN ↔ DE locale switching and `hreflang`** — `/data-products/` ↔ `/de/data-products/` must have matching `enPath`/`dePath` in `<MarketingHead>`, `sitemap.xml` priority `0.9` with `hreflang` pairs, and working `TopicLocaleSwitcherNavbarItem`; Task 5 & Task 8 verify `sitemap.xml` and live switching.
4. **Dark-mode and mobile (`390px`) layout breakage in upgraded SVG/grid animations** — `ArchitectureDiagram`, `DataProductsDemo`, `DataProductHeroVisual`, and `TrustVersioningDemo` must avoid horizontal overflow and maintain WCAG AA contrast in both light and dark themes; Task 8 visually audits desktop + mobile in light & dark mode via Playwright.
5. **Residual `"Shared Dataset"` / `"Data Request"` leaks across EN/DE topic pages, JSON-LD, and `llms.txt`** — `topics/en.ts` (47 hits) and `topics/de.ts` (27 hits) plus `seo.tsx` and `content/llms/` must be cleanly migrated without corrupting historical competitor citations; Task 7 & Task 8 verify via `rg` audit and built output inspection.

---

## File Structure

### New Files
- `apps/marketing/static/marketing/data-products/*.webp` (6 crisp UI screenshots captured from Skaffold or synced from verified clean docs captures)
- `apps/marketing/src/components/demos/trust-versioning-demo.tsx` (interactive self-policing Certification + zero-downtime v2 Versioning & Blast-Radius animation)
- `apps/marketing/src/components/landing/data-products-spotlight.tsx` (homepage 2-column Data Products spotlight band between `Journey` and `Sectors`)
- `apps/marketing/src/content/data-products.ts` (typed EN copy + schema-valid Bitol ODPS v1.1.0 & ODCS v3.2.0 YAML strings for `/data-products/`)
- `apps/marketing/src/content/data-products-de.ts` (typed DE copy structurally locked to `DataProductsPageCopy`)
- `apps/marketing/src/components/data-products/hero-visual.tsx` (`DataProductHeroVisual` — animated split card: Live SQL / External → Certified Data Product card → Power BI / psql / MCP AI fan-out)
- `apps/marketing/src/components/data-products/odps-preview.tsx` (crawlable `<details>` Bitol ODPS v1.1.0 + ODCS v3.2.0 YAML viewer with copy button & schema-validated badge)
- `apps/marketing/src/components/data-products/data-products-page.tsx` (8-section `/data-products/` commercial landing page layout shared by EN & DE)
- `apps/marketing/src/pages/data-products.tsx` (Docusaurus page entry wiring `<Layout>`, `<MarketingHead>`, `BreadcrumbList` + `SoftwareApplication` + `FAQPage` JSON-LD, and OG image)

### Modified Files
- `apps/marketing/src/components/landing/governance-path.tsx` (swap step 5/6 icons to `Package` and `BarChart3`)
- `apps/marketing/src/components/landing/tension.tsx` (upgrade `ArchitectureDiagram` icons, captions, and `/data-products/` link)
- `apps/marketing/src/components/landing/journey.tsx` (preserve `#how-share` / `#how-bi`, map `Package` icon for Data Products)
- `apps/marketing/src/components/landing/index.tsx` (insert `<DataProductsSpotlight locale={locale} />` between `Journey` and `Sectors`)
- `apps/marketing/src/components/landing/sectors.tsx` (subtle muted paper surface separation below `DataProductsSpotlight`)
- `apps/marketing/src/components/demos/share-demo.tsx` (upgrade to 2-mode `Live SQL` ↔ `Built Elsewhere (dbt / Databricks)` interactive Data Products demo with `Restricted` hard-block, time-bound owner consent, `Certified · v1.0.0`, and `ODPS v1.1 · ODCS v3.2`)
- `apps/marketing/src/components/demos/bi-demo.tsx` (upgrade to consume `products.customer_revenue.main` + show MCP AI Agent consumer alongside Power BI)
- `apps/marketing/src/components/demos/govern-demo.tsx` (upgrade contract export preview to reference ODPS v1.1.0 + ODCS v3.2.0 and Data Products)
- `apps/marketing/src/components/demos/agents-demo.tsx` (replace `"Zero-Copy Shared Datasets"` footer + reference Data Product Consent Reviewer)
- `apps/marketing/src/components/demos/index.tsx` (register `"trust-versioning"` `DemoId` alongside existing IDs)
- `apps/marketing/src/content/landing.ts` & `apps/marketing/src/content/landing-de.ts` (upgrade Hero lede, 6-step `path`, `tension` diagram & notes, reordered `journey`, new `spotlight` copy, updated `faq`)
- `apps/marketing/src/components/about-pillars.tsx` (Capabilities 03, 05, 06 EN + DE)
- `apps/marketing/src/lib/site.ts` (add `routes.dataProducts = "/data-products"` and deep doc sub-links `docs.dataProductsExternal`, `docs.dataProductsGovernance`, `docs.dataProductsStandards`)
- `apps/marketing/src/lib/seo.tsx`, `apps/marketing/src/lib/seo-schemas.ts`, `apps/marketing/src/i18n-data/{en,de}.json` (updated `SoftwareApplication` JSON-LD & site metadata)
- `apps/marketing/docusaurus.config.ts` (Navbar #1 item under `Product`/`Produkt`, sitemap priority `0.9` + `contentLastmod`, `/shared-datasets` & `/data-requests` redirects)
- `apps/marketing/src/theme/Footer/index.tsx` (prepend `Data Products` / `Datenprodukte` as #1 item in Footer `Governance` column)
- `apps/marketing/scripts/og.tsx` (generate `en-data-products.png` and `de-data-products.png`)
- `apps/marketing/content/llms/en.md` & `apps/marketing/content/llms/de.md` (curated AI-crawler indexes)
- `apps/marketing/src/views/{en,de}/security.tsx`, `support.tsx`, `made-in-europe.tsx`, `apps/marketing/src/content/get.ts`, `get-de.ts`, `apps/marketing/src/content/topics/en.ts`, `apps/marketing/src/content/topics/de.ts` (site-wide legacy terminology purge)

---

### Task 1: Capture / Sync Clean `.webp` Product Screenshots from Skaffold

**Files:**
- Create: `apps/marketing/static/marketing/data-products/storefront-overview.webp`
- Create: `apps/marketing/static/marketing/data-products/external-product-designer.webp`
- Create: `apps/marketing/static/marketing/data-products/waiting-on-you-consent.webp`
- Create: `apps/marketing/static/marketing/data-products/product-certification-health.webp`
- Create: `apps/marketing/static/marketing/data-products/product-versions-blast-radius.webp`
- Create: `apps/marketing/static/marketing/data-products/product-connect-dialog.webp`

**Interfaces:**
- Produces: 6 verified `.webp` assets served at `/marketing/data-products/<filename>.webp` for Tasks 2 and 5.

- [ ] **Step 1: Audit existing verified screenshots in `apps/documentation/docs/data-products/images/`**
  Check which of the 6 target filenames already exist from the clean business-named docs capture run. Copy any matching verified `.webp` files into `apps/marketing/static/marketing/data-products/`.
- [ ] **Step 2: Capture any missing screenshots from the running local Skaffold stack**
  Using Playwright against `http://localhost:3000` (signed into a clean business-named workspace such as **Alpenwerk Analytics** as a realistic persona like **Anna Müller** — never `admin` or dev slugs), capture light-mode 2× DPR PNGs of any missing views (16:10 framing, crisp viewport `1440×900`) and convert with `cwebp -q 90` into `apps/marketing/static/marketing/data-products/`. Keep any Playwright capture script in conversation scratch space only (never committed to repo).
- [ ] **Step 3: Visually inspect every `.webp` image**
  Open all 6 `.webp` files with `read_file` to verify crisp typography, zero clipping, zero `admin` avatars, and zero dev test slugs.
- [ ] **Step 4: Commit**
  ```bash
  git add apps/marketing/static/marketing/data-products/
  git commit -m "assets(marketing): add clean Data Products UI screenshots"
  ```

---

### Task 2: Upgrade Homepage Animations & Copy ("Classifyre in the Middle", Hero 6-Step Flow, Reordered `Journey` & `DataProductsSpotlight`)

**Files:**
- Modify: `apps/marketing/src/lib/site.ts`
- Modify: `apps/marketing/src/components/landing/governance-path.tsx`
- Modify: `apps/marketing/src/components/landing/tension.tsx`
- Modify: `apps/marketing/src/components/landing/journey.tsx`
- Modify: `apps/marketing/src/components/landing/sectors.tsx`
- Modify: `apps/marketing/src/components/landing/index.tsx`
- Create: `apps/marketing/src/components/landing/data-products-spotlight.tsx`
- Modify: `apps/marketing/src/content/landing.ts`
- Modify: `apps/marketing/src/content/landing-de.ts`

**Interfaces:**
- Consumes: `/marketing/data-products/storefront-overview.webp` (Task 1), `routes.dataProducts` (`"/data-products"`).
- Produces: `DataProductsSpotlight({ locale }: { locale: Locale })`, updated `LandingCopy` (including `spotlight` section & upgraded `path`/`tension`/`journey`/`faq` in both EN & DE).

- [ ] **Step 1: Add Data Products routes & doc sub-links to `apps/marketing/src/lib/site.ts`**
  Add `routes.dataProducts = "/data-products"` and `docs.dataProductsExternal`, `docs.dataProductsGovernance`, `docs.dataProductsStandards`, `docs.dataProductsVersioning` pointing to the matching `https://docs.classifyre.com/data-products/.../` pages.
- [ ] **Step 2: Upgrade `GovernancePath` icons (`governance-path.tsx`) and 6-step copy (`landing.ts` & `landing-de.ts`)**
  Update `ICONS` to `[Database, FileSearch, Users, EyeOff, Package, BarChart3]` and replace `enPath` / `de.path` with the 6-step `Connect → Detect → Govern → Protect → Package → Consume` copy from Spec §5.1.
- [ ] **Step 3: Upgrade "Classifyre in the middle" (`ArchitectureDiagram` in `tension.tsx` + `landing*.ts`)**
  Update `PILLAR_ICONS` (`[ScanSearch, Users, EyeOff, PackageCheck]`) and `TOOL_ICONS` (`[BarChart3, Table2, Bot, Terminal]`). Replace `diagram.leftSources` (include `dbt · Databricks · Spark`), `diagram.centerPillars` (04 = `Certified Data Products (ODPS/CS)`), `diagram.rightTools` (remove `Governed Shared Datasets` / `Gesteuerte Shared Datasets`; use `Power BI & Tableau`, `Excel & ODBC Clients`, `AI Agents via MCP`, `Governed SQL & Storefront`), update `notes[2]`, and add a subtle link to `/data-products/` inside `<figcaption>`.
- [ ] **Step 4: Reorder `Journey` stages (`journey.tsx` + `landing*.ts`) and update Hero `lede` & `faq`**
  Reorder `stages` to `[discover, access, mask, share, bi, govern]` while keeping `id="how-share"` and `id="how-bi"` intact. Map `share` to `Package` icon in `journey.tsx`. Update Stage 04 (`Data Products`: title, bullets, primary link `/data-products/`, secondary link `docs.dataProducts`), Stage 05 (`Consume Anywhere: Power BI, Excel, SQL & MCP AI`), Stage 06 (`Self-Policing Trust, Quality & Open Contracts` with `ODCS v3.2 + ODPS v1.1`), Hero `lede`, and FAQ items (rewrite Q4 for Data Products; replace all `"shared datasets"` in Q3, Q7, Q9, Q10 in both EN and DE).
- [ ] **Step 5: Create `DataProductsSpotlight` (`src/components/landing/data-products-spotlight.tsx`) and wire into `LandingPage`**
  Render a tight, visual-first 2-column light/paper **"Inside the Data Products Storefront"** section between `<Journey />` and `<Sectors />` — distinct from Stage 04's schematic demo — leading with the framed `storefront-overview.webp` screenshot, 3 crisp proof points (not a repeat of the 5 pillars), and prominent CTAs to `/data-products/` and `docs.dataProducts`. Give `<Sectors />` a subtle `border-t-2 border-foreground/15 bg-muted/25` surface transition.
- [ ] **Step 6: Verify TypeScript and lint**
  Run: `bun run --cwd apps/marketing typecheck && bun run --cwd apps/marketing lint`
  Expected: exits `0` with zero errors.
- [ ] **Step 7: Commit**
  ```bash
  git add apps/marketing/src/lib/site.ts apps/marketing/src/components/landing/ apps/marketing/src/content/landing.ts apps/marketing/src/content/landing-de.ts
  git commit -m "feat(marketing): upgrade homepage flow, Classifyre-in-the-middle diagram, and Data Products spotlight"
  ```

---

### Task 3: Enrich Existing Interactive Demos (`ShareDemo`, `BiDemo`, `GovernDemo`, `AgentsDemo`)

**Files:**
- Modify: `apps/marketing/src/components/demos/share-demo.tsx`
- Modify: `apps/marketing/src/components/demos/bi-demo.tsx`
- Modify: `apps/marketing/src/components/demos/govern-demo.tsx`
- Modify: `apps/marketing/src/components/demos/agents-demo.tsx`

**Interfaces:**
- Produces: Backwards-compatible `ShareDemo`, `BiDemo`, `GovernDemo`, `AgentsDemo` (`{ locale: Locale; caption?: string }`), with `ShareDemo` now supporting an optional `initialMode?: "live-sql" | "external"` prop for reuse on `/data-products/`.

- [ ] **Step 1: Upgrade `ShareDemo` (`share-demo.tsx`) to interactive 2-mode Live SQL + External (dbt / Databricks) Data Products demo**
  Add a compact brutalist 2-mode switcher (`Live SQL · Visual Canvas` ↔ `Built Elsewhere · dbt / Databricks`) at the top of the frame (auto-alternates cleanly on loop if user hasn't interacted; switches immediately on click; respects `prefers-reduced-motion`).
  - **Live SQL mode:** `crm.public.customers` (`email [hashed]`, `national_id [RESTRICTED · blocked]`) + `lake.sales.orders` → SVG join → generated SQL for `products.customer_revenue.main` → `Approved by customers owner · 90d` → stamp `Certified · v1.0.0` + `ODPS v1.1 · ODCS v3.2`.
  - **External mode:** Materialized Gold table `dbt_gold.customer_orders` → explicit column checkboxes (no `SELECT *`, `national_id` locked & disabled `Restricted in crm.customers`) → `5-hop Column lineage verified` badge + inherited `email [hashed]` → owner approval → stamp `Built elsewhere · Certified · v1.0.0` at `products.customer_orders.main`.
- [ ] **Step 2: Enrich `BiDemo` (`bi-demo.tsx`) to consume `products.customer_revenue.main` + MCP AI Agent**
  Update the connection tables field to `products.customer_revenue.main (v1.0.0 · Certified)` and add a compact `MCP AI Agent (Claude / ChatGPT)` status chip/row beside or below the report panel showing the assistant receiving the same masked values, live `Healthy · Certified` status, and context contract — with the audit log line recording both `Power BI` and `MCP` reads.
- [ ] **Step 3: Enrich `GovernDemo` (`govern-demo.tsx`) for ODPS v1.1.0 + ODCS v3.2.0**
  Update the exported contract preview in EN and DE to display `ODPS v1.1.0 + ODCS v3.2.0` (`kind: DataProduct` linked via `contractId` to `kind: DataContract · v3.2.0`) and update the button label to `Export ODPS + ODCS` / `ODPS + ODCS exportieren`.
- [ ] **Step 4: Clean up `AgentsDemo` (`agents-demo.tsx`)**
  Replace `"Zero-Copy Shared Datasets"` with localized `"Governed Data Products"` / `"Gesteuerte Datenprodukte"` and reference `Data Product Consent Reviewer` in the Tab 01 provenance/rule strip context where appropriate.
- [ ] **Step 5: Verify TypeScript and lint**
  Run: `bun run --cwd apps/marketing typecheck && bun run --cwd apps/marketing lint`
  Expected: exits `0`.
- [ ] **Step 6: Commit**
  ```bash
  git add apps/marketing/src/components/demos/
  git commit -m "feat(marketing): enrich Data Products, BI/MCP, Governance, and Agents animations"
  ```

---

### Task 4: Build Dedicated Data Products Interactive Components (`DataProductHeroVisual`, `TrustVersioningDemo`, `OdpsPreview`)

**Files:**
- Create: `apps/marketing/src/components/demos/trust-versioning-demo.tsx`
- Modify: `apps/marketing/src/components/demos/index.tsx`
- Create: `apps/marketing/src/components/data-products/hero-visual.tsx`
- Create: `apps/marketing/src/components/data-products/odps-preview.tsx`

**Interfaces:**
- Produces:
  - `TrustVersioningDemo({ locale, mode, caption }: { locale: Locale; mode?: "certification" | "versioning"; caption?: string })` + `"trust-versioning"` entry in `DemoId`.
  - `DataProductHeroVisual({ locale }: { locale: Locale })`
  - `OdpsPreview({ locale, odpsYaml, odcsYaml, labels }: OdpsPreviewProps)`

- [ ] **Step 1: Build `TrustVersioningDemo` (`src/components/demos/trust-versioning-demo.tsx`) and register in `demos/index.tsx`**
  Implement two modes (`certification` and `versioning`, with top switcher when uncontrolled, or pinned when `mode` prop is passed) using `DemoFrame` + `useTimeline` from `timeline.tsx`:
  - `certification`: `Healthy + Certified` → upstream `erp.public.orders` freshness failure (or upstream external schema drift) → cascade arrow → `Degraded`/`Unavailable` + **`Certified · suspended`** → freshness recovers → `Certified` → breaking `v2.0.0` promoted to `Main` → **`Certified · needs review`** (human re-certification required).
  - `versioning`: **Who uses this** blast-radius bar (`14 Power BI readers · 2 downstream products · 38 MCP reads / 30d`) → publish `v2.0.0` side-by-side at `products.commerce.customer_orders_v2_0_0` while `v1.0.0` remains `Main` (`0 broken dashboards`) → click **`Make it the main version`** → `v2.0.0` promoted to `Main`, `v1.0.0` marked `Available · Ends 2027-06-30`.
  Mark purely decorative animated sub-trees `aria-hidden="true"` while keeping crisp `<figcaption>` and static status summaries visible for `prefers-reduced-motion`, SSR, and `llms.txt`.
- [ ] **Step 2: Build `DataProductHeroVisual` (`src/components/data-products/hero-visual.tsx`)**
  Implement the animated split hero card for `/data-products/`:
  - Left column: pulsing input selector (`Live SQL · Join up to 8 sources` ↔ `External Table · dbt / Databricks / Spark`).
  - Centerpiece card: **`Customer Orders · v1.0.0`** (`products.commerce.customer_orders`) with three live badges (`Healthy`, `Certified`, `Column Lineage Verified`), mask floor strip (`email: hashed · national_id: hard-blocked`), and `Bitol ODPS v1.1 · ODCS v3.2` badge.
  - Right column: animated conduit lines fanning out to `Power BI / Excel`, `psql / SQL Gateway`, and `Claude / ChatGPT (MCP)` with live audit pulse.
- [ ] **Step 3: Build `OdpsPreview` (`src/components/data-products/odps-preview.tsx`)**
  Implement a clean dark-surface standards viewer with a **`Validated against official Bitol JSON Schemas`** badge and two native `<details>` blocks (`<details open>` for `product.odps.yaml` — ODPS v1.1.0, `<details>` for `contracts/customer_orders.odcs.yaml` — ODCS v3.2.0), each with a Copy button (using a `<button>` that `llms-rehype.ts` cleanly drops while leaving `<details><summary>` and `<pre><code>` 100% intact in static HTML and `/data-products.md`!).
- [ ] **Step 4: Verify TypeScript and lint**
  Run: `bun run --cwd apps/marketing typecheck && bun run --cwd apps/marketing lint`
  Expected: exits `0`.
- [ ] **Step 5: Commit**
  ```bash
  git add apps/marketing/src/components/demos/trust-versioning-demo.tsx apps/marketing/src/components/demos/index.tsx apps/marketing/src/components/data-products/
  git commit -m "feat(marketing): add DataProductHeroVisual, TrustVersioningDemo, and crawlable OdpsPreview"
  ```

---

### Task 5: Create Bilingual `/data-products/` & `/de/data-products/` Landing Page + Navigation, Sitemap, OG Cards & JSON-LD

**Files:**
- Create: `apps/marketing/src/content/data-products.ts`
- Create: `apps/marketing/src/content/data-products-de.ts`
- Create: `apps/marketing/src/components/data-products/data-products-page.tsx`
- Create: `apps/marketing/src/pages/data-products.tsx`
- Modify: `apps/marketing/docusaurus.config.ts`
- Modify: `apps/marketing/src/theme/Footer/index.tsx`
- Modify: `apps/marketing/scripts/og.tsx`
- Modify: `apps/marketing/src/lib/seo.tsx`

**Interfaces:**
- Consumes: `DataProductHeroVisual`, `ShareDemo`, `TrustVersioningDemo`, `OdpsPreview` (Tasks 3–4), all 6 `.webp` screenshots (Task 1), `FaqList`, `DockerRunBlock`, `MarketingHead`.
- Produces: Public routes `/data-products/` and `/de/data-products/`, generated `static/og/en-data-products.png` and `static/og/de-data-products.png`, Navbar & Footer links, sitemap priority `0.9`, `/shared-datasets` & `/data-requests` redirects.

- [ ] **Step 1: Author typed EN & DE content (`src/content/data-products.ts` & `data-products-de.ts`)**
  Write all 8 sections in crisp, answer-first executive buyer language (EN + DACH-optimized DE targeting *Data Products Plattform*, *DSGVO-konforme Datenprodukte*, *Souveräne Data Governance Open Source*, *AI-Ready Datenprodukte*), including:
  - Verified Bitol ODPS v1.1.0 YAML (`product.odps.yaml`) and ODCS v3.2.0 YAML (`contracts/customer_orders.odcs.yaml`) aligned verbatim with `apps/documentation/docs/data-products/odps-and-contracts.mdx`.
  - All 5 Production Guarantees, 4-step Idea-to-Certified flow, 4 Honest Boundaries, and 8 citable Buyer FAQs.
- [ ] **Step 2: Build `DataProductsPage` (`src/components/data-products/data-products-page.tsx`) and `src/pages/data-products.tsx`**
  Implement all 8 sections following Spec §6's alternating dark/paper/muted band rhythm. In Section 4 (The 5 Production Guarantees), render a sticky left quick-jump index on desktop with **all 5 guarantee sections always rendered in semantic DOM** (combining the 6 `.webp` screenshots with `TrustVersioningDemo` in `certification` and `versioning` modes) so 100% of copy and `<figure>` captions are crawlable by Google and `llms-full.txt`.
  In `src/pages/data-products.tsx`, wire `<MarketingHead>` with `enPath="/data-products/"`, `dePath="/de/data-products/"`, `ogImage(locale, "data-products", ...)`, and JSON-LD schemas: `generateBreadcrumbSchema`, `generateSoftwareSchema` (with Data Products / ODPS v1.1.0 / ODCS v3.2.0 / MCP features), and `generateFaqSchema`.
- [ ] **Step 3: Wire Navbar, Footer, Sitemap, Redirects, and OG Card Generation**
  - `apps/marketing/docusaurus.config.ts`:
    - Insert `{ label: de ? "Data Products" : "Data Products", to: "/data-products/" }` as the **1st item** in the `Product` / `Produkt` dropdown.
    - Add `pathname === "/data-products/" || pathname === "/de/data-products/"` to the `priority = 0.9` sitemap branch and set `contentLastmod` (`"2026-12-20"`).
    - Add client redirects `{ from: "/shared-datasets", to: "/data-products/" }`, `{ from: "/data-requests", to: "/data-products/" }`, and `{ from: "/datenprodukte", to: "/data-products/" }` (Docusaurus builds EN and DE separately, producing `/de/shared-datasets`, `/de/data-requests`, and `/de/datenprodukte` → `/de/data-products/` automatically).
  - `apps/marketing/src/theme/Footer/index.tsx`: Prepend `{ label: "Data Products", href: locale === "de" ? "/de/data-products/" : "/data-products/" }` as the 1st item under `Governance`.
  - `apps/marketing/scripts/og.tsx`: Add EN (`"Data Products That\nEnforce Themselves."`) and DE (`"Data Products, die sich\nselbst durchsetzen."`) OG cards for `"data-products"`.
  - `apps/marketing/src/lib/seo.tsx`: Update `generateSoftwareSchema` `description` and `featureList` (EN + DE) to replace `"shared datasets"` / `"dataset requests"` with runtime-enforced Data Products (Live SQL + dbt/Databricks/Spark), Bitol ODPS v1.1.0 & ODCS v3.2.0, self-suspending certification, safe versioning, and MCP context contracts.
- [ ] **Step 4: Validate inline ODPS v1.1.0 & ODCS v3.2.0 YAML against official Bitol JSON Schemas, generate OG PNGs, and verify TypeScript + lint**
  Run a validation check against `apps/api/src/standards/odps-v1.1.0.schema.json` and `apps/api/src/standards/odcs-v3.2.0.schema.json`, then run `bun run --cwd apps/marketing og && bun run --cwd apps/marketing typecheck && bun run --cwd apps/marketing lint`.
  Expected: both YAML snippets pass Bitol JSON Schema validation with 0 errors; `en-data-products.png` and `de-data-products.png` generated cleanly; typecheck & lint exit `0`.
- [ ] **Step 5: Commit**
  ```bash
  git add apps/marketing/src/content/data-products*.ts apps/marketing/src/components/data-products/ apps/marketing/src/pages/data-products.tsx apps/marketing/docusaurus.config.ts apps/marketing/src/theme/Footer/index.tsx apps/marketing/scripts/og.tsx apps/marketing/src/lib/seo.tsx apps/marketing/static/og/
  git commit -m "feat(marketing): launch bilingual /data-products/ landing page with nav, OG cards, and JSON-LD"
  ```

---

### Task 6: Update Curated `llms.txt` (EN + DE), Metadata & Core Static Views

**Files:**
- Modify: `apps/marketing/content/llms/en.md`
- Modify: `apps/marketing/content/llms/de.md`
- Modify: `apps/marketing/src/lib/seo-schemas.ts`
- Modify: `apps/marketing/src/i18n-data/en.json`
- Modify: `apps/marketing/src/i18n-data/de.json`
- Modify: `apps/marketing/src/components/about-pillars.tsx`
- Modify: `apps/marketing/src/views/en/security.tsx`
- Modify: `apps/marketing/src/views/de/security.tsx`
- Modify: `apps/marketing/src/views/en/support.tsx`
- Modify: `apps/marketing/src/views/de/support.tsx`
- Modify: `apps/marketing/src/views/en/made-in-europe.tsx`
- Modify: `apps/marketing/src/views/de/made-in-europe.tsx`
- Modify: `apps/marketing/src/content/get.ts`
- Modify: `apps/marketing/src/content/get-de.ts`

**Interfaces:**
- Produces: Clean `llms.txt` source files, updated site-wide metadata, and zero legacy terminology across all non-topic marketing views.

- [ ] **Step 1: Rewrite `apps/marketing/content/llms/en.md` and `de.md`**
  Update Overview, Core Capabilities (replace `"Dataset requests & governed Shared Datasets"` and remove the obsolete `"scheduled Parquet/Delta materialization is planned under Coming next"` parenthetical), and list `[Data Products](https://www.classifyre.com/data-products/)` / `[Datenprodukte](https://www.classifyre.com/de/data-products/)` and `[Data Products documentation](https://docs.classifyre.com/data-products/)` prominently under Key pages.
- [ ] **Step 2: Update `about-pillars.tsx`, `views/{en,de}/*`, `content/get*.ts`, `seo-schemas.ts`, and `i18n-data/*.json`**
  - `about-pillars.tsx`: Rewrite Capability 05 (`05 · Governed Data Products` / `05 · Gesteuerte Datenprodukte`, linking to `/data-products/`), clean up Capability 03 (`shared datasets` → `Data Products`) and Capability 06 (`ODCS v3.2 + ODPS v1.1`).
  - `views/{en,de}/security.tsx`: Update `"Shared Datasets strict floor"` → `"Data Products strict floor"` (covering Live SQL & External tables, hard-blocked Restricted columns, and fail-closed Block) and purge all 6 occurrences per locale.
  - `views/{en,de}/support.tsx`, `views/{en,de}/made-in-europe.tsx`, `content/get.ts`, `content/get-de.ts`, `seo-schemas.ts`, `i18n-data/{en,de}.json`: Replace every remaining `"shared dataset(s)"` / `"dataset request(s)"` with `"Data Product(s)"` / `"Data Product proposals"`.
- [ ] **Step 3: Verify TypeScript and lint**
  Run: `bun run --cwd apps/marketing typecheck && bun run --cwd apps/marketing lint`
  Expected: exits `0`.
- [ ] **Step 4: Commit**
  ```bash
  git add apps/marketing/content/llms/ apps/marketing/src/lib/seo-schemas.ts apps/marketing/src/i18n-data/ apps/marketing/src/components/about-pillars.tsx apps/marketing/src/views/ apps/marketing/src/content/get*.ts
  git commit -m "chore(marketing): update llms.txt, metadata, and static views for Data Products"
  ```

---

### Task 7: Purge Legacy Terminology Across All 8 Evergreen Topic & Comparison Pages (EN + DE)

**Files:**
- Modify: `apps/marketing/src/content/topics/en.ts` (47 legacy hits)
- Modify: `apps/marketing/src/content/topics/de.ts` (27 legacy hits)

**Interfaces:**
- Produces: Terminology-clean EN & DE topic/comparison pages citing **Data Products**, **ODPS v1.1 + ODCS v3.2**, and linking to `/data-products/` (EN) / `/de/data-products/` (DE) where helpful.

- [ ] **Step 1: Update `apps/marketing/src/content/topics/en.ts`**
  Systematically replace every `"Shared Dataset(s)"`, `"shared dataset(s)"`, `"dataset request(s)"`, and `"data request(s)"` across all 8 topics (`data-access-governance`, `automated-data-governance`, `immuta-alternative`, `unity-catalog-alternative`, `datahub-openmetadata-comparison`, `delta-sharing-alternative`, `salesforce-data-governance`, `crm-data-governance`) with buyer-accurate **Data Product(s)** / **Data Product proposal(s)** wording (preserving any literal quoted third-party product terminology). Where appropriate (e.g., `data-access-governance`, `automated-data-governance`, `delta-sharing-alternative`, `datahub-openmetadata-comparison`), add a natural cross-link to `/data-products/` and mention Live SQL + External tables + ODPS v1.1 / ODCS v3.2.
- [ ] **Step 2: Update `apps/marketing/src/content/topics/de.ts`**
  Apply the exact paired German updates across all 8 German topics (`Shared Datasets` / `geteilte Datensätze` / `Datensatz-Anfragen` → `Datenprodukte` / `Datenprodukt-Vorschläge`), preserving structural parity with `en.ts`.
- [ ] **Step 3: Audit zero unintended legacy terms across `apps/marketing/src` and `apps/marketing/content/llms`**
  Run: `rg -n -i "shared dataset|data request|geteilte datens|datensatz-anfrag" apps/marketing/src apps/marketing/content/llms`
  Expected: `0` unintended matches (only intentional redirect path strings in `docusaurus.config.ts` if checked, none in `src/` or `content/llms/`).
- [ ] **Step 4: Verify TypeScript and lint**
  Run: `bun run --cwd apps/marketing typecheck && bun run --cwd apps/marketing lint`
  Expected: exits `0`.
- [ ] **Step 5: Commit**
  ```bash
  git add apps/marketing/src/content/topics/en.ts apps/marketing/src/content/topics/de.ts
  git commit -m "chore(marketing): migrate EN and DE topic & comparison pages from Shared Datasets to Data Products"
  ```

---

### Task 8: Full Build, SEO/GEO `llms.txt` Audit & Desktop/Mobile Visual QA

**Files:**
- Verify generated build outputs under `apps/marketing/build/` (not committed)

- [ ] **Step 1: Run full typecheck, lint, and production build**
  Run:
  ```bash
  bun run --cwd apps/marketing typecheck && bun run --cwd apps/marketing lint && bun run --cwd apps/marketing build
  ```
  Expected: exits `0` with zero broken links (`onBrokenLinks: "throw"`), zero `onBrokenAnchors` warnings on modified pages, and `finish-build.ts` printing EN and DE `llms.txt` stats.
- [ ] **Step 2: Audit built SEO/GEO artifacts (`llms.txt`, `.md`, `sitemap.xml`, OG cards, YAML schema, terminology hygiene)**
  Run automated checks verifying:
  - Both inline YAML snippets in `src/content/data-products.ts` validate cleanly against `apps/api/src/standards/odps-v1.1.0.schema.json` and `apps/api/src/standards/odcs-v3.2.0.schema.json`.
  - `rg -i "shared dataset|data request|geteilte datens|datensatz-anfrag" apps/marketing/src apps/marketing/content/llms` returns `0` unintended hits, and `rg -i "governed_table|governed table"` confirms only intentional catalog-asset mentions.
  - `apps/marketing/build/llms.txt` and `apps/marketing/build/de/llms.txt` include `/data-products/` & `/de/data-products/`, `ODPS v1.1`, `ODCS v3.2`, and zero `"Shared Datasets"`.
  - `apps/marketing/build/data-products.md` and `apps/marketing/build/de/data-products.md` contain all 5 Production Guarantees, both `apiVersion: v1.1.0` (ODPS) and `apiVersion: v3.2.0` (ODCS) `<pre><code>` YAML blocks (confirming `llms-rehype.ts` preserves closed `<details>`), Honest Boundaries, all 8 FAQ questions/answers, and clean prose without fragmented decorative animation text.
  - `apps/marketing/build/sitemap.xml` includes `<loc>https://www.classifyre.com/data-products/</loc>` and `<loc>https://www.classifyre.com/de/data-products/</loc>` with `<priority>0.9</priority>` and paired `hreflang` links.
  - Visually inspect `apps/marketing/static/og/en-data-products.png` and `de-data-products.png` with `read_file`.
- [ ] **Step 3: Visual QA in Playwright across light/dark modes and desktop/mobile viewports**
  Serve the built site (`bun run --cwd apps/marketing serve`) and capture Playwright screenshots (saved to scratch directory only) of:
  - `/` and `/de/` (`GovernancePath`, `ArchitectureDiagram` "Classifyre in the middle", upgraded `Journey` demos, `DataProductsSpotlight`) at `1440×900` (light & dark) and `390×844` (mobile).
  - `/data-products/` and `/de/data-products/` (Hero split card, Problem Strip, Two Ways to Build + `DataProductsDemo`, 5 Production Guarantees + `TrustVersioningDemo`, 4-Step flow, ODPS/ODCS `<details>`, Honest Boundaries, FAQ) at `1440×900` (light & dark) and `390×844` (mobile).
  Inspect screenshots via `read_file` to verify zero horizontal overflow, clean animation contrast, and working interactive mode toggles.
- [ ] **Step 4: Confirm clean working tree**
  Run: `git status`
  Expected: zero untracked temporary scripts or scratch screenshots inside the repository.
