import { InputSuggestionsService } from './input-suggestions.service';

const table = (assetId: string, name: string, over = {}) => ({
  assetId,
  name,
  table: name,
  sqlName: `shop.public.${name}`,
  queryable: true,
  columns: [{ name: 'id' }],
  ...over,
});

function setup(over: { vector?: number[] | null; ai?: jest.Mock } = {}) {
  const catalog = {
    catalog: () =>
      Promise.resolve({
        relations: [],
        sources: [
          {
            name: 'Shop',
            type: 'POSTGRESQL',
            tables: [
              table('a-orders', 'orders'),
              table('a-weather', 'weather'),
              table('a-file', 'orders_scan', { queryable: false }),
              table('a-own', 'orders_product'),
            ],
          },
        ],
      }),
  };
  const prisma = {
    edge: { findMany: jest.fn().mockResolvedValue([]) },
    dataProductOutputPort: {
      findMany: jest.fn().mockResolvedValue([{ backingAssetId: 'a-own' }]),
    },
  };
  const embeddings = {
    semanticAssetIds: jest
      .fn()
      .mockResolvedValue([{ id: 'a-hidden' }, { id: 'a-weather' }]),
    lexicalAssetIds: jest.fn().mockResolvedValue([{ id: 'a-weather' }]),
  };
  const queries = {
    embedIfAvailable: jest
      .fn()
      .mockResolvedValue(over.vector === undefined ? [1] : over.vector),
  };
  const ai = { completeJson: over.ai ?? jest.fn() };
  const service = new InputSuggestionsService(
    prisma as never,
    catalog as never,
    embeddings as never,
    queries as never,
    ai as never,
  );
  return { service, embeddings, ai };
}

const ask = { name: 'Orders', productId: 'p1' };

describe('InputSuggestionsService', () => {
  it('names only tables the person sees and can use, not its own ports', async () => {
    const { service, ai } = setup();
    const result = await service.suggest(ask);
    expect(result.byAi).toBe(false);
    expect(result.suggestions.map((s) => s.assetId)).toEqual([
      'a-orders',
      'a-weather',
    ]);
    expect(result.suggestions[0]).toMatchObject({
      sqlName: 'shop.public.orders',
      sourceName: 'Shop',
      note: null,
    });
    expect(JSON.stringify(result)).not.toContain('a-hidden');
    expect(ai.completeJson).not.toHaveBeenCalled();
  });

  it('searches by words alone when embeddings are off', async () => {
    const { service, embeddings } = setup({ vector: null });
    const { suggestions } = await service.suggest(ask);
    expect(embeddings.semanticAssetIds).not.toHaveBeenCalled();
    expect(suggestions.map((s) => s.assetId)).toContain('a-weather');
  });

  it('still suggests when the search fails', async () => {
    const { service, embeddings } = setup();
    embeddings.lexicalAssetIds.mockRejectedValue(new Error('down'));
    const { suggestions } = await service.suggest(ask);
    expect(suggestions.map((s) => s.assetId)).toEqual(['a-orders']);
  });

  it('lets the AI sort and explain, never add', async () => {
    const { service } = setup({
      ai: jest.fn().mockResolvedValue({
        content: {
          tables: [
            { id: 'a-hidden', note: 'made up' },
            { id: 'a-weather', note: 'Explains demand.' },
          ],
        },
      }),
    });
    const result = await service.suggest({ ...ask, useAi: true });
    expect(result.byAi).toBe(true);
    expect(result.suggestions.map((s) => [s.assetId, s.note])).toEqual([
      ['a-weather', 'Explains demand.'],
      ['a-orders', null],
    ]);
  });

  it('falls back to the plain order when the AI does not answer', async () => {
    const { service } = setup({
      ai: jest.fn().mockRejectedValue(new Error('no provider')),
    });
    const result = await service.suggest({ ...ask, useAi: true });
    expect(result.byAi).toBe(false);
    expect(result.suggestions[0].assetId).toBe('a-orders');
  });
});
