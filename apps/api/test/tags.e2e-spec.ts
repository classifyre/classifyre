import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { PrismaService } from '../src/prisma.service';
import { CliRunnerService } from '../src/cli-runner/cli-runner.service';
import { createTestApp, type TestApp } from './create-test-app';

/**
 * Tags against a real database (docs/prd/tags): what a person set stays,
 * whatever a scan or a purge does, and a changed tag never loses a value.
 */
describe('Tags (e2e)', () => {
  let ctx: TestApp;
  let prisma: PrismaService;
  let sourceId: string;
  let otherSourceId: string;
  let orders: string;
  let invoices: string;

  const http = () => request(ctx.httpTarget);

  beforeAll(async () => {
    ctx = await createTestApp((builder) =>
      builder.overrideProvider(CliRunnerService).useValue({
        activateForSchema: jest.fn(),
        stopForSchema: jest.fn().mockResolvedValue(undefined),
        reconcileOnStartup: jest.fn().mockResolvedValue(undefined),
      }),
    );
    prisma = ctx.prisma!;
    const source = (name: string) =>
      prisma.source.create({
        data: { name, type: 'CUSTOM', config: { type: 'CUSTOM' } },
      });
    sourceId = (await source(`Shop ${randomUUID()}`)).id;
    otherSourceId = (await source(`Notebook ${randomUUID()}`)).id;
  });
  afterAll(async () => {
    await prisma?.source.deleteMany({
      where: { id: { in: [sourceId, otherSourceId] } },
    });
    await ctx.close();
  });

  const asset = async (name: string) =>
    (
      await prisma.asset.create({
        data: {
          id: randomUUID(),
          sourceId,
          name,
          hash: randomUUID(),
          checksum: randomUUID(),
          assetType: 'TABLE',
          sourceType: 'CUSTOM',
          externalUrl: `https://shop.example/${name}`,
          links: [],
          metadata: { columns: [{ name: 'email', type: 'text' }] },
        },
      })
    ).id;
  beforeEach(async () => {
    orders = await asset('orders');
    invoices = await asset('invoices');
  });
  afterEach(async () => {
    await prisma.asset.deleteMany({ where: { sourceId } });
  });

  const DEPARTMENT = {
    kind: 'choice',
    options: [
      { key: 'finance', label: 'Finance' },
      { key: 'sales', label: 'Sales' },
    ],
  };
  const createTag = async (
    pipeline: Record<string, unknown>,
    more: Record<string, unknown> = {},
  ): Promise<{ id: string; key: string }> => {
    const key = `tag_${randomUUID().slice(0, 8)}`;
    const { body } = await http()
      .post('/custom-detectors')
      .send({
        name: key,
        key,
        pipelineSchema: { type: 'TAG', label: key, ...pipeline },
        ...more,
      })
      .expect(201);
    return body;
  };
  const scanSays = (tagId: string, assetId: string, value: string, by = '') =>
    prisma.tagAssignment.create({
      data: {
        tagId,
        targetType: 'ASSET',
        assetId,
        origin: 'SCAN',
        assertedBySourceId: by || sourceId,
        value,
        valueKeys: [value],
      },
    });
  const set = (
    tagId: string,
    target: Record<string, unknown>,
    value: unknown,
    more: Record<string, unknown> = {},
  ) =>
    http()
      .put(`/tags/${tagId}/assignments`)
      .send({ target, value, ...more });
  const on = async (assetId: string) =>
    (await http().get('/tags/on').query({ type: 'asset', assetId }).expect(200))
      .body;

  it('sets a value, shows who, counts it, and keeps it over what a scan says', async () => {
    const tag = await createTag({ value: DEPARTMENT });
    const target = { type: 'asset', assetId: orders };
    await scanSays(tag.id, orders, 'sales');
    const { body } = await set(tag.id, target, 'finance').expect(200);
    expect(body).toMatchObject({
      target,
      counts: { origin: 'person', value: 'finance', valid: true },
      others: [{ origin: 'scan', value: 'sales', source: { id: sourceId } }],
      mayChange: true,
    });
    const list = await http().get('/tags').expect(200);
    expect(
      list.body.find((one: { id: string }) => one.id === tag.id),
    ).toMatchObject({ uses: { total: 1, asset: 1 } });
  });

  it('keeps a removed tag removed until a person allows the scan again', async () => {
    const tag = await createTag({ value: DEPARTMENT });
    const target = { type: 'asset', assetId: orders };
    await scanSays(tag.id, orders, 'sales');
    await http()
      .delete(`/tags/${tag.id}/assignments`)
      .query(target)
      .expect(204);
    expect((await on(orders)).items).toMatchObject([
      { counts: { removed: true, value: null }, others: [{ value: 'sales' }] },
    ]);
    await http()
      .post(`/tags/${tag.id}/assignments/allow-scan`)
      .send(target)
      .expect(204);
    expect((await on(orders)).items).toMatchObject([
      { counts: { origin: 'scan', value: 'sales' }, others: [] },
    ]);
  });

  it('leaves nothing behind when a person takes back their own value', async () => {
    const tag = await createTag({ value: DEPARTMENT });
    const target = { type: 'asset', assetId: orders };
    await set(tag.id, target, 'finance').expect(200);
    await http()
      .delete(`/tags/${tag.id}/assignments`)
      .query(target)
      .expect(204);
    expect(await prisma.tagAssignment.count({ where: { tagId: tag.id } })).toBe(
      0,
    );
  });

  it('refuses a value, a place, a column and a link that do not fit', async () => {
    const tag = await createTag({
      value: DEPARTMENT,
      applies_to: ['asset', 'column', 'link'],
    });
    const asset_ = { type: 'asset', assetId: orders };
    const wrong = await set(tag.id, asset_, 'Finanz').expect(400);
    expect(wrong.body).toMatchObject({
      code: 'TAG_VALUE',
      message: 'Needs one of its choices (finance, sales).',
    });
    await set(
      tag.id,
      { type: 'data_product', dataProductId: randomUUID() },
      'finance',
    ).expect(400);
    await set(
      tag.id,
      { type: 'column', assetId: orders, column: 'e_mail' },
      'finance',
    ).expect(404);
    await set(
      tag.id,
      { type: 'link', fromId: orders, toId: invoices, relation: 'FEEDS' },
      'finance',
    ).expect(404);
    await set(
      tag.id,
      { type: 'asset', assetId: randomUUID() },
      'finance',
    ).expect(404);
    await set(tag.id, { type: 'table', assetId: orders }, 'finance').expect(
      400,
    );
    await set(
      tag.id,
      { type: 'column', assetId: orders, column: 'email' },
      'finance',
    ).expect(200);
  });

  it('tells the second of two people that the first was faster', async () => {
    const tag = await createTag({ value: DEPARTMENT });
    const target = { type: 'asset', assetId: orders };
    const nobody = { seenUpdatedAt: null };
    const first = await set(tag.id, target, 'finance', nobody).expect(200);
    const second = await set(tag.id, target, 'sales', nobody).expect(409);
    expect(second.body).toMatchObject({ code: 'TAG_CHANGED' });
    await set(tag.id, target, 'sales', {
      seenUpdatedAt: first.body.counts.updatedAt,
    }).expect(200);
  });

  it('stores one value when many people set it at once', async () => {
    const tag = await createTag({ value: DEPARTMENT });
    const target = { type: 'asset', assetId: orders };
    const answers = await Promise.all(
      Array.from({ length: 8 }, (_, at) =>
        set(tag.id, target, at % 2 ? 'finance' : 'sales'),
      ),
    );
    expect(answers.every(({ status }) => [200, 409].includes(status))).toBe(
      true,
    );
    expect(
      await prisma.tagAssignment.count({
        where: { tagId: tag.id, effective: true },
      }),
    ).toBe(1);
    expect(await prisma.tagAssignment.count({ where: { tagId: tag.id } })).toBe(
      1,
    );
  });

  it('keeps tags through purges, and an untagged asset goes', async () => {
    const tag = await createTag({
      value: DEPARTMENT,
      applies_to: ['asset', 'link'],
    });
    const gone = await asset('scratch');
    const upstream = await asset('upstream');
    await set(tag.id, { type: 'asset', assetId: orders }, 'finance').expect(
      200,
    );
    await prisma.edge.create({
      data: {
        fromType: 'asset',
        fromId: upstream,
        toType: 'asset',
        toId: invoices,
        relationType: 'FEEDS',
        origin: 'MANUAL',
      },
    });
    await set(
      tag.id,
      { type: 'link', fromId: upstream, toId: invoices, relation: 'FEEDS' },
      'finance',
    ).expect(200);

    await http().delete(`/sources/${sourceId}/findings`).expect(200);
    await http().delete(`/sources/${sourceId}/assets`).expect(200);
    const left = await prisma.asset.findMany({ where: { sourceId } });
    expect(left.map(({ id }) => id).sort()).toEqual(
      [orders, invoices, upstream].sort(),
    );
    expect(left.some(({ id }) => id === gone)).toBe(false);
    expect((await on(orders)).items).toMatchObject([
      { counts: { value: 'finance' } },
    ]);
  });

  it('moves the tags of a link with its new relation', async () => {
    const tag = await createTag({ value: DEPARTMENT, applies_to: ['link'] });
    const edge = await prisma.edge.create({
      data: {
        fromType: 'asset',
        fromId: orders,
        toType: 'asset',
        toId: invoices,
        relationType: 'FEEDS',
        origin: 'MANUAL',
      },
    });
    const link = { type: 'link', fromId: orders, toId: invoices };
    await set(tag.id, { ...link, relation: 'FEEDS' }, 'finance').expect(200);
    await http()
      .patch(`/graph/edges/${edge.id}`)
      .send({ relationType: 'COPIED_TO' })
      .expect(200);
    const { body } = await http()
      .get('/tags/on')
      .query({ ...link, relation: 'COPIED_TO' })
      .expect(200);
    expect(body.items).toMatchObject([{ counts: { value: 'finance' } }]);
  });

  describe('changing a tag in use', () => {
    const change = (id: string, value: unknown) =>
      http()
        .patch(`/custom-detectors/${id}`)
        .send({ pipelineSchema: { type: 'TAG', label: 'x', value } });
    const target = () => ({ type: 'asset', assetId: orders });

    it('refuses another kind, and a choice that is gone', async () => {
      const tag = await createTag({ value: DEPARTMENT });
      await change(tag.id, { kind: 'label' }).expect(200);
      await change(tag.id, DEPARTMENT).expect(200);
      await set(tag.id, target(), 'finance').expect(200);
      const kind = await change(tag.id, { kind: 'label' }).expect(409);
      expect(kind.body).toMatchObject({ code: 'TAG_KIND_FIXED', used: 1 });
      const gone = await change(tag.id, {
        ...DEPARTMENT,
        options: DEPARTMENT.options.slice(1),
      }).expect(409);
      expect(gone.body).toMatchObject({ code: 'TAG_CHOICE_IN_USE', used: 1 });
      // Nobody uses Sales.
      await change(tag.id, {
        ...DEPARTMENT,
        options: DEPARTMENT.options.slice(0, 1),
      }).expect(200);
    });

    it('marks a choice that was switched off, and unmarks it again', async () => {
      const tag = await createTag({ value: DEPARTMENT });
      await set(tag.id, target(), 'finance').expect(200);
      const [finance, sales] = DEPARTMENT.options;
      await change(tag.id, {
        ...DEPARTMENT,
        options: [{ ...finance, active: false }, sales],
      }).expect(200);
      expect((await on(orders)).items).toMatchObject([
        { counts: { value: 'finance', valid: false } },
      ]);
      await set(tag.id, { type: 'asset', assetId: invoices }, 'finance').expect(
        400,
      );
      await change(tag.id, DEPARTMENT).expect(200);
      expect((await on(orders)).items).toMatchObject([
        { counts: { value: 'finance', valid: true } },
      ]);
    });

    it('turns one choice into a list of one', async () => {
      const tag = await createTag({ value: DEPARTMENT });
      await set(tag.id, target(), 'finance').expect(200);
      await change(tag.id, { ...DEPARTMENT, multiple: true }).expect(200);
      expect((await on(orders)).items).toMatchObject([
        { counts: { value: ['finance'], valid: true } },
      ]);
      await change(tag.id, DEPARTMENT).expect(409);
    });

    it('keeps the values of a tag that is switched off', async () => {
      const tag = await createTag({ value: DEPARTMENT });
      await set(tag.id, target(), 'finance').expect(200);
      await http()
        .patch(`/custom-detectors/${tag.id}`)
        .send({ isActive: false })
        .expect(200);
      expect((await on(orders)).items).toMatchObject([
        { tag: { isActive: false }, counts: { value: 'finance' } },
      ]);
      await set(tag.id, target(), 'sales').expect(400);
    });

    it('names what is wrong with a definition, by field', async () => {
      const { body } = await http()
        .post('/custom-detectors')
        .send({
          name: 'Cost center',
          key: 'cost_center_wrong',
          pipelineSchema: {
            type: 'TAG',
            label: 'x',
            value: { kind: 'pattern', pattern: '(?=CC)' },
          },
        })
        .expect(400);
      expect(body).toMatchObject({
        code: 'TAG_DEFINITION',
        problems: [{ path: 'value.pattern' }],
      });
    });
  });
});
