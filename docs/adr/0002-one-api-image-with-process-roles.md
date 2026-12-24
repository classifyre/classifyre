---
status: accepted
date: 2026-07-18
---

# One API image with process roles

## Context and Problem Statement

Embeddings, matching and queue handlers took CPU and memory from the process that answers people. They share almost all code and all data access with the API.

## Decision Drivers

- Heavy background work must not slow down requests
- One code base, one version, one migration path
- The all-in-one image must still run as one process

## Considered Options

- One image, role chosen by `SERVICE_ROLE`
- Separate services with their own code and API
- Keep everything in one process

## Decision Outcome

Chosen: one image, with `SERVICE_ROLE` set to `api`, `worker`, `sql` or `all`. A role only decides what a process *starts*: the `api` role may put work on a queue but never runs it. `all` is for the all-in-one image and local development.

### Consequences

- Good: roles scale and fail separately, without a protocol between them
- Good: moving work between roles is a small change
- Bad: every role loads the whole application, with its memory and start-up time
- Bad: nothing in the code stops one module from reaching into another (see G-01)
- Bad: state held in memory is per process; live updates do not cross processes (see G-02)

### Confirmation

`scripts/check-architecture.mjs` compares the roles in `apps/api/src/service-role.ts` with the model.

## More Information

- Recorded afterwards, on 2026-12-24, from the code and the documents below.
- Code: `apps/api/src/service-role.ts`, `helm/classifyre/templates/deployment-{api,worker,sql-gateway}.yaml`
