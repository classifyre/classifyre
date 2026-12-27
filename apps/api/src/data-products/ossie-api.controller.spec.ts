import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { ActorContextService } from '../identity/actor-context.service';
import { AuditTrailService } from '../identity/audit-trail.service';
import { OSSIE_MEDIA_TYPE, ossieModelProblems } from '../standards/ossie';
import { OssieApiController, takesModel } from './ossie-api.controller';
import { OssieApiService } from './ossie-api.service';
import type { OssieProduct } from './product-ossie';
import { example, ORDERS } from './product-ossie.fixture';
import { ProductSemanticsService } from './product-semantics.service';

describe('the read-only Ossie API', () => {
  let app: NestFastifyApplication;
  let visible: { id: string; product: OssieProduct }[];
  const record = jest.fn();

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [OssieApiController],
      providers: [
        OssieApiService,
        {
          provide: ProductSemanticsService,
          useValue: {
            allForExport: (slug?: string) =>
              Promise.resolve(
                visible.filter(({ product }) => !slug || product.slug === slug),
              ),
          },
        },
        { provide: AuditTrailService, useValue: { record } },
        {
          provide: ActorContextService,
          useValue: { current: () => ({ ref: 'user:tilo' }) },
        },
      ],
    }).compile();
    const adapter = new FastifyAdapter({ bodyLimit: 20 * 1024 * 1024 });
    adapter
      .getInstance()
      .addContentTypeParser(
        OSSIE_MEDIA_TYPE,
        { parseAs: 'string' },
        (_request, body, done) => done(null, body),
      );
    app = module.createNestApplication<NestFastifyApplication>(adapter);
    await app.init();
    await adapter.getInstance().ready();
  });
  afterAll(() => app.close());
  beforeEach(() => {
    record.mockClear();
    visible = [
      { id: 'p-orders', product: ORDERS },
      { id: 'p-b', product: { ...ORDERS, slug: 'returns' } },
      { id: 'p-a', product: { ...ORDERS, slug: 'finance' } },
    ];
  });

  const get = (url: string, headers: Record<string, string> = {}) =>
    app.inject({ method: 'GET', url, headers });
  const validate = (payload: unknown, type = OSSIE_MEDIA_TYPE) =>
    app.inject({
      method: 'POST',
      url: '/ossie/v1/validate',
      headers: { 'content-type': type },
      payload: typeof payload === 'string' ? payload : JSON.stringify(payload),
    });

  it('says what it supports', async () => {
    expect((await get('/ossie/config')).json()).toEqual({
      api_versions: ['v1'],
      spec_versions: ['0.3.0.dev0'],
      media_types: ['application/vnd.ossie+json'],
      features: ['models', 'validate'],
    });
  });

  it('lists models by name, page by page', async () => {
    const first = (await get('/ossie/v1/models?page_size=2')).json();
    expect(first.models.map(({ name }: any) => name)).toEqual([
      'finance',
      'orders',
    ]);
    const second = (
      await get(
        `/ossie/v1/models?page_size=2&page_token=${first.next_page_token}`,
      )
    ).json();
    expect(second.models.map(({ name }: any) => name)).toEqual(['returns']);
    expect(second.next_page_token).toBeNull();
    const [named] = (await get('/ossie/v1/models?name_contains=ord')).json()
      .models;
    expect(named).toMatchObject({
      name: 'orders',
      version: '0.3.0.dev0',
      left_out: { tables: 0, columns: 0, links: 0, metrics: 0 },
    });
  });

  it.each([
    'page_size=0',
    'page_size=1001',
    'page_size=two',
    'page_token=Li4v',
  ])('refuses %s', async (query) => {
    const answer = await get(`/ossie/v1/models?${query}`);
    expect(answer.statusCode).toBe(400);
    expect(answer.headers['content-type']).toMatch('application/problem+json');
    expect(answer.json()).toMatchObject({ status: 400, title: 'Bad Request' });
  });

  it('serves the document of the export, and puts it on record', async () => {
    const answer = await get('/ossie/v1/models/orders');
    expect(answer.statusCode).toBe(200);
    expect(answer.headers['content-type']).toBe(
      'application/vnd.ossie+json; version="0.3"',
    );
    expect(answer.json()).toEqual(example('orders.semantic_model.yaml'));
    expect(answer.headers.etag).toBe(
      `"${answer.headers['ossie-entity-version'] as string}"`,
    );
    expect(record).toHaveBeenCalledTimes(1);
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        operation: 'ossie.read',
        entityId: 'p-orders',
        entityName: 'orders',
        capability: 'data_product.view',
      }),
    );
  });

  it('answers 304 to who has it, and nothing is recorded for that', async () => {
    const { headers } = await get('/ossie/v1/models/orders');
    record.mockClear();
    const again = await get('/ossie/v1/models/orders', {
      'if-none-match': `"other", W/${headers.etag as string}`,
    });
    expect(again.statusCode).toBe(304);
    expect(again.body).toBe('');
    expect(record).not.toHaveBeenCalled();
  });

  it('has another version for who sees less, without naming what is hidden', async () => {
    const all = await get('/ossie/v1/models/orders');
    const [port] = ORDERS.ports;
    const hidden = port.columns[port.columns.length - 1].name;
    visible = [
      {
        id: 'p-orders',
        product: {
          ...ORDERS,
          sees: (id, column) => id !== port.id || column !== hidden,
        },
      },
    ];
    const less = await get('/ossie/v1/models/orders');
    expect(ossieModelProblems(less.json())).toEqual([]);
    expect(less.headers.etag).not.toBe(all.headers.etag);
    const { models } = (await get('/ossie/v1/models')).json();
    expect(models[0].left_out.columns).toBe(1);
  });

  it('does not know a model of which the caller sees nothing', async () => {
    visible = [{ id: 'p-orders', product: { ...ORDERS, sees: () => false } }];
    expect((await get('/ossie/v1/models/orders')).statusCode).toBe(404);
    expect((await get('/ossie/v1/models')).json().models).toEqual([]);
    expect((await get('/ossie/v1/models/p-orders')).statusCode).toBe(404);
    expect((await get('/ossie/v1/models/a.b')).statusCode).toBe(400);
  });

  it('serves no other line of the specification', async () => {
    const other = await get('/ossie/v1/models/orders', {
      accept: 'application/vnd.ossie+json; version="0.2"',
    });
    expect(other.statusCode).toBe(406);
    expect(takesModel(undefined)).toBe(true);
    expect(takesModel('text/html, */*;q=0.1')).toBe(true);
    expect(takesModel('application/vnd.ossie+json; version=0.3')).toBe(true);
    expect(takesModel('text/html')).toBe(false);
    expect(takesModel('application/vnd.ossie+json;q=0')).toBe(false);
  });

  it.each([
    ['POST', '/ossie/v1/models'],
    ['PUT', '/ossie/v1/models/orders'],
    ['DELETE', '/ossie/v1/models/orders'],
  ] as const)('answers 405 to %s', async (method, url) => {
    const answer = await app.inject({ method, url, payload: {} });
    expect(answer.statusCode).toBe(405);
    expect(answer.headers.allow).toBe('GET, HEAD');
    expect(answer.json()).toMatchObject({
      status: 405,
      title: 'Method Not Allowed',
    });
  });

  it('validates a document and stores nothing', async () => {
    const good = await validate(example('orders.semantic_model.yaml'));
    expect(good.statusCode).toBe(200);
    expect(good.json()).toMatchObject({ valid: true, errors: [] });
    const bad = await validate({ version: '0.3.0.dev0', name: 'x' });
    expect(bad.json().valid).toBe(false);
    expect((await validate({ name: 'x' })).json().valid).toBe(false);
    expect(
      (await validate({ name: 'x' }, 'application/json')).json().valid,
    ).toBe(false);
    const type = 'Application/VND.Ossie+JSON; version="0.3"';
    expect((await validate({ name: 'x' }, type)).statusCode).toBe(200);
  });

  it.each([
    [415, '{"version":0.2}', OSSIE_MEDIA_TYPE],
    [400, '[]', OSSIE_MEDIA_TYPE],
    [400, '{', OSSIE_MEDIA_TYPE],
    [415, '{"version":"0.1.1"}', OSSIE_MEDIA_TYPE],
    [415, 'version: 0.3.0.dev0', 'text/plain'],
    [413, `{"a":"${'x'.repeat(5 * 1024 * 1024)}"}`, OSSIE_MEDIA_TYPE],
  ])('answers %i to a body it cannot take', async (status, body, type) => {
    const answer = await validate(body, type);
    expect(answer.statusCode).toBe(status);
    expect(answer.json()).toMatchObject({ status });
  });
});
