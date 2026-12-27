import type { DomainEventRecord } from '../events/domain-event-consumer';
import { SourceChangesConsumer } from './source-changes.consumer';

function build(source: { name: string } | null = { name: 'Orders' }) {
  const notifications = { notify: jest.fn(), followOwn: jest.fn() };
  const consumer = new SourceChangesConsumer(
    { register: jest.fn() } as any,
    { source: { findUnique: jest.fn().mockResolvedValue(source) } } as any,
    {
      resolve: jest.fn().mockResolvedValue([{ displayName: 'Bob Example' }]),
    } as any,
    {
      participants: jest
        .fn()
        .mockResolvedValue([{ ref: 'user:ann', reason: 'owner' }]),
    } as any,
    notifications as any,
  );
  const event = (type: string, change: Partial<DomainEventRecord> = {}) =>
    ({
      type,
      subjectId: 's1',
      subjectName: 'Orders',
      actorRef: 'user:bob@mcp:t1',
      data: {},
      ...change,
    }) as DomainEventRecord;
  return { consumer, notifications, event };
}

describe('SourceChangesConsumer', () => {
  it('tells who answers for a source that somebody changed it', async () => {
    const { consumer, notifications, event } = build();
    await consumer.consume([event('source.updated')]);
    expect(notifications.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Orders was changed',
        message: 'Bob Example changed the settings of this source.',
        to: [{ ref: 'user:ann', reason: 'owner' }],
        actorRef: 'user:bob@mcp:t1',
        once: { key: 'source.updated|s1|user:bob@mcp:t1', minutes: 30 },
      }),
    );
  });

  it('tells of a deleted source, which no longer exists', async () => {
    const { consumer, notifications, event } = build(null);
    await consumer.consume([event('source.updated'), event('source.deleted')]);
    expect(notifications.notify).toHaveBeenCalledTimes(1);
    const [note] = notifications.notify.mock.calls[0];
    expect(note.title).toBe('Orders was deleted');
    expect(note).not.toHaveProperty('sourceId');
  });

  it('does not tell twice what a notification already told', async () => {
    const { consumer, notifications, event } = build();
    await consumer.consume([
      event('source.updated', { data: { notificationEvent: 'x' } }),
      event('scan.failed'),
    ]);
    expect(notifications.notify).not.toHaveBeenCalled();
  });

  it('lets whoever adds a source follow it', async () => {
    const { consumer, notifications, event } = build();
    await consumer.consume([event('source.created')]);
    expect(notifications.followOwn).toHaveBeenCalledWith(
      'user:bob@mcp:t1',
      'source',
      's1',
    );
  });
});
