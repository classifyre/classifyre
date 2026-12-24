import { ForbiddenException } from '@nestjs/common';
import { ClsServiceManager } from 'nestjs-cls';
import { CLS_PERSON } from '../identity/iam-access-policy';
import { CLS_NAMESPACE_ID, CLS_SCHEMA } from '../namespace/namespace.constants';
import {
  WorkflowIdentityService,
  WorkflowRefused,
} from './workflow-identity.service';

const workflow = { id: 'w-1', ownerSub: 'ann' };
const NEEDS = ['workflow.manage', 'code.author', 'data.export'];

function setup(resolved: unknown) {
  const cls = ClsServiceManager.getClsService();
  const identity = {
    principalFor: jest.fn().mockResolvedValue(resolved),
    groupLineage: jest.fn().mockResolvedValue([]),
  };
  const service = new WorkflowIdentityService(cls, identity as never);
  /** As the request of somebody else, in workspace `ns`. */
  const asBen = <T>(work: () => T): T =>
    cls.run(() => {
      cls.set(CLS_NAMESPACE_ID, 'ns');
      cls.set(CLS_SCHEMA, 'ns_schema');
      cls.set(CLS_PERSON, { actorRef: 'user:ben', groupIds: [] });
      return work();
    });
  return { cls, identity, service, asBen };
}

const ann = (capabilities: string[]) => ({
  principal: {
    actor: { id: 'user:ann' },
    tenant: { id: 't-1' },
    grants: [],
  },
  capabilities: new Set(capabilities),
});

describe('WorkflowIdentityService', () => {
  it('knows a person, and refuses anyone else', () => {
    const { cls, service, asBen } = setup(null);
    expect(asBen(() => service.callerSubOrThrow())).toBe('ben');
    expect(service.callerSub()).toBeNull();
    cls.run(() => {
      cls.set(CLS_PERSON, { actorRef: 'token:t-1', groupIds: [] });
      expect(service.callerSub()).toBeNull();
      expect(() => service.callerSubOrThrow()).toThrow(ForbiddenException);
    });
  });

  it('works as the owner in the same workspace, and only while it works', async () => {
    const { cls, identity, service, asBen } = setup(ann(NEEDS));
    await asBen(async () => {
      const seen = await service.asOwner(workflow, () =>
        Promise.resolve([service.callerSub(), cls.get(CLS_SCHEMA)]),
      );
      expect(seen).toEqual(['ann', 'ns_schema']);
      expect(service.callerSub()).toBe('ben');
    });
    expect(identity.principalFor).toHaveBeenCalledWith('ann', 'ns', {
      kind: 'workflow',
      id: 'w-1',
    });
  });

  it.each([
    [{ refused: 'directory-sign-in' }, 'sign in again'],
    [{ refused: 'no-access' }, 'take it over'],
    [ann(['workflow.manage', 'data.export']), '(code.author)'],
    [ann(['workflow.manage']), '(data.export)'],
  ])('does nothing without the rights it needs: %j', async (as, reason) => {
    const { service, asBen } = setup(as);
    const work = jest.fn();
    const refusal = asBen(() => service.asOwner(workflow, work));
    await expect(refusal).rejects.toThrow(WorkflowRefused);
    await expect(refusal).rejects.toThrow(reason);
    expect(work).not.toHaveBeenCalled();
  });
});
