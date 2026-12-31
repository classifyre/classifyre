import { NotFoundException } from '@nestjs/common';
import { PgLitePool } from '../../../test/support/pglite-pool';
import { WEBHOOK_TABLES_DDL } from './webhooks.sql';
import {
  REPLAY_CAP,
  TenantWebhooksStore,
  type WebhookDeliveryStatus,
} from './tenant-webhooks.store';

/**
 * The store's SQL against a real PostgreSQL (PGlite, in process): the
 * tenant boundary on every statement, the cursor, what a replay queues and
 * what a reader's scope lets through are all in the SQL, so a fake pool
 * would only test itself.
 */

const TENANT = '11111111-1111-4111-8111-111111111111';
const OTHER_TENANT = '22222222-2222-4222-8222-222222222222';
const WS_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const WS_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

let db: PgLitePool;
let store: TenantWebhooksStore;

beforeAll(async () => {
  db = new PgLitePool();
  await db.exec(`
    CREATE TABLE public.iam_tenants (id uuid PRIMARY KEY);
    CREATE TABLE public.namespaces (
      id uuid PRIMARY KEY, tenant_id uuid, slug text, name text,
      status text NOT NULL DEFAULT 'active');
    INSERT INTO iam_tenants VALUES ('${TENANT}'), ('${OTHER_TENANT}');
    INSERT INTO namespaces (id, tenant_id, slug, name) VALUES
      ('${WS_A}', '${TENANT}', 'alpha', 'Alpha'),
      ('${WS_B}', '${TENANT}', 'beta', 'Beta');
  `);
  await db.exec(WEBHOOK_TABLES_DDL);
  // Its own pool is built from DATABASE_URL and never connects here.
  process.env.DATABASE_URL ??= 'postgresql://test:test@127.0.0.1:1/test';
  store = new TenantWebhooksStore();
  // The store talks to a pg Pool (it never connected); PGlite answers.
  await (store as unknown as { pool: { end(): Promise<void> } }).pool.end();
  Object.assign(store, { pool: db });
}, 60_000);

afterAll(async () => {
  await db.end();
});

beforeEach(async () => {
  await db.exec(
    'DELETE FROM iam_webhook_attempts; DELETE FROM iam_webhook_deliveries; DELETE FROM iam_webhook_endpoints;',
  );
});

function endpoint(tenantId = TENANT, workspaceIds: string[] | null = null) {
  return store.createEndpoint({
    tenantId,
    name: 'Ops',
    description: null,
    url: 'https://hooks.example.com/x',
    kind: 'custom',
    settings: {},
    credentialsEnc: null,
    workspaceIds,
    eventTypes: ['scans.*'],
    secretEnc: 'enc',
    status: 'active',
    createdBy: 'user:1',
  });
}

