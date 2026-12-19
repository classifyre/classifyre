import {
  applyAiOrder,
  rankInputSuggestions,
  wordsOf,
  type SuggestionCandidate,
} from './suggest-inputs';

const table = (
  assetId: string,
  name: string,
  columns: string[] = ['id'],
): SuggestionCandidate => ({
  assetId,
  table: name,
  sqlName: `shop.public.${name}`,
  columns: columns.map((c) => ({ name: c })),
});

const orders = table('orders', 'orders', ['id', 'customer_id', 'amount']);
const customers = table('customers', 'customers', ['id', 'email']);
const payments = table('payments', 'payments', ['id', 'order_id', 'amount']);
const weather = table('weather', 'weather', ['day', 'degrees']);
const all = [weather, payments, customers, orders];

const rank = (over: Partial<Parameters<typeof rankInputSuggestions>[0]>) =>
  rankInputSuggestions({
    text: '',
    candidates: all,
    searchHits: [],
    relations: [],
    lineage: [],
    picked: [],
    ...over,
  });
const ids = (list: { assetId: string }[]) => list.map((s) => s.assetId);

describe('wordsOf', () => {
  it('splits names, drops filler and reads plurals as one', () => {
    expect(wordsOf('All the orderItems for our Categories')).toEqual([
      'order',
      'item',
      'category',
    ]);
  });
});

describe('rankInputSuggestions', () => {
  it('finds tables by the words of the name and description', () => {
    const result = rank({ text: 'Revenue per customer' });
    expect(result[0].assetId).toBe('customers');
    expect(result[0].reasons[0]).toEqual({
      kind: 'words',
      terms: ['customer'],
    });
  });

  it('puts a foreign key to a chosen table above words alone', () => {
    const result = rank({
      text: 'weather',
      picked: ['orders'],
      relations: [
        {
          fromAssetId: 'orders',
          fromColumn: 'customer_id',
          toAssetId: 'customers',
          toColumn: 'id',
        },
      ],
    });
    expect(ids(result)).toEqual(['customers', 'payments', 'weather']);
    expect(result[0].reasons).toEqual([
      {
        kind: 'foreign_key',
        via: 'shop.public.orders',
        terms: ['customer_id'],
      },
    ]);
  });

  it('adds reasons up', () => {
    const [first] = rank({
      text: 'customer list',
      searchHits: ['customers'],
      picked: ['orders'],
      lineage: [{ fromId: 'customers', toId: 'orders' }],
    });
    expect(first.assetId).toBe('customers');
    expect(first.reasons.map((r) => r.kind)).toEqual([
      'words',
      'search',
      'lineage',
      'key_column',
    ]);
  });

  it('never suggests what is already chosen', () => {
    const result = rank({ text: 'orders', picked: ['orders'] });
    expect(ids(result)).not.toContain('orders');
  });

  it('drops search hits and links to tables the person cannot see', () => {
    const result = rank({
      searchHits: ['secret', 'weather'],
      picked: ['orders'],
      relations: [{ fromAssetId: 'orders', toAssetId: 'secret' }],
      lineage: [{ fromId: 'secret', toId: 'orders' }],
    });
    expect(ids(result)).not.toContain('secret');
    expect(JSON.stringify(result)).not.toContain('secret');
  });

  it('works from the chosen tables when nothing is written yet', () => {
    expect(ids(rank({ picked: ['orders'] }))).toEqual([
      'customers',
      'payments',
    ]);
  });

  it('brings in what hangs on the best matches before anything is chosen', () => {
    const result = rank({ text: 'orders' });
    expect(result[0].assetId).toBe('orders');
    expect(ids(result)).toContain('customers');
  });

  it('is empty without words, hits or choices', () => {
    expect(rank({ text: 'the data for our product' })).toEqual([]);
  });

  it('keeps ties in the order of their names', () => {
    const result = rank({ text: 'amount' });
    expect(ids(result).slice(0, 2)).toEqual(['orders', 'payments']);
    expect(rank({ text: 'amount', candidates: [...all].reverse() })).toEqual(
      result,
    );
  });

  it('stops at the limit', () => {
    expect(rank({ picked: ['orders'], limit: 1 })).toHaveLength(1);
  });
});

describe('applyAiOrder', () => {
  const suggestions = [{ assetId: 'a' }, { assetId: 'b' }, { assetId: 'c' }];

  it('sorts and explains, and keeps what the model left out', () => {
    expect(
      applyAiOrder(suggestions, [{ assetId: 'c', note: ' fits ' }]),
    ).toEqual([
      { assetId: 'c', note: 'fits' },
      { assetId: 'a', note: null },
      { assetId: 'b', note: null },
    ]);
  });

  it('ignores tables it made up and repeats', () => {
    const picks = [
      { assetId: 'x', note: 'made up' },
      { assetId: 'b', note: '' },
      { assetId: 'b', note: 'again' },
    ];
    expect(ids(applyAiOrder(suggestions, picks))).toEqual(['b', 'a', 'c']);
  });
});
