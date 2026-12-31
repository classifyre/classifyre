import { DomainEventsService, subjectPath } from './domain-events.service';

function setup(rows: Record<string, unknown> = {}) {
  const create = jest.fn((_: { data: Record<string, unknown> }) =>
    Promise.resolve({}),
  );
  const find = (row: unknown) => ({
    findUnique: jest.fn(() => Promise.resolve(row ?? null)),
  });
  const prisma = {
    domainEvent: { create },
    source: find(rows.source),
    customDetector: find(rows.customDetector),
    case: find(rows.case),
    inquiry: find(rows.inquiry),
    asset: find(rows.asset),
    runner: find(rows.runner),
  };
  const service = new DomainEventsService(
    prisma as never,
    { isActive: () => true, get: () => 'x' } as never,
    { getBossAsync: () => Promise.resolve({ send: jest.fn() }) } as never,
  );
  const recorded = () => create.mock.calls[0][0].data;
  return { service, prisma, recorded };
}

describe('DomainEventsService names what an event is about', () => {
  it.each([
    ['source.updated', { source: { name: 'Finance' } }, 'Finance'],
    ['detector.updated', { customDetector: { name: 'IBAN' } }, 'IBAN'],
    ['case.updated', { case: { title: 'Leak' } }, 'Leak'],
    ['inquiry.updated', { inquiry: { title: 'Payments' } }, 'Payments'],
    ['scan.failed', { runner: { source: { name: 'Finance' } } }, 'Finance'],
    [
      'governance.quality_failing',
      { asset: { name: 'ledger.invoices' } },
      'ledger.invoices',
    ],
  ] as const)('%s', async (type, rows, name) => {
    const { service, recorded } = setup(rows);
    await service.record({ type, subject: { id: 'an-id' } });
    expect(recorded().subjectName).toBe(name);
  });

  it('keeps the name it was given', async () => {
    const { service, prisma, recorded } = setup({ source: { name: 'New' } });
    await service.record({
      type: 'source.updated',
      subject: { id: 'an-id', name: 'Old' },
    });
    expect(recorded().subjectName).toBe('Old');
    expect(prisma.source.findUnique).not.toHaveBeenCalled();
  });

  it('records the event when the name cannot be read', async () => {
    const { service, prisma, recorded } = setup();
    prisma.source.findUnique.mockRejectedValue(new Error('gone'));
    await service.record({ type: 'source.deleted', subject: { id: 'an-id' } });
    expect(recorded()).toMatchObject({
      type: 'source.deleted',
      subjectName: null,
    });
  });

  it('links to nothing once it is deleted', async () => {
    const { service, recorded } = setup();
    await service.record({
      type: 'source.deleted',
      subject: { id: 'an-id', name: 'Old' },
    });
    expect(recorded().subjectPath).toBeNull();
  });

  // A finding's own text can hold the value a detector matched.
  it('never names a finding', async () => {
    const { service, recorded } = setup();
    await service.record({
      type: 'findings.triaged',
      subject: { id: 'an-id' },
    });
    expect(recorded().subjectName).toBeNull();
  });
});

describe('subjectPath', () => {
  it.each([
    ['data_product', '/data-products/x'],
    ['agent', '/settings/agents/x'],
    ['data_connection', '/settings?tab=sql-connections&connection=x'],
    ['case', '/incidents/x'],
  ])('opens a %s', (type, path) => {
    expect(subjectPath(type, 'x')).toBe(path);
  });
});
