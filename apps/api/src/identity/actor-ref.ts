/**
 * Actor references: what authored rows store as `createdBy`, `decidedBy`, …
 * and audit events as `actor` (docs/prd/IAM-access-management.md §11.1).
 *
 * - `user:<sub>`     a signed-in person (IAM on)
 * - `mcp:<tokenId>`  an MCP token; `user:<sub>@mcp:<tokenId>` when it acts for its owner
 * - `user:<sub>@sql:<connectionId>` a person reading through a SQL connection
 *                    (docs/prd/DQ-data-query.md §5.7)
 * - `user:<sub>@workflow:<workflowId>` a workflow running with its owner's
 *                    rights (docs/prd/WF-workflows.md)
 * - `agent:<kind>`   an agent, e.g. `agent:autopilot`
 * - `system:<job>`   the platform itself, e.g. `system:scheduler`
 * - `group:<id>`     a Keycloak group of the tenant; never an actor, only a
 *                    principal something is given to (an asset's steward)
 * - anything else    a self-declared name (IAM off), stored as typed
 */
export type ActorRefKind =
  'user' | 'group' | 'mcp' | 'agent' | 'system' | 'name';

/** What a person acts through: an MCP token, a SQL connection, an automated agent, or a workflow. */
export type DelegationKind = 'mcp' | 'sql' | 'agent' | 'workflow';

export interface ParsedActorRef {
  kind: ActorRefKind;
  /** The id after the prefix; the name itself for a self-declared name. */
  id: string;
  /** The channel a delegated action came through (`@mcp:<tokenId>`, `@sql:<connectionId>`, `@agent:<agentId>`, `@workflow:<workflowId>`). */
  via?: { kind: DelegationKind; id: string };
}

const TYPED_REF =
  /^(user|group|mcp|agent|system):([A-Za-z0-9._:-]+?)(?:@(mcp|sql|agent|workflow):([A-Za-z0-9-]+))?$/;

export function isTypedActorRef(value: string): boolean {
  return TYPED_REF.test(value);
}

export function parseActorRef(value: string): ParsedActorRef {
  const match = TYPED_REF.exec(value);
  if (!match) return { kind: 'name', id: value };
  const [, kind, id, viaKind, viaId] = match;
  return {
    kind: kind as ActorRefKind,
    id,
    ...(viaKind && viaId
      ? { via: { kind: viaKind as DelegationKind, id: viaId } }
      : {}),
  };
}

/** The person behind a reference: `user:<sub>` without its `@mcp:`/`@sql:` channel. */
export function personOf(ref: string | null | undefined): string | null {
  if (!ref) return null;
  const parsed = parseActorRef(ref);
  return parsed.kind === 'user' ? `user:${parsed.id}` : ref;
}

/** The Keycloak id in a person's reference, whatever they act through; null for anyone else. */
export function subOf(ref: string | null | undefined): string | null {
  if (!ref) return null;
  const { kind, id } = parseActorRef(ref);
  return kind === 'user' ? id : null;
}

export const mcpTokenRef = (tokenId: string) => `mcp:${tokenId}`;
export const sqlConnectionRef = (sub: string, connectionId: string) =>
  `user:${sub}@sql:${connectionId}`;
export const agentDelegationRef = (sub: string, agentId: string) =>
  `user:${sub}@agent:${agentId}`;
export const systemRef = (job: string) => `system:${job}`;
export const agentRef = (kind: string) => `agent:${kind}`;
export const userRef = (sub: string) => `user:${sub}`;
export const groupRef = (groupId: string) => `group:${groupId}`;
