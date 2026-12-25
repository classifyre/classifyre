---
status: accepted
date: 2026-03-30
---

# PostgreSQL is the only state store

## Context and Problem Statement

Classifyre needs relational data, vectors, full text, a job queue, locks and notifications. It is installed by customers, often on closed networks, and each extra server is one more to run, secure and back up.

## Decision Drivers

- Few moving parts for a self-hosted product
- One backup covers everything that matters
- A job and the data it is about can change in one transaction

## Considered Options

- PostgreSQL for everything, with pgvector and pg-boss
- PostgreSQL plus Redis for queues
- PostgreSQL plus a vector database and a message broker

## Decision Outcome

Chosen: PostgreSQL with `pgvector` for vectors, `pg-boss` for queues, advisory locks for leadership and limits, and `LISTEN/NOTIFY` where a poll would be slow. No Redis, no broker.

### Consequences

- Good: a customer runs and backs up one database server
- Good: queues are separated the same way as the data (ADR 0004)
- Bad: queue traffic, vectors and requests compete for the same server and connections
- Bad: poolers in transaction mode break advisory locks and `LISTEN`, so some connections must be direct
- Bad: messages between API replicas have no ready-made channel (see G-02)

### Confirmation

A new state store needs a decision that supersedes this one. Reviewers check new dependencies for clients of other stores.

## More Information

- Recorded afterwards, on 2026-12-24, from the code and the documents below.
- Code: `apps/api/src/scheduler/pg-boss.service.ts`, `apps/api/src/scheduler/namespace-job-concurrency.service.ts`
