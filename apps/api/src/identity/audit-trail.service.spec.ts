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

describe('nameBeforeDelete', () => {
  const setupNamed = () => {
    const made = setup();
    const nameOf = jest.fn(() => Promise.resolve('Finance'));
    const record = jest.fn((_: { subject: unknown }) => Promise.resolve());
    Object.assign(made.service, { events: { nameOf, record } });
    return { ...made, nameOf, record };
  };

  it('names what was deleted in the event', async () => {
    const { service, event, nameOf, record } = setupNamed();
    await service.nameBeforeDelete('DELETE /sources/:id', 's-1');
    expect(nameOf).toHaveBeenCalledWith('source', 's-1');
    await service.record({
      ...(event('s-1') as object),
      operation: 'DELETE /sources/:id',
    } as never);
    expect(record.mock.calls[0][0].subject).toEqual({
      id: 's-1',
      name: 'Finance',
    });
  });

  it('looks nothing up for a change that deletes nothing', async () => {
    const { service, nameOf } = setupNamed();
    await service.nameBeforeDelete('PATCH /cases/:id', 'c-1');
    expect(nameOf).not.toHaveBeenCalled();
  });

  it('records what a service says it is, for that entity only', async () => {
    const { service, event, record } = setupNamed();
    service.describe('c-1', {
      entityName: 'Payments late',
      changes: [{ field: 'status', from: 'CLOSED', to: 'OPEN' }],
      eventType: 'case.reopened',
    });
    for (const id of ['c-1', 'c-2']) {
      await service.record({
        ...(event(id) as object),
        operation: 'PATCH /cases/:id',
      } as never);
    }
    expect(record.mock.calls.map(([e]) => e)).toMatchObject([
      { type: 'case.reopened', subject: { id: 'c-1', name: 'Payments late' } },
      { type: 'case.updated', subject: { id: 'c-2' } },
    ]);
  });
});
