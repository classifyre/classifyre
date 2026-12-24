import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { CLS_PERSON, type ClsPerson } from '../identity/iam-access-policy';
import { IDENTITY } from '../identity/identity.tokens';
import type { IdentityService } from '../identity/identity.service';
import { currentActorRef } from '../identity/actor-context.service';
import { personOf, userRef } from '../identity/actor-ref';
import type { Capability } from '../identity/capabilities';
import { runAsPrincipal } from '../identity/principal-context';
import { CLS_NAMESPACE_ID } from '../namespace/namespace.constants';

/** What the owner of a workflow needs, checked on every run (rule 4). */
const OWNER_NEEDS: readonly [Capability, string][] = [
  ['workflow.manage', 'build workflows'],
  ['code.author', 'write code that runs'],
  ['data.export', 'take data out of the workspace'],
];

export class WorkflowRefused extends Error {}

/** Who is asking, and acting as a workflow's owner (docs/prd/WF-workflows.md §4). */
@Injectable()
export class WorkflowIdentityService {
  constructor(
    private readonly cls: ClsService,
    @Inject(IDENTITY) private readonly identity: IdentityService,
  ) {}

  /** Keycloak id of the signed-in person; null for anyone else. */
  callerSub(): string | null {
    const person = this.cls.isActive()
      ? this.cls.get<ClsPerson | undefined>(CLS_PERSON)
      : undefined;
    return person?.actorRef.startsWith('user:')
      ? person.actorRef.slice('user:'.length)
      : null;
  }

  /** The person with what they act through: `user:<sub>@mcp:<token>`. */
  callerRef(): string {
    const sub = this.callerSubOrThrow();
    const ref = currentActorRef();
    return ref && personOf(ref) === userRef(sub) ? ref : userRef(sub);
  }

  callerSubOrThrow(): string {
    const sub = this.callerSub();
    if (!sub) {
      throw new ForbiddenException(
        'Sign in as a person to create or run workflows.',
      );
    }
    return sub;
  }

  /**
   * Run `work` with the owner's rights as they are now, never as they were
   * when the workflow was saved or its run started. Throws
   * {@link WorkflowRefused} with the reason when they no longer suffice.
   */
  async asOwner<T>(
    workflow: { id: string; ownerSub: string },
    work: () => Promise<T>,
  ): Promise<T> {
    const namespaceId = this.cls.get<string>(CLS_NAMESPACE_ID);
    const resolved = await this.identity.principalFor(
      workflow.ownerSub,
      namespaceId,
      { kind: 'workflow', id: workflow.id },
    );
    if ('refused' in resolved) {
      throw new WorkflowRefused(
        resolved.refused === 'directory-sign-in'
          ? 'The workflow’s owner has to sign in again before it can run.'
          : 'The workflow’s owner no longer has access to this workspace. Somebody else can take it over.',
      );
    }
    const missing = OWNER_NEEDS.filter(
      ([id]) => !resolved.capabilities.has(id),
    );
    if (missing.length) {
      throw new WorkflowRefused(
        `The workflow’s owner may no longer ${missing
          .map(([id, what]) => `${what} (${id})`)
          .join(', ')}.`,
      );
    }
    return runAsPrincipal(this.cls, this.identity, resolved, work);
  }
}
