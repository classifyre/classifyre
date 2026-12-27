import { ForbiddenException } from '@nestjs/common';
import type {
  GlossaryModelKind,
  GlossaryRelationType,
  GlossaryStatus,
} from '@prisma/client';

/** Who writes when an AI agent uses the glossary tools over MCP. */
export const MCP_ACTOR = 'mcp';

/**
 * Agents propose business objects, people decide about them (semantic_layer
 * R7). The older glossary tools write as an operator does, so every way a
 * change can come in asks here first. A draft is still the agent's to edit.
 */
const decidedByPerson = (term: {
  modelKind?: GlossaryModelKind | null;
  status: GlossaryStatus;
}): boolean => Boolean(term.modelKind) && term.status !== 'DRAFT';

export const AGENT_REFUSAL = (term: string) =>
  `"${term}" is a business object or value type that a person approved, so only a person changes it. Propose a property with propose_business_object, or ask the person to change it in the glossary.`;

export function isKeptFromAgent(
  actor: string | null | undefined,
  term: { modelKind?: GlossaryModelKind | null; status: GlossaryStatus },
): boolean {
  return actor === MCP_ACTOR && decidedByPerson(term);
}

export function assertAgentMayChange(
  actor: string | null | undefined,
  term: {
    term: string;
    modelKind?: GlossaryModelKind | null;
    status: GlossaryStatus;
  },
): void {
  if (isKeptFromAgent(actor, term)) {
    throw new ForbiddenException(AGENT_REFUSAL(term.term));
  }
}

/** "Is a kind of" between objects hands properties down: it is the model. */
export const changesModel = (
  type: GlossaryRelationType,
  from: { modelKind?: GlossaryModelKind | null },
): boolean => type === 'BROADER' && Boolean(from.modelKind);
