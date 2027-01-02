# Gaps

What is known to be wrong with the structure. Add a row when you find something you do not fix, with the next free number; numbers are never used twice.

**Priority:** 1 people get lost or misread the data · 2 it slows them down · 3 untidy.
**Status:** `decide` waits for a person · `open` anyone may fix it · `fixed`.

## Waiting for a decision

| ID | Gap | Evidence | Recommendation | Priority | Status |
| --- | --- | --- | --- | --- | --- |
| IA-29 | The lowest priority has two names | `INFO` and `severityInfo` read "Routine" for detectors, "Info" on findings and in the API | "Info" everywhere | 3 | decide |
| IA-5 | Settings has eleven flat tabs, and General and Cleanup are catch-alls | [map.md](map.md), "Settings tabs"; feature switches sit under Cleanup, pausing under Workers | Groups: Workspace, Access, AI, Connections, Data, Operations | 2 | decide |
| IA-6 | The sidebar groups do not match the governance journey the documentation describes | "Intelligence", "Pipeline"; the glossary sits under Pipeline, although metrics of Data Products now lead to its terms | "Data" (Dashboard, Data Products, Assets, Query, Glossary), "Setup" (Sources, Detectors, Workflows), Findings apart; Incidents stay at the foot | 2 | decide |
| IA-7 | The AI has several names | "Automated agents", "Agents", "Autopilot", "Harness capability", "AI chat", "In-app AI" | "Automated agents" and "AI chat"; drop Autopilot and Harness | 2 | decide |
| IA-8 | `ACTIVE` reads "Certified" on an asset and "Active" on a Data Product, which has a certificate of its own | `governance.status`, `dataProducts.lifecycle`, `certification-card.tsx` | Name the asset status "Active" and keep "Certified" for the certificate | 1 | decide |
| IA-10 | No search across objects | the only command palette is the incident board's, `case-board/ui/command-palette.tsx` | ⌘K over assets, sources, Data Products, terms and incidents | 1 | decide |

## Open

| ID | Gap | Evidence | Priority | Status |
| --- | --- | --- | --- | --- |
| IA-12 | The detector page has no `h1`; its name is a card title | `detectors/[id]/page.tsx` | 2 | open |
| IA-13 | Shared tabs come in a different order per record | assets: Governance, Findings; sources: Findings, Governance | 3 | open |
| IA-14 | "New", "Add" and "Create" are used for the same step | "Add Source", "Create Detector", "New workflow", "Create agent", "Add provider" | 3 | open |
| IA-15 | Labels mix title case and sentence case | "Last Scanned", "Matched Content" beside "Last scan", "Last used" | 3 | open |
| IA-16 | Activity, history and audit log are one thing with several names | `findings.detail.history`, `investigations.inquiryDetail.timelineTab` "History", `audit.history` | 3 | open |
| IA-17 | Older tables style their own header instead of using the shared parts | `sources-table.tsx`, `runners-table.tsx`, `inquiries-table.tsx` | 3 | open |
| IA-18 | Private copies of shared badges and tone maps | `SeverityBadge` in `regex-detector-editor.tsx`, `StatusBadge` in `custom-detector-tests.tsx`, `CLASSIFICATION_TONE` in `governance/columns-card.tsx` and `data-products/inherited-tag.tsx` | 3 | open |
| IA-27 | A failed page shows the server's raw answer | `/sources/[id]` prints `search/runners failed (500): {"statusCode":500,…}` under its heading | 1 | open |
| IA-28 | People without the right can open and fill in the form for an AI provider | `/settings/ai/providers/new` as a visitor; `ai-provider-editor-page.tsx` checks no capability, only `/settings` does | 2 | open |
| IA-36 | An incident nobody touched says "Last changed by" the first person who opened it: the board saves its first layout and picture in their name | `/incidents/[id]`, Overview; `ChangedBy` reads the audit log | 3 | open |
| IA-37 | An incident that opened by itself keeps the name of the first object, also when twelve more joined it: "SQL 10: Data Product is not healthy" for one bad table | `incidents.service.ts` names it once, when it opens | 3 | open |
| IA-38 | Tags exist, but people cannot set, find or trust them: the form ends in Python, the value is a finding with a priority, and "Tags" on a Data Product means something else | `tag-detector-editor.tsx`, `data-products`; planned in [PRD TAG](../../../docs/prd/tags/README.md) | 2 | open |
| IA-31 | Some lists forget their page when the address is shared or reloaded | `inquiries-table.tsx`, `custom-detectors-table.tsx`; workflows keep it (`lib/workflow-list.ts`) | 3 | open |

## Fixed

| ID | Gap | Fixed | Status |
| --- | --- | --- | --- |
| IA-11 | The heading of an asset and of a finding names the kind, not the record | 2026-12-30, `assets/[id]`, `findings/[id]` | fixed |
| IA-35 | "Case" was read as a support ticket, and it could not say which source, workflow or Data Product it was about | 2026-12-29, `/incidents`, `components/case-target`, `components/case-board` | fixed |
| IA-9 | German mixed words for one thing: "Datenprodukte" and "Data Product", "Beweismittel" and "Belege", "Fund" and "Befund" | 2026-12-25, `packages/i18n/glossary.json`, checked for every text | fixed |
| IA-32 | The tables a workflow built could not be reached from its page, except under Scans | 2026-12-24, `workflow-facts.tsx` | fixed |
| IA-33 | "Run scan" was offered on the results of a workflow, and failed; Spark sources could be selected for changes they do not have | 2026-12-24, `/sources/[id]`, `sources-table.tsx` | fixed |
| IA-34 | A scan's page did not name or lead to its source: no breadcrumb, a header and tabs of its own, English labels | 2026-12-25, `/sources/[id]/scans/[scanId]`, `components/scans` | fixed |
| IA-30 | Scans had a sidebar entry and a second way to start one, away from the source they belong to | 2026-12-24, Scans tab on `/sources` and `/sources/[id]` | fixed |
| IA-19 | "Updated" was called "Changed" in the list of workflows | 2026-12-24, `workflows.list.updated` | fixed |
| IA-20 | Crumbs of agents, AI providers and glossary terms led to missing pages | 2026-12-24, `lib/breadcrumbs.ts` | fixed |
| IA-21 | Data Products, Query, Workflows and terms had no tab title of their own; agents, detectors and watches were not named | 2026-12-24, `lib/route-titles.ts` | fixed |
| IA-22 | Fifteen styles of `h1` | 2026-12-24, `PageHeading` | fixed |
| IA-23 | Five copies of the severity colours, one with other colours | 2026-12-24, `findingSeverityColor` | fixed |
| IA-24 | A failed asset or finding offered the way "Back to Discovery", a page that is gone | 2026-12-24 | fixed |
| IA-25 | The back button had no name for screen readers | 2026-12-24, `DetailBackButton` | fixed |
| IA-26 | Unused object cards, cases table and labels | 2026-12-24, removed | fixed |
| IA-1 | The asset list had two names, and a verb among nouns | 2026-12-24, "Assets", `lib/vocabulary.spec.ts` | fixed |
| IA-2 | A saved question was an inquiry, an inquiry watch and a watch | 2026-12-24, "Watch" / "Beobachtung" | fixed |
| IA-3 | A scan was also a run and a runner | 2026-12-24, "Scan"; "Run" stays for workflows, tests and training | fixed |
| IA-4 | Priority and severity meant the same level | 2026-12-24, "Priority" / "Priorität" | fixed |
