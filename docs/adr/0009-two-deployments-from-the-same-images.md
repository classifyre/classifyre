---
status: accepted
date: 2026-09-10
---

# Two deployments from the same images

## Context and Problem Statement

Evaluators want one command. Production wants separate scaling, network rules and a managed database. A desktop app served the first need and was a second product to maintain.

## Decision Drivers

- Try it in a minute
- Production on Kubernetes and OpenShift
- No feature that exists in only one of them

## Considered Options

- Helm chart, and an all-in-one image composed of the same service images
- Helm chart only
- Docker Compose
- A desktop app

## Decision Outcome

Chosen: the Helm chart is the production deployment. The all-in-one image takes the finished API, web and CLI images, adds PostgreSQL, Keycloak and Caddy, and runs them with s6. It is for trials and small single-host installations.

### Consequences

- Good: one test covers both (`apps/e2e`)
- Good: routes are the same in both
- Bad: every new process has to be added in both places
- Bad: separation between processes is weaker in one container (ADR 0011)

### Confirmation

`scripts/check-architecture.mjs` fails when a chart workload or an s6 service is missing in the model.

## More Information

- Recorded afterwards, on 2026-12-24, from the code and the documents below.
- Code: `helm/classifyre`, `docker/`
