---
status: accepted
date: 2026-12-24
---

# Describe the architecture as code, with C4 and decision records

## Context and Problem Statement

How the API, the CLI, the workers and the two deployments fit together was spread over 30 PRDs, code comments and people's heads. People and coding agents change the system daily, so a drawing made by hand is wrong within weeks. The description is also the starting point for new solutions and for due diligence.

## Decision Drivers

- Text in the repository, reviewed with the change it describes
- Agents can read and query it
- CI notices when it is behind the code
- One model for the logical view and both deployments
- No paid service, and a way out

## Considered Options

- LikeC4
- Structurizr DSL
- Mermaid or PlantUML diagrams in Markdown

## Decision Outcome

Chosen: **LikeC4** for the model (`docs/architecture/model`) and **MADR 4.0** for decisions (`docs/adr`).

- LikeC4 builds a site, validates in CI with an exit code, and has an MCP server and a TypeScript API over the model. Kinds are ours to define, so Kubernetes workloads and s6 processes are both first class.
- Structurizr is the reference C4 tool and is maintained. Its static site shows diagrams only, without documents or decisions, its server needs a licence, and it would add Java 21 or a Docker image to a Bun and Python repository.
- Mermaid has no model behind the pictures: the same box drawn twice can disagree.

We draw three levels: context, containers and high-level components. Code level is left to the code. The web app is one container, because `apps/web/ia` describes it.

### Consequences

- Good: every folder, queue, role and deployed workload has a place in one model, checked by `scripts/check-architecture.mjs`
- Good: agents can ask the model what depends on a part before they change it
- Bad: LikeC4 lets us draw things that are not C4; the kinds in `spec.c4` are the limit we keep
- Bad: no documented export to Structurizr. The way out is JSON, Mermaid, PlantUML or Draw.io
- Bad: LikeC4 releases often, so its version is pinned

### Confirmation

`likec4 validate` and `scripts/check-architecture.mjs` run in `.github/workflows/architecture.yml`.

## More Information

- [LikeC4 command line](https://likec4.dev/tooling/cli/)
- [Structurizr static site](https://docs.structurizr.com/export/static-site)
- [MADR](https://adr.github.io/madr/)
