---
status: accepted
date: 2026-03-30
---

# Credentials are encrypted in the application

## Context and Problem Statement

Classifyre stores the credentials of every connected source. A copy of the database or a backup must not be enough to use them.

## Decision Drivers

- A stolen backup is useless without the key
- No extra service to install
- Works with any PostgreSQL

## Considered Options

- AES-256-GCM in the application, key from the environment
- `pgcrypto` in the database
- An external secret store such as Vault

## Decision Outcome

Chosen: secret fields are encrypted in the API with AES-256-GCM before they are stored. The key comes from `CLASSIFYRE_MASKED_CONFIG_KEY`, a Kubernetes Secret or a file on the all-in-one volume. The database never sees the key, which `pgcrypto` would send with each statement.

### Consequences

- Good: a backup alone reveals no credentials
- Good: no dependency on a secret store
- Bad: one key for the whole installation, without a way to change it (see G-03)
- Bad: losing the key loses every stored credential
- Bad: secrets cannot be left in the customer's own store

### Confirmation

Unit tests of `MaskedConfigCryptoService`. In production the API refuses to start without a key.

## More Information

- Recorded afterwards, on 2026-12-24, from the code and the documents below.
- Older documents name `pgcrypto`; the code never used it for this.
- Code: `apps/api/src/masked-config-crypto.service.ts`
