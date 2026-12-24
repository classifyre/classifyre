---
status: accepted
date: 2026-12-24
---

# User code is separated by process and job, not sandboxed

## Context and Problem Statement

Custom sources, detectors and workflows are Python that users write. It needs the network and arbitrary packages to be useful, which rules out most language-level sandboxes.

## Decision Drivers

- Code must not reach the platform's keys
- Real Python with real packages
- Works on any cluster

## Considered Options

- A separate process with allowed variables only, in its own Job
- A sandboxed runtime (gVisor, Kata) for every job
- WebAssembly or a restricted Python

## Decision Outcome

Chosen: user code runs in a child process that sees a short list of allowed environment variables. Notebook, query and workflow jobs get no platform key at all; a workflow has a token for its one run. Writing code needs the `code.author` capability. We call this separation, not a sandbox.

### Consequences

- Good: no special node set-up
- Good: a workflow job holds nothing worth stealing beyond its own run
- Bad: whoever may write code is trusted with the job's network access
- Bad: process separation is weaker in the all-in-one image, as documented in the workflows PRD

### Confirmation

`apps/cli/tests` for `process_secrets` and the custom source environment. A new job mode states which secrets it gets, and why.

## More Information

- Recorded afterwards, on 2026-12-24, from the code and the documents below.
- [WF: workflows](../prd/WF-workflows.md), section 7
- Code: `apps/cli/src/utils/process_secrets.py`, `apps/cli/src/sources/custom/env.py`
