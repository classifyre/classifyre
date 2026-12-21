# Data Products User Documentation Rewrite — Implementation Plan

> **For agentic workers:** Executing inline via `superpowers:executing-plans` under `/goal` autonomy. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rewrite `apps/documentation/docs/data-products/` into a 7-page, task-oriented, SEO/GEO-friendly user manual with clean `.webp` screenshots from a realistic business-named showcase workspace, 5 branded static `.webp` flow diagrams (zero Mermaid), and full cross-site terminology & link cleanup.

**Architecture:** Co-locate all 7 MDX pages under `apps/documentation/docs/data-products/` and all `.webp` images under `apps/documentation/docs/data-products/images/`. Use standard Markdown image embeds (`![alt](./images/foo.webp)` + italic caption) so Docusaurus builds hashed assets with hairline borders and `llms-rehype.ts` preserves every image description in `llms.txt` and per-page `.md`. Wire sidebar navigation, legacy redirects, and neighboring cross-links cleanly.

**Tech Stack:** Docusaurus v3.10, MDX, React, `@signalwire/docusaurus-plugin-llms-txt`, Playwright (headless Chromium), `cwebp`, Classifyre local dev stack (Keycloak + API + Web).

**Spec:** `docs/superpowers/specs/2026-12-20-data-products-docs-design.md`

## Global Constraints
- Zero Mermaid diagrams and zero inline `<svg>` / raw `<figure>` JSX in `apps/documentation/docs/data-products/`.
- Every image committed as `.webp` under `apps/documentation/docs/data-products/images/`, embedded via `![descriptive alt](./images/<name>.webp)` followed by an italic caption line.
- No dev workspace slugs (`dp-round-two`, `smoke_*`) or `admin` avatars/emails in screenshots — capture from a clean business-named workspace with realistic team and persona names.
- Strict terminology consistency: **Data Product** (never *Shared Dataset* / *Virtual Dataset*), **Live SQL** / **Built elsewhere** (and **In Classifyre** / **Elsewhere** in Basics), **Governed Asset**, **Owning team / Reader groups**, **Owner approval / Consent**, **Hard-blocked (Restricted)** & **Mask floor**, **Certified · suspended** vs. **Certified · needs review**.
- Every page leads with a 2-sentence plain-English summary, uses bold for exact UI labels and inline code for paths/addresses/capabilities, states limits honestly, and pairs major concepts with concrete examples.
- `bun run --cwd apps/documentation typecheck` and `bun run --cwd apps/documentation build` must pass with zero broken links or broken anchor warnings.

## Review Focus
1. **Broken anchors or redirects across the docs site** — verify `docusaurus build` emits zero `onBrokenLinks` errors and zero `onBrokenAnchors` warnings for any `/data-products` route or anchor.
2. **Image serialization in `llms.txt` and per-page `.md`** — verify every page's built `build/data-products/**/index.md` contains readable `![alt](...)` lines and zero stripped/garbled HTML.
3. **Visual quality and realism of screenshots** — visually inspect every `.webp` image via `read_file` to confirm crisp typography, no clipped text, no `admin` avatars, and no dev test slugs.
4. **Factual fidelity to code** — every UI label, filter, role, capability, guardrails list, ODPS/ODCS field, REST path, and MCP tool matches the verified `feat/data-products` codebase.
5. **Page 5 scannability** — `governance-and-trust.mdx` starts with an **On this page** jump table, uses compact reference tables, and avoids duplicating Page 6's troubleshooting section.

---

### Task 1: Render 5 Branded Static `.webp` Flow Diagrams
**Files:**
- Scratch script: `<scratch>/render_flows.mjs`
- Create: `apps/documentation/docs/data-products/images/data-product-architecture-flow.webp`
- Create: `apps/documentation/docs/data-products/images/data-product-lifecycle-flow.webp`
- Create: `apps/documentation/docs/data-products/images/upstream-consent-flow.webp`
- Create: `apps/documentation/docs/data-products/images/masking-and-lineage-flow.webp`
- Create: `apps/documentation/docs/data-products/images/versioning-and-certification-flow.webp`

- [ ] **Step 1:** Author Playwright HTML→PNG→`cwebp` script using Classifyre brutalist palette (`#f5f5f5`, `#ffffff`, `#0a0a0a`, `#b7ff00`, `#4d6b00`, `#ff2b2b`, `#0ea5e9`) and `@fontsource` fonts from `apps/documentation/node_modules`.
- [ ] **Step 2:** Render all 5 diagrams at 2× DPR and convert to `.webp` (`-q 90`).
- [ ] **Step 3:** Visually inspect all 5 `.webp` diagrams with `read_file` and fix any clipping, crowding, or contrast issues.

---

### Task 2: Prepare Clean Showcase Workspace & Capture Live UI Screenshots
**Files:**
- Scratch script: `<scratch>/capture_screenshots.mjs`
- Create: `apps/documentation/docs/data-products/images/storefront-overview.webp`
- Create: `apps/documentation/docs/data-products/images/product-detail-overview.webp`
- Create: `apps/documentation/docs/data-products/images/create-basics-step.webp`
- Create: `apps/documentation/docs/data-products/images/product-review-step.webp`
- Create: `apps/documentation/docs/data-products/images/visual-builder-canvas-result.webp`
- Create: `apps/documentation/docs/data-products/images/visual-builder-preview-panel.webp`
- Create: `apps/documentation/docs/data-products/images/external-product-designer.webp`
- Create: `apps/documentation/docs/data-products/images/waiting-on-you-consent.webp`
- Create: `apps/documentation/docs/data-products/images/product-certification-health.webp`
- Create: `apps/documentation/docs/data-products/images/product-versions-blast-radius.webp`
- Create: `apps/documentation/docs/data-products/images/product-connect-dialog.webp`