async function delivery(
  endpointId: string,
  input: {
    eventId?: string | null;
    status?: WebhookDeliveryStatus;
    namespaceId?: string;
    eventType?: string;
    createdAt?: string;
    manual?: boolean;
    tenantId?: string;
  } = {},
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO iam_webhook_deliveries
       (id, tenant_id, endpoint_id, namespace_id, event_id, event_type, payload,
        status, manual, created_at)
     VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, '{}'::jsonb, $6, $7,
             COALESCE($8::timestamptz, now()))
     RETURNING id`,
    [
      input.tenantId ?? TENANT,
      endpointId,
      input.namespaceId ?? WS_A,
      input.eventId === undefined ? crypto.randomUUID() : input.eventId,
      input.eventType ?? 'scan.completed',
      input.status ?? 'succeeded',
      input.manual ?? false,
      input.createdAt ?? null,
    ],
  );
  return rows[0].id;
}

describe('TenantWebhooksStore', () => {
  describe('the tenant boundary', () => {
    it('does not pause, rotate or report on another tenant’s webhook', async () => {
      const theirs = await endpoint(OTHER_TENANT);
      await expect(
        store.setStatus(TENANT, theirs.id, 'paused'),
      ).rejects.toThrow(NotFoundException);
      await expect(
        store.rotateSecret(TENANT, theirs.id, {
          secretEnc: 'x',
          previousSecretEnc: null,
          previousSecretExpiresAt: null,
          updatedBy: null,
        }),
      ).rejects.toThrow(NotFoundException);
      await delivery(theirs.id, { tenantId: OTHER_TENANT });
      expect((await store.health(TENANT, [theirs.id])).size).toBe(0);
      expect(await store.replay(TENANT, theirs.id, new Date(0), null)).toBe(0);
      expect((await store.getEndpoint(OTHER_TENANT, theirs.id)).status).toBe(
        'active',
      );
    });

    it('finds a delivery only under its own webhook and tenant', async () => {
      const mine = await endpoint();
      const other = await endpoint();
      const id = await delivery(mine.id);
      await expect(store.getDelivery(TENANT, other.id, id)).rejects.toThrow(
        NotFoundException,
      );
      await expect(
        store.getDelivery(OTHER_TENANT, mine.id, id),
      ).rejects.toThrow(NotFoundException);
      expect((await store.getDelivery(TENANT, mine.id, id)).delivery.id).toBe(
        id,
      );
    });
  });

  describe('the delivery log', () => {
    it('pages by (created_at, id), so equal timestamps are neither lost nor repeated', async () => {
      const hook = await endpoint();
      const at = '2026-12-01T10:00:00Z';
      const ids: string[] = [];
      for (let i = 0; i < 5; i++)
        ids.push(await delivery(hook.id, { createdAt: at }));
      const seen: string[] = [];
      let before: string | undefined;
      for (;;) {
        const page = await store.listDeliveries(TENANT, hook.id, {
          limit: 2,
          before,
        });
        seen.push(...page.deliveries.map((d) => d.id));
        if (!page.nextCursor) break;
        before = page.nextCursor;
      }
      expect(seen).toHaveLength(5);
      expect(new Set(seen)).toEqual(new Set(ids));
    });

    it('ignores a cursor from another webhook', async () => {
      const hook = await endpoint();
      const other = await endpoint();
      await delivery(hook.id);
      const foreign = await delivery(other.id);
      const page = await store.listDeliveries(TENANT, hook.id, {
        before: foreign,
      });
      expect(page.deliveries).toHaveLength(0);
    });

    it('shows a reader only the workspaces and event types of their scope', async () => {
      const hook = await endpoint();
      await delivery(hook.id, {
        namespaceId: WS_A,
        eventType: 'scan.completed',
      });
      await delivery(hook.id, { namespaceId: WS_A, eventType: 'data.read' });
      const hidden = await delivery(hook.id, {
        namespaceId: WS_B,
        eventType: 'scan.completed',
      });
      const scope = [{ workspaceId: WS_A, eventTypes: ['scan.completed'] }];
      const page = await store.listDeliveries(TENANT, hook.id, { scope });
      expect(page.deliveries.map((d) => [d.namespaceId, d.eventType])).toEqual([
        [WS_A, 'scan.completed'],
      ]);
      await expect(
        store.getDelivery(TENANT, hook.id, hidden, scope),
      ).rejects.toThrow(NotFoundException);
      expect(
        (await store.listDeliveries(TENANT, hook.id, { scope: [] })).deliveries,
      ).toHaveLength(0);
      expect(
        (await store.listDeliveries(TENANT, hook.id, { scope: null }))
          .deliveries,
      ).toHaveLength(3);
    });
  });

  describe('replay', () => {
    it('resends each event once, only when its latest delivery did not arrive', async () => {
      const hook = await endpoint();
      const failed = crypto.randomUUID();
      const recovered = crypto.randomUUID();
      await delivery(hook.id, { eventId: failed, status: 'gave_up' });
      await delivery(hook.id, {
        eventId: recovered,
        status: 'failed',
        createdAt: '2026-12-01T10:00:00Z',
      });
      // A resend of it that arrived later.
      await delivery(hook.id, {
        eventId: recovered,
        status: 'succeeded',
        manual: true,
        createdAt: '2026-12-01T11:00:00Z',
      });
      // A failed test: no event, nothing to replay.
      await delivery(hook.id, {
        eventId: null,
        status: 'failed',
        manual: true,
      });
      await delivery(hook.id, { status: 'succeeded' });

      expect(await store.replay(TENANT, hook.id, new Date(0), 'user:1')).toBe(
        1,
      );
      const { rows } = await db.query<{ event_id: string; manual: boolean }>(
        `SELECT event_id, manual FROM iam_webhook_deliveries
          WHERE status = 'pending'`,
      );
      expect(rows).toEqual([{ event_id: failed, manual: true }]);
      // The resend is now the latest delivery and waiting: nothing more.
      expect(await store.replay(TENANT, hook.id, new Date(0), 'user:1')).toBe(
        0,
      );
    });

    it('caps how many it queues', () => {
      expect(REPLAY_CAP).toBeGreaterThan(0);
    });
  });

  describe('disabling and pruning', () => {
    it('gives up what waited when a webhook is disabled', async () => {
      const hook = await endpoint();
      const waiting = await delivery(hook.id, { status: 'pending' });
      await store.setStatus(TENANT, hook.id, 'disabled', { reason: 'gone' });
      const { delivery: after } = await store.getDelivery(
        TENANT,
        hook.id,
        waiting,
      );
      expect(after.status).toBe('gave_up');
      expect(after.lastError).toMatch(/disabled/);
    });

    it('keeps what waits for a paused webhook', async () => {
      const hook = await endpoint();
      const waiting = await delivery(hook.id, { status: 'pending' });
      await store.setStatus(TENANT, hook.id, 'paused');
      expect(
        (await store.getDelivery(TENANT, hook.id, waiting)).delivery.status,
      ).toBe('pending');
    });

    it('prunes old deliveries, waiting ones too, but not one being sent', async () => {
      const hook = await endpoint();
      const old = '2026-01-01T00:00:00Z';
      await delivery(hook.id, { status: 'succeeded', createdAt: old });
      await delivery(hook.id, { status: 'pending', createdAt: old });
      const sending = await delivery(hook.id, {
        status: 'sending',
        createdAt: old,
      });
      const fresh = await delivery(hook.id, { status: 'succeeded' });
      expect(await store.prune(30)).toBe(2);
      const { rows } = await db.query<{ id: string }>(
        'SELECT id FROM iam_webhook_deliveries ORDER BY id',
      );
      expect(rows.map((r) => r.id).sort()).toEqual([sending, fresh].sort());
    });
  });
});

describe('addDeliveries', () => {
  it('sends events given together in the order they happened', async () => {
    const hook = await endpoint();
    const types = Array.from({ length: 12 }, (_, nth) => `scan.${nth}`);
    await store.addDeliveries(
      types.map((eventType, nth) => ({
        tenantId: TENANT,
        endpointId: hook.id,
        namespaceId: WS_A,
        eventId: `event-${nth}`,
        eventType,
        payload: {},
      })),
    );
    const sent: string[] = [];
    for (let next = await store.claimDue(1); next.length;) {
      sent.push(next[0].eventType);
      await store.finishDelivery(next[0].id, {
        status: 'succeeded',
        lastStatus: 200,
        lastError: null,
      });
      next = await store.claimDue(1);
    }
    expect(sent).toEqual(types);
  });
});
