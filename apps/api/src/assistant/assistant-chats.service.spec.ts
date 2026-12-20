import { NotFoundException, PayloadTooLargeException } from '@nestjs/common';
import { Prisma, type AssistantChat } from '@prisma/client';
import {
  ASSISTANT_CHAT_MAX_MESSAGES,
  ASSISTANT_CHAT_MAX_PER_SUBJECT,
  type AssistantStoredChat,
} from '@workspace/schemas/assistant';
import type { ActorContextService } from '../identity/actor-context.service';
import type { PrismaService } from '../prisma.service';
import { AssistantChatsService } from './assistant-chats.service';

type Where = Record<string, unknown>;

/** The few Prisma calls the service makes, over rows held in memory. */
function fakePrisma() {
  const rows: AssistantChat[] = [];
  let tick = 0;
  const matches = (row: AssistantChat, where: Where = {}) =>
    Object.entries(where).every(([key, value]) => {
      const actual = (row as unknown as Where)[key];
      return value && typeof value === 'object' && 'in' in value
        ? (value.in as unknown[]).includes(actual)
        : actual === value;
    });
  const stored = <T extends Partial<AssistantChat>>(data: T): T => ({
    ...data,
  });
  const model = {
    findMany: ({
      where,
      orderBy,
      skip = 0,
      take,
    }: {
      where: Where;
      orderBy?: unknown;
      skip?: number;
      take?: number;
    }) => {
      const found = rows
        .filter((row) => matches(row, where))
        .sort((a, b) =>
          orderBy ? b.updatedAt.getTime() - a.updatedAt.getTime() : 0,
        );
      return Promise.resolve(found.slice(skip, take ? skip + take : undefined));
    },
    findFirstOrThrow: ({ where }: { where: Where }) =>
      Promise.resolve(rows.find((row) => matches(row, where))!),
    updateMany: ({
      where,
      data,
    }: {
      where: Where;
      data: Partial<AssistantChat>;
    }) => {
      const found = rows.filter((row) => matches(row, where));
      for (const row of found) {
        Object.assign(row, stored(data), {
          updatedAt: new Date(++tick * 1000),
        });
      }
      return Promise.resolve({ count: found.length });
    },
    create: ({ data }: { data: Partial<AssistantChat> & { id: string } }) => {
      if (rows.some((row) => row.id === data.id)) {
        return Promise.reject(
          new Prisma.PrismaClientKnownRequestError('Unique constraint', {
            code: 'P2002',
            clientVersion: 'test',
          }),
        );
      }
      const row = {
        ...stored(data),
        createdAt: new Date(++tick * 1000),
        updatedAt: new Date(tick * 1000),
      } as AssistantChat;
      rows.push(row);
      return Promise.resolve(row);
    },
    deleteMany: ({ where }: { where: Where }) => {
      const doomed = rows.filter((row) => matches(row, where));
      for (const row of doomed) rows.splice(rows.indexOf(row), 1);
      return Promise.resolve({ count: doomed.length });
    },
  };
  return { rows, prisma: { assistantChat: model } as unknown as PrismaService };
}

const message = (id: string, role: 'user' | 'assistant' = 'user') => ({
  id,
  role,
  content: `text ${id}`,
});

function chat(
  overrides: Partial<AssistantStoredChat> = {},
): AssistantStoredChat {
  return {
    subject: PRODUCT_A,
    title: 'Revenue by region',
    messages: [message('m1'), message('m2', 'assistant')],
    ...overrides,
  };
}

const PRODUCT_A = 'data-product:11111111-1111-4111-8111-111111111111';
const PRODUCT_B = 'data-product:22222222-2222-4222-8222-222222222222';

const ids = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

