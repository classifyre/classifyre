import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AssetType, RunnerStatus, TriggerType } from '@prisma/client';
import { IncidentsService } from '../src/incidents/incidents.service';
import { PrismaService } from '../src/prisma.service';
import { createTestApp, TestApp } from './create-test-app';

/**
 * Incidents that open, group and resolve by themselves, and the cards of what
 * they affect on the canvas, against a real schema: the reconcile is raw SQL,
 * and what groups two failures is read across five tables.
 */
describe('Incidents (e2e)', () => {
  let ctx: TestApp;
  let prisma: PrismaService;

  const actor = 'Incident Tester';
  const http = () => request(ctx.httpTarget);
  const open = () =>
    http().get('/cases?automatic=true&status=OPEN').expect(200);
  const read = async (id: string) =>
    (await http().get(`/cases/${id}`).expect(200)).body;
  const board = async (id: string) =>
    (await http().get(`/cases/${id}/board`).expect(200)).body;
  const op = async (caseId: string, change: Record<string, unknown>) =>
    (
      await http()
        .post(`/cases/${caseId}/board/ops`)
        .set('X-Actor-Name', encodeURIComponent(actor))
        .send({
          clientId: 'e2e',
          baseVersion: 0,
          ops: [{ opId: randomUUID(), ...change }],
        })
    ).body;

  /** A source with a table, and a Data Product built on that table. */
  async function seed(name: string) {
    const source = await prisma.source.create({
      data: { name, type: AssetType.POSTGRESQL, config: {} },
    });
    const runner = await prisma.runner.create({
      data: {
        sourceId: source.id,
        triggerType: TriggerType.MANUAL,
        status: RunnerStatus.ERROR,
      },
    });
    const assetId = randomUUID();
    await prisma.asset.create({
      data: {
        id: assetId,
        hash: assetId,
        checksum: assetId,
        name: `${name}.orders`,
        externalUrl: `urn:${assetId}`,
        links: [],
        assetType: 'TABLE',
        sourceType: AssetType.POSTGRESQL,
        sourceId: source.id,
        runnerId: runner.id,
      },
    });
    const product = await prisma.dataProduct.create({
      data: {
        slug: `dp_${randomUUID().slice(0, 8)}`,
        name: `${name} product`,
        ownerUserRef: 'owner',
        lifecycleStatus: 'active',
        inputPorts: { create: { sourceAssetId: assetId } },
      },
    });
    return { sourceId: source.id, assetId, productId: product.id };
  }

  /** Time moves on with every event, as it does for real. */
  let clock = Date.now() - 60 * 60_000;
  const tick = () => new Date((clock += 1000));

  async function scanFails(sourceId: string, failures: number) {
    await prisma.source.update({
      where: { id: sourceId },
      data: {
        consecutiveFailures: failures,
        lastErrorMessage: 'could not read row (jane.doe@example.com)',
      },
    });
    await ctx.get(IncidentsService).handle({
      type: 'scan.failed',
      occurredAt: tick(),
      subjectId: null,
      data: { sourceId, consecutiveFailures: failures },
    });
  }
  async function scanWorks(sourceId: string) {
    await prisma.source.update({
      where: { id: sourceId },
      data: { consecutiveFailures: 0, lastErrorMessage: null },
    });
    await ctx.get(IncidentsService).handle({
      type: 'scan.recovered',
      occurredAt: tick(),
      subjectId: null,
      data: { sourceId },
    });
  }
  async function productHealth(id: string, status: string) {
    const summary = {
      status,
      measuredStatus: status,
      updatedAt: tick().toISOString(),
    };
    await prisma.dataProduct.update({
      where: { id },
      data: { healthStatus: status, healthSummary: summary },
    });
    await ctx.get(IncidentsService).handle({
      type: 'data_product.health_changed',
      occurredAt: new Date(clock),
      subjectId: id,
      data: { lifecycle: 'active', summary },
    });
  }

  beforeAll(async () => {
    ctx = await createTestApp();
    prisma = ctx.prisma!;
  });

  afterEach(async () => {
    await prisma.case.deleteMany({});
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.dataProduct.deleteMany({});
      await prisma.asset.deleteMany({});
      await prisma.runner.deleteMany({});
      await prisma.source.deleteMany({});
    }
    await ctx?.close();
  });

  it('opens on the third failure, takes in the product built on it, and resolves with both', async () => {
    const { sourceId, productId } = await seed('Shop DB');
    await scanFails(sourceId, 1);
    await scanFails(sourceId, 2);
    expect((await open()).body.items).toHaveLength(0);

    await scanFails(sourceId, 3);
    await scanFails(sourceId, 4);
    await productHealth(productId, 'degraded');
    const { items } = (await open()).body;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ title: 'Shop DB: scans fail' });

    const incident = await read(items[0].id);
    expect(
      incident.affected.map(
        (a: Record<string, unknown> & { signals: unknown[] }) => [
          a.subjectType,
          a.state,
          (a.signals[0] as { occurrences: number }).occurrences,
        ],
      ),
    ).toEqual([
      ['source', 'failing', 4],
      ['data_product', 'failing', 1],
    ]);
    // What a scan answered may quote the data: it never reaches an incident.
    const timeline = await http()
      .get(`/cases/${incident.id}/timeline`)
      .expect(200);
    expect(JSON.stringify([incident, timeline.body])).not.toContain('jane.doe');

    // Both are on the canvas, with the line between them.
    const canvas = await board(incident.id);
    const cards = canvas.items.filter(
      (i: { kind: string }) => i.kind === 'SUBJECT',
    );
    expect(cards).toHaveLength(2);
    const cardOf = (type: string) =>
      cards.find(
        (c: { refId: string }) =>
          c.refId ===
          incident.affected.find(
            (a: { subjectType: string }) => a.subjectType === type,
          ).id,
      ).id;
    expect(canvas.affectedLines).toEqual([
      {
        kind: 'feeds',
        sourceItemId: cardOf('source'),
        targetItemId: cardOf('data_product'),
      },
    ]);

    await scanWorks(sourceId);
    expect((await read(incident.id)).status).toBe('OPEN');
    await productHealth(productId, 'healthy');
    expect(await read(incident.id)).toMatchObject({
      status: 'CLOSED',
      closedBy: 'system:incidents',
      conclusion: 'Recovered by itself.',
    });

    // Failing again within a day is the same incident, not a second one.
    await scanFails(sourceId, 3);
    expect((await open()).body.items.map((i: { id: string }) => i.id)).toEqual([
      incident.id,
    ]);
    expect((await read(incident.id)).conclusion).toBeNull();
  });

  it('says since when it fails: the first failure, not the third', async () => {
    const { sourceId } = await seed('Since');
    const first = new Date(clock - 3 * 60 * 60_000);
    await prisma.runner.updateMany({
      where: { sourceId },
      data: { triggeredAt: first, completedAt: first },
    });
    await scanFails(sourceId, 3);
    const [incident] = (await open()).body.items;
    const [signal] = (await read(incident.id)).affected[0].signals;
    expect(signal.firstSeenAt).toBe(first.toISOString());
    expect(signal.occurrences).toBe(3);
  });

  it('leaves an incident open that somebody works on', async () => {
    const { sourceId } = await seed('CRM');
    await scanFails(sourceId, 3);
    const [{ id }] = (await open()).body.items;
    await http()
      .patch(`/cases/${id}`)
      .send({ assignee: 'Incident Tester' })
      .expect(200);
    await scanWorks(sourceId);
    const incident = await read(id);
    expect(incident.status).toBe('OPEN');
    expect(incident.affected[0].state).toBe('recovered');
  });

  it('opens nothing for a signal that is switched off', async () => {
    const { sourceId } = await seed('Quiet DB');
    const rules = (scanFailures: boolean) =>
      http()
        .put('/instance-settings')
        .send({ incidentRules: { scanFailures } })
        .expect(200);
    await rules(false);
    await scanFails(sourceId, 5);
    expect((await open()).body.items).toHaveLength(0);
    await rules(true);
  });

  it('puts what is affected on the canvas and takes it off again', async () => {
    const { sourceId, assetId, productId } = await seed('ERP');
    const created = await http()
      .post('/cases')
      .send({
        title: 'Wrong totals',
        affected: [{ type: 'data_product', id: productId }],
      })
      .expect(201);
    const caseId = created.body.id as string;
    await http()
      .post(`/cases/${caseId}/evidence`)
      .send({ entityType: 'asset', entityId: assetId })
      .expect(201);

    const itemId = randomUUID();
    const add = {
      type: 'subject.add',
      itemId,
      subjectType: 'source',
      subjectId: sourceId,
      x: 10,
      y: 20,
    };
    expect((await op(caseId, add)).applied).toHaveLength(1);
    // Replayed, it is the same card.
    expect((await op(caseId, add)).applied).toHaveLength(1);
    let canvas = await board(caseId);
    const cards = (kind: string) =>
      canvas.items.filter((i: { kind: string }) => i.kind === kind);
    expect(cards('SUBJECT')).toHaveLength(2);
    expect(
      canvas.affectedLines.map((l: { kind: string }) => l.kind).sort(),
    ).toEqual(['feeds', 'holds']);

    const refused = await op(caseId, { type: 'item.delete', id: itemId });
    expect(refused.applied).toHaveLength(0);

    await op(caseId, { type: 'subject.remove', itemId });
    canvas = await board(caseId);
    expect(cards('SUBJECT')).toHaveLength(1);
    expect((await read(caseId)).affected).toHaveLength(1);

    // Undo: the same card, where it was.
    await op(caseId, add);
    canvas = await board(caseId);
    expect(
      canvas.items.find((i: { id: string }) => i.id === itemId),
    ).toMatchObject({ kind: 'SUBJECT', x: 10, y: 20 });
    expect((await read(caseId)).affected).toHaveLength(2);

    // Taken off elsewhere, the card goes with it.
    const { affected } = await read(caseId);
    await http()
      .delete(`/cases/${caseId}/subjects/${affected[0].id}`)
      .expect((res) => expect(res.status).toBeLessThan(300));
    canvas = await board(caseId);
    expect(cards('SUBJECT')).toHaveLength(1);

    await http()
      .post(`/cases/${caseId}/close`)
      .send({ conclusion: 'Fixed' })
      .expect((res) => expect(res.status).toBeLessThan(300));
    await http()
      .post(`/cases/${caseId}/subjects`)
      .send({ subjects: [{ type: 'data_product', id: productId }] })
      .expect(409);
  });
});
