import { GovernanceService } from './governance.service';

const OWNER = 'user:11111111-1111-4111-8111-111111111111';

/** Only what naming people uses. */
function service(capabilities: string[]): {
  governance: GovernanceService;
  members: jest.Mock;
} {
  const members = jest
    .fn()
    .mockResolvedValue([
      { id: OWNER.slice(5), username: 'ada', email: 'ada@corp.example' },
    ]);
  const governance = new GovernanceService(
    {} as never,
    { isActive: () => true, get: () => 'org-1' } as never,
    { current: () => ({ kind: 'visitor' }) } as never,
    {
      resolve: (refs: string[]) =>
        Promise.resolve(
          refs.map((ref) => ({ ref, kind: 'user', displayName: 'Ada' })),
        ),
    } as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {
      check: (_actor: unknown, capability: string) =>
        Promise.resolve({ allow: capabilities.includes(capability) }),
    } as never,
    { membership: { members } } as never,
    {} as never,
  );
  return { governance, members };
}

/** The people as the governance routes and the data contract name them. */
async function named(governance: GovernanceService) {
  const people = await (
    governance as unknown as {
      principals(
        rows: { principalRef: string }[],
      ): Promise<Map<string, { displayName: string; email?: string }>>;
    }
  ).principals([{ principalRef: OWNER }]);
  return people.get(OWNER);
}

describe('who governs an asset', () => {
  it('names them for visitors of a public workspace, without an address', async () => {
    const { governance, members } = service(['asset.view']);
    expect(await named(governance)).toEqual({
      ref: OWNER,
      kind: 'user',
      displayName: 'Ada',
    });
    // Nor does a visitor make it list the tenant's members.
    expect(members).not.toHaveBeenCalled();
  });

  it('gives the address to people with a role in the workspace', async () => {
    const { governance } = service(['asset.view', 'activity.view']);
    expect(await named(governance)).toMatchObject({
      displayName: 'Ada',
      email: 'ada@corp.example',
    });
  });
});
