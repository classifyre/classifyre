# Showcase Cases Hub & 11 Workspace Pages — Design Spec

Date: 2026-12-16
Scope: `apps/marketing` (EN + DE)

## 1. Goal & Audience

Turn `/blog/cases/` (and `/de/blog/cases/`) into the flagship interactive showcase entry point of `www.classifyre.com` — built to rank in search (SEO) and AI answer engines (GEO), while giving C-level / business leaders (CFO, CISO, DPO, RevOps, IT leads, Works Council / Betriebsrat, Data Platform leads) immediate, concrete proof they can click into live on `showcase.classifyre.com` without signing up.

Every page converts readers toward two concrete actions:
1. **Inspect live / self-host**: Open the live read-only workspace on `showcase.classifyre.com/<slug>`, or run Classifyre locally via `/get/` (Apache-2.0, Docker or Helm).
2. **Talk to engineering**: Write to `contact@classifyre.com` (explicitly noting that writing does not start a sales process; no prices, plans, pilots, or paid support).

## 2. Information Architecture (Approach 1 — Unified MDX Case System)

- **Entrance Hub (`/blog/cases/` & `/de/blog/cases/`):**
  - Rendered via `src/theme/BlogListPage/index.tsx` switching to `<ShowcaseCasesHub />` whenever `isCases` is true.
  - **Hero (`PageHero` dark `#0a0a0a` brutalist masthead with `#b7ff00` lime accent & Mr. Fyre mascot):**
    - Headline: *"See it working before you install it"* (DE: *"Sehen Sie es im Einsatz, bevor Sie es installieren"*).
    - Subtitle: Real servers, real queries, real masking — nothing to sign up for.
    - Primary CTA: `Open showcase.classifyre.com` + secondary jump to the 11 workspaces & `/get/`.
    - Compact live evidence bar: `11 live workspaces · 40+ file formats · Read-only, no account needed · Apache-2.0`.
  - **Interactive Topic Filter & Editorial Bento Grid (Top):**
    - Filter pills for `All` + the 6 exact showcase categories:
      1. `CRM & Revenue`
      2. `AI & Automation`
      3. `Reporting & Sharing`
      4. `Risk & Compliance`
      5. `DACH & EU Compliance`
      6. `Lakehouses & Sources`
    - Quick role/system context on each card: brutalist cover artwork, category marker, system badges, title, the exact business question it answers, who it speaks to, and dual actions: **Read walkthrough** (`/blog/cases/<slug>/`) + **Open live workspace →** (`https://showcase.classifyre.com/<slug>`).
    - Staggered editorial grid where the first featured card spans wider on desktop, with sharp borders (`border-2`), `#b7ff00` accent hover states, and clean dark/light theme parity.
  - **Retired On-Demand Case Files Section (Bottom):**
    - Separated cleanly below the live showcase grid with a distinct heading (*"Earlier case files — available on request"* / *"Frühere Fallakten — auf Anfrage"*).
    - Displays all 6 retired case files (`nova-manufacturing-one-bad-friday`, `austrian-firmenbuch-counterparty-due-diligence`, `britains-free-cash-flow`, `from-9601-clinton-email-files-to-eight-open-cases`, `two-hundred-contracts-one-pass`, `why-germanys-official-numbers-tell-the-wrong-story`) using a compact dossier strip/grid with an `On request` pill, keeping every existing URL intact.
  - **Closing Band:**
    - *"Want to see it on your own sources? Questions? Get in touch"* (`contact@classifyre.com`) explicitly noting writing does not start a sales process, plus `/get/` for self-hosting and Mr. Fyre mascot accent.

- **11 Dedicated Showcase Workspace Pages (EN + DE = 22 MDX files):**
  - Stored in `apps/marketing/content/blog/cases/<slug>/index.mdx` (EN) and `apps/marketing/i18n/de/docusaurus-plugin-content-blog-cases/<slug>/index.mdx` (DE).
  - Exact slugs matching `showcase.classifyre.com/<slug>`:
    1. `crm-revenue-governance` — Salesforce CRM Governance
    2. `approve-by-exception` — Data Access Requests
    3. `multi-entity-reporting` — Group Revenue Reporting
    4. `zero-copy-data-sharing` — Data Sharing with Partners
    5. `ai-agent-data-access` — Data Governance for AI Assistants
    6. `mcp-for-every-team` — MCP Access for Every Team
    7. `sensitive-data-leak-triage` — Personal Data & Secrets Discovery
    8. `dach-betriebsrat-dsgvo-bi` — HR Data Governance (DSGVO) *(German-first workspace; rich native DE page + clear EN guide explaining the DACH/DSGVO setup)*
    9. `dach-supplier-insolvency-nis2` — Supplier Risk & NIS2
    10. `open-lakehouse-multi-source` — Lakehouse & Database Governance
    11. `file-formats` — Personal Data in Every File Type
  - Frontmatter carries structured showcase metadata (`showcaseSlug`, `showcaseCategories`, `showcaseQuestion`, `showcaseAudience`, `showcaseSystems`, `showcaseOrder`, `showcaseLive: true`) so `BlogListPage` and `marketing-data-plugin` cleanly split live showcase workspaces from retired on-demand cases with zero hardcoding drift.
  - `/blog/` overview page (`src/pages/blog/index.tsx`) keeps articles prominent alongside a dedicated curated showcase banner/strip so the 11 new workspace pages elevate `/blog/` without burying the articles.

