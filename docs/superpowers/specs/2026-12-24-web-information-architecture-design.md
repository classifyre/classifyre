# Information architecture for apps/web

Approved in chat 2026-12-24 ("Build and fix gaps").

## Why

Each feature brings its own names, page layout and field order, and nothing says where a new thing belongs. People and AI agents need one source to read before UI work and to keep current after it.

## What

- `apps/web/ia/`: `README.md` (rules and steps), `objects.md`, `map.md`, `patterns.md`, `vocabulary.md`, `gaps.md`.
- `apps/web/AGENTS.md` gets an IA section outside the blocks Next.js manages. A new `apps/web/CLAUDE.md` imports it. The root `CLAUDE.md` and `packages/ui/AGENTS.md` point there.
- A unit test fails when `map.md` and the code disagree about routes, the sidebar or the settings tabs.
- Clear defects are fixed: breadcrumbs to missing pages, missing tab titles, heading styles, copied severity colours, unused code and labels.

**Not in scope:** renames, regrouping Settings or the sidebar, global search, Feature-Sliced Design, C4, Diátaxis. The first three are open decisions in `gaps.md`.

## Approaches

| Approach | Trade-off |
| --- | --- |
| **Markdown in `apps/web/ia`, guarded by a test (chosen)** | Readable by people and AI; the parts that drift fastest are checked |
| Root `docs/ia` | Far from the code it governs, and mixes with system architecture |
| Typed registry that generates the sidebar, titles and breadcrumbs | Strongest guarantee, but rewrites working navigation first |

## Decisions made while building

- **Page names** keep the uppercase serif heading. **Record names**, which people type, are shown as written, because uppercase hides the difference between `Orders` and `orders`. Glossary terms and workflows already did this. Both styles live in `components/page-title.tsx`.
- The assets chart uses the shared severity colours, from its 1–5 score.
