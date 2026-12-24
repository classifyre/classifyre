import { AuditTrailService } from './audit-trail.service';

function setup() {
  const store = new Map<string, unknown>();
  const create = jest.fn((call: { data: Record<string, unknown> }) =>
    Promise.resolve(call),
  );
  const service = new AuditTrailService(
    { auditEvent: { create } } as never,
    {
      isActive: () => true,
      get: (key: string) => store.get(key),
      set: (key: string, value: unknown) => store.set(key, value),
    } as never,
  );
  jest
    .spyOn(service as unknown as { inWorkspace: () => boolean }, 'inWorkspace')
    .mockReturnValue(true);
  const event = (entityId: string) =>
    ({
      actor: 'user:ann',
      channel: 'rest',
      operation: 'PATCH /workflows/:id',
      entityType: 'workflows',
      entityId,
    }) as never;
  return { service, create, event };
}

describe('describe', () => {
  const detail = {
    entityName: 'Totals',
    changes: [{ field: 'version', from: '1', to: '2' }],
  };

  it('adds the name and the changes a service knows to the recorded event', async () => {
    const { service, create, event } = setup();
    service.describe('w-1', detail);
    await service.record(event('w-1'));
    expect(create.mock.calls[0][0].data).toMatchObject({
      entityName: 'Totals',
      changes: detail.changes,
    });
  });

  it('leaves the events of anything else alone', async () => {
    const { service, create, event } = setup();
    service.describe('w-1', detail);
    await service.record(event('w-2'));
    expect(create.mock.calls[0][0].data.entityName ?? null).toBeNull();
  });
});