## 3. Visual System, Screenshots & Mascot

- **Palette & Typography:** Strictly Classifyre tokens (`#0a0a0a` near-black, `#f5f5f5` off-white, `#b7ff00` focal lime, `#4d6b00` accent ink on light, `#ff2b2b` destructive/alert; League Gothic / Archivo Black / IBM Plex Sans / IBM Plex Mono).
- **Branded Covers (`static/blog/assets/showcase/covers/`):**
  - High-impact crisp WebP covers for all 11 workspaces (both EN and DE labels via `make.py` style + brutalist hero framing), plus bespoke generated editorial artwork for the `/blog/cases/` entrance hub hero.
- **Real Product Screenshots (`static/blog/assets/showcase/screens/`):**
  - Captured live from `https://showcase.classifyre.com/<slug>/...` using headless Chrome (1440×900, converted to crisp WebP) — 2 targeted product screenshots per workspace showing real UI states (dashboard/sources, findings/detectors, governed datasets, cases/requests, glossary).
  - Zero screenshots or captions claiming any open-bug item (no bank accounts in scans/images, no spoken emails/phones in recordings, no extensionless private key files, no scan-log error reading in workspace 6).
- **Mr. Fyre Mascot (`static/marketing/mascot/poses/`):**
  - Copy selected transparent poses from `mascot/poses/` (e.g., `present`, `point`, `guard`, `compare`, `explain`, `stop`, `spread`, `tirol-tip`, `aha`, `check`, `wave`) as WebP and render via a clean `<MascotPose />` component (one pose on the hub hero, optional single editorial callout per workspace page — never overlaid on product screenshots).

## 4. Writing, SEO, GEO & Truth Rules

- **Voice (`write-blog-post`):** Plain words, short sentences, active voice, concrete SQL/tables/roles/rules from `development/showcase/setup/*.py`, dry wit used sparingly, zero hype.
- **Executive + Practitioner structure on every workspace page:**
  1. `ArticleHero` + `LiveCaseLink` (with live `href="https://showcase.classifyre.com/<slug>"`) + `ArticleJsonLd` (including `FAQPage` JSON-LD for GEO/AEO!).
  2. `<WorkspaceDossier />` summary card (Business question, Speaks to, Systems connected, What it proves, Open live workspace button — instantly scannable by C-level & AI crawlers!).
  3. **The business situation** ("a typical setup" / "modeled on" — never "demo", "sample", "invented", "made up", never claim the companies are customers).
  4. **What you can open right now** (direct deep-links into `showcase.classifyre.com/<slug>/sources`, `/findings`, `/assets`, `/cases`, `/detectors`, `/glossary` + real live screenshots).
  5. **Under the hood: exact SQL, masking & row rules** (real code/SQL from the workspace setup scripts, showing how masking runs before `WHERE`/`JOIN`, how row filters isolate regions/countries/partners, how MCP inherits user rights).
  6. **What this proves — and honest boundaries** (strictly aligned with `claims.yaml` limits: e.g., CRM rules don't change direct Salesforce UI access; SQL read logs cover SQL table reads only; masking is pseudonymisation, never anonymisation).
  7. **Frequently asked questions** (3–4 crisp executive/architect Q&As structured for Featured Snippets & GEO citations).
  8. **Related reading & Next step** (verified internal links to topic pages, articles, docs + `<WorkspaceClosingCta />` inviting self-hosting via `/get/` or emailing `contact@classifyre.com` with no sales process).
- **Strict Wording Rules (verified programmatically before completion):**
  - Open-source Apache-2.0; nothing for sale (no prices, plans, pilots, paid support).
  - Masking = *pseudonymisation*, never *anonymisation*.
  - No speed claims.
  - Banned terms: `"AI-powered"`, `"zero trust"`, `"DSPM"`, `"data platform"` (outside proper names like role `"Jakob Lindner (Data Platform)"` — even better, avoid `"data platform"` in body prose too, use `"data engineering"` / `"platform team"`!), `"demo"`, `"sample"`, `"invented"`, `"made up"`.
  - Visitors only look: workspaces are paused and read-only, nothing clicked changes data.
  - Open-bug exclusions strictly enforced:
    - Never claim bank account numbers are found in scanned documents or images.
    - Never claim phone numbers or e-mail addresses spoken in recordings are found.
    - Never claim private key files without an extension are found.
    - Workspace 6 IT assistant: describe as *"finds the wrong port and fixes it"* (never claims it read the error in the scan log).

## 5. Verification Plan

1. Programmatic lint check over all 22 new EN+DE MDX files for forbidden terms, open-bug phrases, wording rules, and broken external/internal links.
2. `bun run typecheck` and `bun run build` in `apps/marketing` (which enforces `onBrokenLinks: "throw"`, generates EN + DE builds, sitemaps, `llms.txt`, `llms-full.txt`, and RSS).
3. Serve built `apps/marketing/build` locally and visually inspect `/blog/cases/`, `/de/blog/cases/`, `/blog/`, and sample EN + DE workspace pages in headless Chrome (desktop + mobile, light + dark mode) via screenshots read back with `read_file`.
