# Web app

## Information architecture

How the interface is organised, named and ordered is written down in `ia/`. Read [ia/README.md](ia/README.md) before you add or change anything people see: a page, menu entry, tab, table, card, form or label. It says which of the other files you need.

- Follow the object's field order, the page patterns and the vocabulary. Do not invent a new word or layout for something that has one.
- Update `ia/` in the same change. `lib/ia-map.spec.ts` fails when `ia/map.md` is behind.
- End UI work with its **IA impact**: what changed in the structure, which rule it bends, and what you advise next.
- Log problems you notice but do not fix in [ia/gaps.md](ia/gaps.md).
- Ask before you rename a product term or change the sidebar, its groups or the settings tabs.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
