---
status: accepted
date: 2026-11-09
---

# Keycloak says who, Classifyre says what they may do

## Context and Problem Statement

Companies bring their own directory, sign-in rules and second factors. What somebody may do with a table or a case is product logic that no identity server knows.

## Decision Drivers

- Work with company directories without writing sign-in ourselves
- Rights that can be listed and explained
- No installation without sign-in

## Considered Options

- Keycloak for identity, grants in Classifyre
- Roles and policies in Keycloak
- Our own accounts and passwords

## Decision Outcome

Chosen: Keycloak holds people, tenants (organizations) and groups. Classifyre holds grants: a group or person gets a role on a scope, and a role is a fixed set of capabilities. Rights only add up; there are no deny rules. Sign-in is always on, in both deployments.

### Consequences

- Good: every route and MCP tool declares a capability; one without is refused
- Good: "why may they do this?" has an answer in the app
- Bad: the identity server is part of every installation and must be up to sign in (see G-04)
- Bad: minor Keycloak upgrades need a stop and a backup

### Confirmation

`route-access.completeness.spec.ts` and `mcp-tool-capabilities.completeness.spec.ts` fail for an undeclared route or tool. `scripts/check-keycloak-version.sh` keeps both deployments on one version.

## More Information

- Recorded afterwards, on 2026-12-24, from the code and the documents below.
- [IAM: access management](../prd/IAM-access-management.md)