describe('AssistantChatsService', () => {
  let ref: string | null;
  let store: ReturnType<typeof fakePrisma>;
  let service: AssistantChatsService;

  beforeEach(() => {
    ref = 'person-a';
    store = fakePrisma();
    service = new AssistantChatsService(store.prisma, {
      current: () => ({ ref }),
    } as unknown as ActorContextService);
  });

  it('keeps a conversation and brings it back, most recent first', async () => {
    await service.save(ids(1), chat({ title: 'first' }));
    await service.save(ids(2), chat({ title: 'second' }));
    await service.save(ids(1), chat({ title: 'first, edited' }));

    const listed = await service.list(PRODUCT_A);
    expect(listed.map((c) => c.title)).toEqual(['first, edited', 'second']);
  });

  it("never lists, overwrites or clears another person's conversations", async () => {
    await service.save(ids(1), chat({ title: 'mine' }));
    ref = 'person-b';

    expect(await service.list(PRODUCT_A)).toEqual([]);
    await expect(service.save(ids(1), chat())).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await service.clear();

    ref = 'person-a';
    expect((await service.list(PRODUCT_A)).map((c) => c.title)).toEqual([
      'mine',
    ]);
  });

  it('keeps nothing for somebody who is not signed in', async () => {
    ref = null;
    await expect(service.list(PRODUCT_A)).rejects.toThrow();
    await expect(service.save(ids(1), chat())).rejects.toThrow();
    expect(store.rows).toHaveLength(0);
  });

  it('keeps the conversations about one product apart from the others', async () => {
    await service.save(ids(1), chat({ subject: PRODUCT_A }));
    await service.save(ids(2), chat({ subject: PRODUCT_B, title: 'other' }));

    expect((await service.list(PRODUCT_B)).map((c) => c.title)).toEqual([
      'other',
    ]);
    await expect(service.list('data-product')).rejects.toThrow(
      /not a conversation subject/,
    );
    await expect(service.list('app.global')).rejects.toThrow();
  });

  it('refuses a conversation the person has not written in', async () => {
    await expect(
      service.save(ids(1), chat({ messages: [message('hi', 'assistant')] })),
    ).rejects.toThrow(/not a conversation/);
    expect(store.rows).toHaveLength(0);
  });

  it('keeps only the latest messages of a long conversation', async () => {
    const messages = Array.from(
      { length: ASSISTANT_CHAT_MAX_MESSAGES + 20 },
      (_, i) => message(`m${i}`),
    );
    const saved = await service.save(ids(1), chat({ messages }));

    expect(saved.messages).toHaveLength(ASSISTANT_CHAT_MAX_MESSAGES);
    expect(saved.messages[0].id).toBe('m20');
  });

  it('refuses a conversation too large to keep', async () => {
    const huge = [{ ...message('big'), content: 'x'.repeat(100_000) }];
    const messages = Array.from({ length: 20 }, () => huge[0]).map((m, i) => ({
      ...m,
      id: `big${i}`,
    }));
    await expect(
      service.save(ids(1), chat({ messages })),
    ).rejects.toBeInstanceOf(PayloadTooLargeException);
  });

  const applied = (id: string, state: unknown) => ({
    id,
    role: 'assistant' as const,
    content: `change ${id}`,
    change: {
      actions: [{ type: 'set_sql' as const, sql: 'SELECT 1' }],
      status: 'applied' as const,
      before: { state },
    },
  });

  it('keeps the undo snapshots of the newest applied changes only', async () => {
    const messages = [
      message('ask'),
      ...Array.from({ length: 7 }, (_, i) =>
        applied(`a${i}`, { typed: `SELECT ${i}` }),
      ),
    ];
    const saved = await service.save(ids(1), chat({ messages }));
    const befores = (
      saved.messages as Array<{ change?: { before?: unknown } }>
    ).map((m) => m.change?.before ?? null);
    expect(befores.slice(1, 3)).toEqual([null, null]);
    expect(befores[7]).toEqual({ state: { typed: 'SELECT 6' } });
  });

  it('drops undo snapshots before refusing a long conversation', async () => {
    // Five snapshots near their cap, and enough words to go over the limit.
    const messages = [
      ...Array.from({ length: 3 }, (_, i) => ({
        ...message(`t${i}`),
        content: 'y'.repeat(100_000),
      })),
      ...Array.from({ length: 5 }, (_, i) =>
        applied(`a${i}`, { typed: 'x'.repeat(250_000) }),
      ),
    ];
    const saved = await service.save(ids(1), chat({ messages }));
    expect(saved.messages).toHaveLength(8);
    expect(
      (saved.messages as Array<{ change?: { before?: unknown } }>).every(
        (m) => m.change?.before == null,
      ),
    ).toBe(true);
  });

  it('refuses an undo snapshot that is too large on its own', async () => {
    await expect(
      service.save(
        ids(1),
        chat({ messages: [applied('a', { typed: 'x'.repeat(300_000) })] }),
      ),
    ).rejects.toThrow();
  });

  it('lets the least recently used conversations go beyond the limit of a subject', async () => {
    for (let i = 1; i <= ASSISTANT_CHAT_MAX_PER_SUBJECT + 3; i += 1) {
      await service.save(ids(i), chat({ title: `chat ${i}` }));
    }

    const titles = (await service.list(PRODUCT_A)).map((c) => c.title);
    expect(titles).toHaveLength(ASSISTANT_CHAT_MAX_PER_SUBJECT);
    expect(titles[0]).toBe(`chat ${ASSISTANT_CHAT_MAX_PER_SUBJECT + 3}`);
    expect(titles.at(-1)).toBe('chat 4');
  });

  it('leaves out a stored conversation that is damaged', async () => {
    await service.save(ids(1), chat({ title: 'fine' }));
    await service.save(ids(2), chat({ title: 'broken' }));
    store.rows.find((row) => row.id === ids(2))!.messages = [
      { nonsense: true },
    ];

    expect((await service.list(PRODUCT_A)).map((c) => c.title)).toEqual([
      'fine',
    ]);
  });

  it('forgets the conversations about one subject, or all of them', async () => {
    await service.save(ids(1), chat({ subject: PRODUCT_A }));
    await service.save(ids(2), chat({ subject: PRODUCT_B }));

    await service.clear(PRODUCT_A);
    expect(store.rows.map((row) => row.subject)).toEqual([PRODUCT_B]);

    await service.clear();
    expect(store.rows).toHaveLength(0);
  });
});
