import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { CliRunnerService } from '../src/cli-runner/cli-runner.service';
import type { PrismaService } from '../src/prisma.service';
import { createTestApp, type TestApp } from './create-test-app';

/**
 * What a scan does with tags, through the calls the CLI makes
 * (docs/prd/tags/01-model-and-guard.md §6): right ones are stored, wrong ones
 * skipped and named, and nothing a person decided is ever changed.
 */
describe('Tags in scans (e2e)', () => {
  let ctx: TestApp;
  let prisma: PrismaService;
  let shop: string;
  let notebook: string;
  let run: string;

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
  });
  afterAll(() => ctx.close());

  const source = async (name: string) =>
    (
      await prisma.source.create({
        data: {
          name: `${name} ${randomUUID()}`,
          type: 'CUSTOM',
          config: { type: 'CUSTOM', sampling: { strategy: 'ALL' } },
        },
      })
    ).id;
  const start = async (sourceId: string) =>
    (
      await prisma.runner.create({
        data: { sourceId, status: 'RUNNING', triggerType: 'MANUAL' },
      })
    ).id;
  beforeEach(async () => {
    shop = await source('Shop');
    notebook = await source('Notebook');
    run = await start(shop);
  });
  afterEach(async () => {
    await prisma.source.deleteMany({ where: { id: { in: [shop, notebook] } } });
  });

  const DEPARTMENT = {
    value: {
      kind: 'choice',
      options: [
        { key: 'finance', label: 'Finance' },
        { key: 'sales', label: 'Sales' },
      ],
    },
    applies_to: ['asset', 'column'],
    report_finding: false,
  };
  const createTag = async (
    pipeline: Record<string, unknown> = {},
  ): Promise<{ id: string; key: string }> => {
    const key = `tag_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
    const { body } = await http()
      .post('/custom-detectors')
      .send({
        name: key,
        key,
        pipelineSchema: { type: 'TAG', label: key, ...pipeline },
      })
      .expect(201);
    return body;
  };

  interface Said {
    key: string;
    value: unknown;
    column?: string;
  }
  /** One asset as the CLI sends it, with the findings of tags that report one. */
  const ingest = async (
    name: string,
    said: Said[] | null,
    { complete = true, findings = [] as { key: string; value: string }[] } = {},
  ) => {
    const { body } = await http()
      .post(`/sources/${shop}/assets/bulk`)
      .send({
        runnerId: run,
        finalizeRun: false,
        assets: [
          {
            hash: `hash-${name}`,
            checksum: randomUUID(),
            name,
            external_url: `https://shop.example/${name}`,
            links: [],
            asset_type: 'TABLE',
            created_at: '2027-01-02T10:00:00Z',
            updated_at: '2027-01-02T10:00:00Z',
            source_id: shop,
            runner_id: run,
            metadata: { columns: ['email'] },
            findings: findings.map(({ key, value }) => ({
              finding_type: `tag:${key}`,
              category: 'CLASSIFICATION',
              severity: 'medium',
              confidence: 1,
              matched_content: value,
              detector_type: 'CUSTOM',
              custom_detector_key: key,
            })),
            ...(said
              ? { asserted_tags: said, asserted_tags_complete: complete }
              : {}),
          },
        ],
      })
      .expect(201);
    const { id } = await prisma.asset.findFirstOrThrow({
      where: { sourceId: shop, name },
    });
    return { id, problems: body.tagProblems };
  };
  const values = async (assetId: string) =>
    (
      await prisma.tagAssignment.findMany({
        where: { assetId },
        orderBy: [{ origin: 'asc' }, { columnName: 'asc' }],
      })
    ).map((row) => [
      row.origin,
      row.columnName,
      row.state === 'SET' ? row.value : 'removed',
      row.effective,
    ]);
  const findings = async (assetId: string) =>
    (
      await prisma.finding.findMany({
        where: { assetId },
        orderBy: { matchedContent: 'asc' },
      })
    ).map((finding) => [finding.matchedContent, finding.status]);

  it('stores what was said, changes it, and takes back what is not said again', async () => {
    const tag = await createTag(DEPARTMENT);
    const { id, problems } = await ingest('orders', [
      { key: tag.key, value: 'Finance' },
      { key: tag.key, value: 'sales', column: 'email' },
    ]);
    expect(problems).toEqual([]);
    expect(await values(id)).toEqual([
      ['SCAN', 'email', 'sales', true],
      ['SCAN', null, 'finance', true],
    ]);

    await ingest('orders', [{ key: tag.key, value: 'sales' }]);
    expect(await values(id)).toEqual([['SCAN', null, 'sales', true]]);

    // A notebook that failed on the asset said nothing about it.
    await ingest('orders', [], { complete: false });
    await ingest('orders', null);
    expect(await values(id)).toHaveLength(1);
    await ingest('orders', []);
    expect(await values(id)).toEqual([]);
  });

  it('checks again, whatever the CLI let through', async () => {
    const tag = await createTag(DEPARTMENT);
    const hold = await createTag({
      value: { kind: 'label' },
      assignable_by: 'stewards',
    });
    const { id, problems } = await ingest('orders', [
      { key: tag.key, value: 'Finanz' },
      { key: tag.key.slice(0, -1), value: 'sales' },
      { key: tag.key, value: 'sales', column: 'e_mail' },
      { key: hold.key, value: true },
    ]);
    expect(
      problems.map((problem: { reason: string }) => problem.reason),
    ).toEqual(['value', 'unknown', 'column', 'stewards']);
    expect(problems[1]).toMatchObject({ hint: tag.key });
    expect(await values(id)).toEqual([]);
  });

  it('keeps no finding of a value it refused, whatever the CLI sent', async () => {
    const tag = await createTag({ ...DEPARTMENT, report_finding: true });
    const wrong = [{ key: tag.key, value: 'Finanz' }];
    const { id } = await ingest('orders', wrong, { findings: wrong });
    expect(await findings(id)).toEqual([]);
  });

  it('never changes what a person set or removed', async () => {
    const tag = await createTag();
    const said = [{ key: tag.key, value: 'sales' }];
    const report = { findings: said };
    const { id } = await ingest('orders', said, report);
    expect(await findings(id)).toEqual([['sales', 'OPEN']]);
    const target = { type: 'asset', assetId: id };

    await http()
      .put(`/tags/${tag.id}/assignments`)
      .send({ target, value: 'finance' })
      .expect(200);
    const second = await ingest('orders', said, report);
    expect(second.problems).toMatchObject([{ reason: 'person_set', count: 1 }]);
    expect(await values(id)).toEqual([
      ['PERSON', null, 'finance', true],
      ['SCAN', null, 'sales', false],
    ]);

    await http()
      .delete(`/tags/${tag.id}/assignments`)
      .query(target)
      .expect(204);
    expect(await findings(id)).toEqual([['sales', 'RESOLVED']]);
    const third = await ingest('orders', said, report);
    expect(third.problems).toMatchObject([{ reason: 'person_removed' }]);
    expect(await findings(id)).toEqual([['sales', 'RESOLVED']]);
    expect(await values(id)).toEqual([
      ['PERSON', null, 'removed', true],
      ['SCAN', null, 'sales', false],
    ]);

    await http()
      .post(`/tags/${tag.id}/assignments/allow-scan`)
      .send(target)
      .expect(204);
    expect(await findings(id)).toEqual([['sales', 'OPEN']]);
    expect(await values(id)).toEqual([['SCAN', null, 'sales', true]]);
  });

  it('keeps the values of a tag that is switched off, though nobody can say it', async () => {
    const tag = await createTag(DEPARTMENT);
    const { id } = await ingest('orders', [{ key: tag.key, value: 'sales' }]);
    await http()
      .patch(`/custom-detectors/${tag.id}`)
      .send({ isActive: false })
      .expect(200);
    const { problems } = await ingest('orders', [
      { key: tag.key, value: 'finance' },
    ]);
    expect(problems).toMatchObject([{ reason: 'off', tag: tag.key }]);
    expect(await values(id)).toEqual([['SCAN', null, 'sales', true]]);
  });

  it('removes a tag whose finding is marked as a false positive, and brings it back', async () => {
    const tag = await createTag();
    const said = [{ key: tag.key, value: 'sales' }];
    const { id } = await ingest('orders', said, { findings: said });
    const finding = await prisma.finding.findFirstOrThrow({
      where: { assetId: id },
    });
    const mark = (status: string) =>
      http().patch(`/findings/${finding.id}`).send({ status }).expect(200);

    await mark('FALSE_POSITIVE');
    expect(await values(id)).toEqual([
      ['PERSON', null, 'removed', true],
      ['SCAN', null, 'sales', false],
    ]);
    await mark('OPEN');
    expect(await values(id)).toEqual([['SCAN', null, 'sales', true]]);
  });

  describe('ctx.tag() on assets of other sources', () => {
    let notebookRun: string;
    beforeEach(async () => {
      notebookRun = await start(notebook);
    });
    const send = async (
      tags: Record<string, unknown>[],
      runner = notebookRun,
    ) =>
      (
        await http()
          .post(`/runners/${runner}/augmentations/tags`)
          .send({ tags })
          .expect(200)
      ).body;

    it('saves the right ones of a call, and names the others', async () => {
      const tag = await createTag({ ...DEPARTMENT, report_finding: true });
      const { id } = await ingest('orders', null);
      const answer = await send([
        { assetId: id, key: tag.key, value: 'sales', column: 'email' },
        { assetId: id, key: 'nope', value: 1 },
        {
          assetId: id,
          key: tag.key,
          value: ['finance', 'sales'],
          several: true,
        },
        { assetId: id, key: tag.key, value: 'finance', severity: 'LOW' },
        { assetId: randomUUID(), key: tag.key, value: 'sales' },
        { assetId: 'orders', key: tag.key, value: 'sales' },
      ]);
      expect(answer).toMatchObject({ written: 3, skipped: 3 });
      expect(answer.problems).toMatchObject([
        { reason: 'missing_asset', count: 2 },
        { reason: 'unknown', tag: 'nope', names: ['orders'] },
        { reason: 'several', tag: tag.key },
      ]);
      expect(await values(id)).toEqual([
        ['SCAN', 'email', 'sales', true],
        ['SCAN', null, 'finance', true],
      ]);
      // Columns do not have findings.
      const [finding, ...more] = await prisma.finding.findMany({
        where: { assetId: id },
      });
      expect(more).toEqual([]);
      expect(finding).toMatchObject({
        matchedContent: 'finance',
        severity: 'LOW',
        assertedBySourceId: notebook,
        sourceId: shop,
      });
    });

    it('stores any text as Python wrote it', async () => {
      const tag = await createTag();
      const { id } = await ingest('orders', null);
      await send([{ assetId: id, key: tag.key, value: true, text: 'True' }]);
      expect(await values(id)).toEqual([['SCAN', null, 'True', true]]);
    });

    it('sends assets of its own source back to Asset(tags=...)', async () => {
      const tag = await createTag(DEPARTMENT);
      const { id } = await ingest('orders', null);
      const answer = await send(
        [{ assetId: id, key: tag.key, value: 'finance' }],
        run,
      );
      expect(answer).toMatchObject({
        written: 0,
        problems: [{ reason: 'own_asset', names: ['orders'] }],
      });
    });

    it('takes back what the next complete scan does not say, and only its own', async () => {
      const tag = await createTag(DEPARTMENT);
      const own = [{ key: tag.key, value: 'sales', column: 'email' }];
      const { id } = await ingest('orders', own);
      const { id: kept } = await ingest('invoices', null);
      await send([
        { assetId: id, key: tag.key, value: 'finance' },
        { assetId: kept, key: tag.key, value: 'finance' },
      ]);

      await prisma.runner.update({
        where: { id: notebookRun },
        data: { status: 'COMPLETED' },
      });
      notebookRun = await start(notebook);
      await send([{ assetId: kept, key: tag.key, value: 'finance' }]);
      const { body } = await http()
        .post(`/runners/${notebookRun}/augmentations/finish`)
        .expect(200);
      expect(body.retiredTags).toBe(1);
      expect(await values(id)).toEqual([['SCAN', 'email', 'sales', true]]);
      expect(await values(kept)).toEqual([['SCAN', null, 'finance', true]]);
    });

    it("lets the asset's own source count before another one", async () => {
      const tag = await createTag(DEPARTMENT);
      const { id } = await ingest('orders', null);
      await send([{ assetId: id, key: tag.key, value: 'finance' }]);
      await ingest('orders', [{ key: tag.key, value: 'sales' }]);
      const counts = (await values(id)).filter((row) => row[3]);
      expect(counts).toEqual([['SCAN', null, 'sales', true]]);
    });
  });

  it('keeps the problems with the run, in words and without secrets', async () => {
    const finalize = (tagProblems: unknown) =>
      http()
        .post(`/sources/${shop}/assets/finalize`)
        .send({ runnerId: run, seenHashes: [], tagProblems })
        .expect(201);
    await finalize([
      {
        reason: 'value',
        tag: 'note',
        needs: 'a number',
        got: ['"postgres://app:hunter2@db/shop"'],
        count: 1,
        names: ['orders'],
      },
      { reason: 'invented', count: 1 },
    ]);
    const { tagProblems } = await prisma.runner.findUniqueOrThrow({
      where: { id: run },
    });
    expect(tagProblems).toMatchObject([
      { reason: 'value', tag: 'note', count: 1 },
    ]);
    expect(JSON.stringify(tagProblems)).toContain(
      'Tag \\"note\\" needs a number',
    );
    expect(JSON.stringify(tagProblems)).not.toContain('hunter2');
  });

  it('survives many scans that tag the same assets at the same moment', async () => {
    const tags = await Promise.all([1, 2, 3].map(() => createTag(DEPARTMENT)));
    const assets = await Promise.all(
      ['a', 'b', 'c', 'd'].map((name) => ingest(name, null)),
    );
    const sources = await Promise.all([1, 2, 3, 4].map((n) => source(`N${n}`)));
    const runs = await Promise.all(sources.map(start));
    const answers = await Promise.all(
      runs.map((runner, at) => {
        const said = assets.flatMap(({ id }) =>
          tags.map((tag) => ({ assetId: id, key: tag.key, value: 'sales' })),
        );
        // Each in another order, as locks taken row by row would meet.
        return http()
          .post(`/runners/${runner}/augmentations/tags`)
          .send({ tags: [...said.slice(at * 3), ...said.slice(0, at * 3)] });
      }),
    );
    expect(answers.map((answer) => answer.status)).toEqual([
      200, 200, 200, 200,
    ]);
    const effective = await prisma.tagAssignment.count({
      where: { tagId: { in: tags.map((tag) => tag.id) }, effective: true },
    });
    expect(effective).toBe(12);
    await prisma.source.deleteMany({ where: { id: { in: sources } } });
  });
});
