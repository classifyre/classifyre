# Classifyre

Commands, code style and conventions are in [CLAUDE.md](CLAUDE.md). This file is about architecture and applies to every change.

## Architecture

Read [docs/architecture/README.md](docs/architecture/README.md) before you change the API, the CLI, a worker, the chart, the all-in-one image, or anything between them. It says which of the other files you need. For what people see in `apps/web`, read [apps/web/ia/README.md](apps/web/ia/README.md) instead; for the website, [apps/marketing/AGENTS.md](apps/marketing/AGENTS.md). Every text people read comes in all languages and in the agreed words: [packages/i18n](packages/i18n/README.md).

- **Place the change** in a component of `docs/architecture/model`, and read the decisions and gaps about it.
- **Judge it** with the questions under "Is it good enterprise architecture?". Say so plainly when a request, or your own plan, leads to a worse architecture, and propose the better way. Do not build it silently.
- **Follow accepted decisions** in [docs/adr](docs/adr/README.md). To go against one, or for a change listed under "When to write one", write a `proposed` decision first and ask. Only a person accepts it.
- **Update the model in the same change.** `node scripts/check-architecture.mjs` fails when it is behind.
- **End with the architecture impact:** what changed, which decision it follows or bends, which gaps it opens or closes, and your advice. "No architecture impact" is a fine answer.
- **Log what you notice but do not fix** in [docs/architecture/gaps.md](docs/architecture/gaps.md). Never an unfixed security weakness: this repository is public, see [SECURITY.md](SECURITY.md).

## P0 End-to-End Tests (`apps/e2e`)

The Playwright P0 suite in [apps/e2e](apps/e2e/README.md) runs against every shipping deployment in CI (All-in-one Docker, Kubernetes Helm preview, OpenShift MicroShift, plus upgrade/restart jobs).

- **Respect and maintain it:** whenever you add or change a crucial product capability (sources, scans, masking, SQL queries/joins, SQL gateway, Data Contracts/quality rules, workflows/libraries, Data Products, metrics, IAM/RBAC, MCP), update or extend the relevant flow in `apps/e2e/tests/flows/` in the same change.
- **Always use `data-testid`:** never rely on visible text or translated labels (`getByText`, `getByRole(..., { name })`, `hasText`). Add or preserve `data-testid` attributes in `apps/web` instead.
- **Stay resource-conscious:** reuse the shared workspace, scans, and fixtures in `P0State` instead of spawning extra workspaces, scans, or heavy containers — CI runners and the shared VPS preview node are low on memory.
- **Preserve upgrade/restart probes:** keep `@before-upgrade` and `@after-restart` intact and verify changes locally against Skaffold before pushing.
