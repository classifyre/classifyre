---
status: proposed
date: 2026-12-27
---

# Metrics are compiled with a copy of Apache Ossie's compiler, at one fixed commit

## Context and Problem Statement

Metrics on a Data Product are grouped, filtered and joined for whoever asks. Doing that without counting rows twice is a known problem with many traps. [Apache Ossie](https://github.com/apache/ossie) (incubating) describes the rules and ships a compiler, `ost`. It is a draft (`0.3.0.dev0`), has no release, and is not on PyPI. How do we use it?

## Decision Drivers

- The right number or a refusal, also with two fact tables
- Works without internet, in both deployments
- Masks and row filters stay ours, and are applied before anything of Ossie runs
- A change of the draft must not change what customers stored

## Considered Options

- Copy the compiler, its schemas and its compliance cases at one commit
- Install from Git when the image is built
- Write our own compiler
- Wait for a release

## Decision Outcome

Proposed: **copy at one commit, by script.**

- `scripts/update-ossie.sh <commit>` copies the compiler to `apps/cli/src/query/semantic/_ossie`, the cases to `apps/cli/tests/ossie_compliance` and the schemas to `apps/api/src/standards`. Nobody edits the copies. Licence and notice are copied with them.
- **Ossie is at the edge.** Metrics, keys and links are stored in our own shape. Files are written and read by `apps/api/src/standards`.
- **The compiler never reaches data by itself.** Our guard looks at the masks first (`guard.py`), and the SQL that comes out goes through the same gate as everybody's SQL (`session.py`).

An install from Git fails in closed networks and ties a build to somebody else's server. A compiler of our own would be ours to prove right. Waiting for a release leaves people without governed metrics for an unknown time.

### Consequences

- Good: the compliance cases of the project run in our tests, and show what an update changes
- Good: a new version of the format changes the reader and writer, not the database
- Bad: we notice fixes of the project only when we update
- Bad: the exported files carry the version of a draft. `0.1.1` is offered beside it for tools that know only that
- Bad: our code depends on inner functions of the compiler, so an update can need work

**Again when:** the project publishes a release on PyPI with a stable interface. Then the copy goes and a normal dependency takes its place.

### Confirmation

`apps/cli/tests/test_metric_compile.py`, `apps/cli/tests/test_metric_guard.py` and the compliance cases beside them; `scripts/check-ossie-exports.sh` runs the project's own validator over our exports.

## More Information

- PRD: [Metrics and business objects with Apache Ossie](../prd/semantic_layer/README.md)