- [ ] **Step 1:** Inspect existing clean business-named workspaces & personas in Keycloak/Postgres (`alpenwerk`, `fernhollow`, `tarnwick`, `pellbrook`, `agent-gov-lab`) and check if an existing clean persona (`Anna Müller` / `Ines Kovac` / etc.) and workspace can host realistic Data Products — or provision a clean realistic persona & `alpenwerk` Data Products showcase fixtures.
- [ ] **Step 2:** Seed clean, realistic business Data Products (Certified Live SQL product, Promoted External `Built elsewhere` product, Deprecated product with replacement & sunset date, Proposed product, Draft with pending upstream consent, Multi-version product with Main + Available `_v1_0_0` + 30d reads).
- [ ] **Step 3:** Capture all ~10–11 screenshots via Playwright in light mode at crisp 2× DPR, convert to `.webp`, and visually inspect every single image via `read_file` (confirming zero `admin` avatars, zero dev slugs, crisp readability).

---

### Task 3: Write the 7 Data Products Manual Pages
**Files:**
- Rewrite: `apps/documentation/docs/data-products/index.mdx`
- Create: `apps/documentation/docs/data-products/creating-and-proposing.mdx`
- Create: `apps/documentation/docs/data-products/visual-builder-and-ai.mdx`
- Rewrite: `apps/documentation/docs/data-products/external-data-products.mdx`
- Create: `apps/documentation/docs/data-products/governance-and-trust.mdx`
- Create: `apps/documentation/docs/data-products/consuming-and-versioning.mdx`
- Rewrite: `apps/documentation/docs/data-products/odps-and-contracts.mdx`
- Delete: `apps/documentation/docs/data-products/ports-and-governance.mdx`

- [ ] **Step 1:** Write `index.mdx` (Overview & Concepts) and `creating-and-proposing.mdx` (Creating & Proposing).
- [ ] **Step 2:** Write `visual-builder-and-ai.mdx` (Visual Builder & AI Canvas) and `external-data-products.mdx` (External Data Products).
- [ ] **Step 3:** Write `governance-and-trust.mdx` (Governance, Consent & Trust — adhering strictly to the scannability rule) and `consuming-and-versioning.mdx` (Consuming, Versioning & Troubleshooting — including Delta Sharing bridge note and all 4 "Why can't I…?" blocks).
- [ ] **Step 4:** Write `odps-and-contracts.mdx` (Open Standards: ODPS v1.1.0, ODCS v3.2.0, self-validation command, REST API & all 13 MCP tools) and delete `ports-and-governance.mdx`.

---

### Task 4: Update Sidebar, Redirects & Cross-Site Terminology / Links
**Files:**
- Modify: `apps/documentation/sidebars.ts`
- Modify: `apps/documentation/docusaurus.config.ts`
- Modify: `apps/documentation/src/components/docs-home.tsx`
- Modify: `apps/documentation/docs/how-it-works/index.mdx`
- Modify: `apps/documentation/docs/how-it-works/in-the-app.mdx`
- Modify: `apps/documentation/docs/data-query/index.mdx`
- Modify: `apps/documentation/docs/settings/mcp-server.mdx`
- Modify: `apps/documentation/docs/access/roles.mdx`
- Modify: `apps/documentation/docs/agents/index.mdx`
- Modify: `apps/documentation/docs/agents/creating.mdx`
- Modify: `apps/documentation/docs/visual-schema.mdx`
- Check/Modify: `apps/documentation/docs/notifications.mdx`

- [ ] **Step 1:** Update `sidebars.ts` with all 7 Data Products pages in order and `docusaurus.config.ts` with redirects (`/data-products/ports-and-governance`, `/shared-datasets`) + updated `siteDescription`.
- [ ] **Step 2:** Update `docs-home.tsx`, `how-it-works/index.mdx`, `how-it-works/in-the-app.mdx`, `data-query/index.mdx`, `settings/mcp-server.mdx`, `access/roles.mdx`, `agents/index.mdx`, `agents/creating.mdx`, `visual-schema.mdx`, and verify `notifications.mdx`.

---

### Task 5: Full Build, SEO/GEO `llms.txt` Audit & Visual Verification
- [ ] **Step 1:** Run `bun run --cwd apps/documentation typecheck` and `bun run --cwd apps/documentation lint`.
- [ ] **Step 2:** Run `bun run --cwd apps/documentation build` and confirm exit code 0, zero broken links, and zero broken anchor warnings on Data Products routes/links.
- [ ] **Step 3:** Inspect `apps/documentation/build/llms.txt` and `apps/documentation/build/data-products/**/index.md` to verify clean Markdown, preserved `![alt](...)` image descriptions, and zero residual `shared dataset` / `data request` / `governed_table` terms.
- [ ] **Step 4:** Verify `git status` is completely clean of temporary scratch files and every referenced `.webp` image exists and was visually inspected.
