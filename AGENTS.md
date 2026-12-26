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
