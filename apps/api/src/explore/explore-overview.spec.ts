import {
  CARDS,
  chooseGroups,
  overviewKey,
  parseOverviewKey,
  resolveLevel,
  shownEdges,
  type LevelGroup,
  type OverviewNode,
} from './explore-overview';

const group = (
  sourceId: string,
  schema: string | null,
  total: number,
): LevelGroup => ({
  sourceId,
  sourceName: sourceId.toUpperCase(),
  sourceType: 'POSTGRESQL',
  schema,
  total,
  connected: 0,
  findings: 0,
});

const node = (key: string, over: Partial<OverviewNode> = {}): OverviewNode => ({
  key,
  kind: 'schema',
  label: key,
  sourceId: 's1',
  sourceName: 'S1',
  schema: null,
  assetId: null,
  assetType: null,
  total: 1,
  connected: 0,
  findings: 0,
  upstream: 0,
  downstream: 0,
  outside: false,
  ...over,
});

describe('overview keys', () => {
  it('round-trips each kind of place', () => {
    const keys = [
      overviewKey.source('s1'),
      overviewKey.schema('s1', 'raw/01'),
      overviewKey.schema('s1', null),
      overviewKey.asset('a1'),
    ];
    expect(keys).toEqual(['s:s1', 'g:s1/raw/01', 'g:s1/', 'a:a1']);
    expect(keys.map(parseOverviewKey)).toEqual([
      { kind: 'source', sourceId: 's1', schema: null, assetId: null },
      { kind: 'schema', sourceId: 's1', schema: 'raw/01', assetId: null },
      { kind: 'schema', sourceId: 's1', schema: null, assetId: null },
      { kind: 'asset', sourceId: null, schema: null, assetId: 'a1' },
    ]);
  });

  it('is null for anything that is not a key', () => {
    for (const key of ['', 's:', 'g:', 'g:/x', 'x:1', 'nonsense']) {
      expect(parseOverviewKey(key)).toBeNull();
    }
  });
});

describe('resolveLevel', () => {
  it('starts at the sources, and goes to schemas, then assets', () => {
    const groups = [
      group('s1', 'a', 100),
      group('s1', 'b', 100),
      group('s2', 'c', 100),
    ];
    expect(resolveLevel(null, groups)).toMatchObject({
      at: null,
      shows: 'source',
      trail: [],
    });
    expect(resolveLevel('s:s1', groups)).toMatchObject({
      at: 's:s1',
      shows: 'schema',
      trail: [{ key: 's:s1', kind: 'source', label: 'S1' }],
    });
    expect(resolveLevel('g:s1/a', groups)).toMatchObject({
      at: 'g:s1/a',
      shows: 'asset',
      sourceId: 's1',
      schema: 'a',
      trail: [
        { key: 's:s1', kind: 'source', label: 'S1' },
        { key: 'g:s1/a', kind: 'schema', label: 'a' },
      ],
    });
  });

  it('skips a level with one choice', () => {
    // One source: straight to its schemas.
    expect(
      resolveLevel(null, [group('s1', 'a', 100), group('s1', 'b', 100)]),
    ).toMatchObject({ at: 's:s1', shows: 'schema' });
    // One schema, or none: straight to the assets, and "no schema" is no step.
    const files = [group('s1', null, 5000), group('s2', 'c', 100)];
    for (const at of ['s:s1', 'g:s1/']) {
      expect(resolveLevel(at, files)).toMatchObject({
        shows: 'asset',
        sourceId: 's1',
        trail: [{ key: 's:s1', kind: 'source', label: 'S1' }],
      });
    }
  });

  it('shows the assets at once where they fit one screen', () => {
    const groups = [group('s1', 'a', 20), group('s1', 'b', 20)];
    expect(
      resolveLevel('s:s1', [...groups, group('s2', 'c', 1)]),
    ).toMatchObject({ shows: 'asset', sourceId: 's1', schema: undefined });
    // Everything, across sources.
    expect(
      resolveLevel(null, [group('s1', 'a', 20), group('s2', 'b', 20)]),
    ).toMatchObject({ at: null, shows: 'asset', sourceId: null });
    expect(
      resolveLevel(null, [group('s1', 'a', 20), group('s2', 'b', 21)]),
    ).toMatchObject({ shows: 'source' });
  });

  it('keeps a place the filter no longer matches, named', () => {
    const level = resolveLevel(
      'g:s9/old',
      [group('s1', 'a', 100)],
      new Map([['s9', 'Archive']]),
    );
    expect(level).toMatchObject({ at: 'g:s9/old', shows: 'asset' });
    expect(level.trail.map((step) => step.label)).toEqual(['Archive', 'old']);
  });

  it('starts over for an address that names no place', () => {
    const groups = [group('s1', 'a', 100), group('s2', 'b', 100)];
    for (const at of ['a:x', 'b:old/bucket/a', 'nonsense']) {
      expect(resolveLevel(at, groups)).toMatchObject({ at: null });
    }
  });
});

describe('chooseGroups', () => {
  it('gives every group a card while they fit', () => {
    const nodes = Array.from({ length: 60 }, (_, i) => node(`g:s1/${i}`));
    expect(chooseGroups(nodes)).toEqual({ cards: nodes, rest: [] });
  });

  it('keeps the most connected beyond that, and hands back the rest', () => {
    const nodes = Array.from({ length: 61 }, (_, i) =>
      node(`g:s1/${i}`, { connected: i === 60 ? 5 : 0, total: 61 - i }),
    );
    const { cards, rest } = chooseGroups(nodes);
    expect(cards).toHaveLength(CARDS);
    expect(rest).toHaveLength(21);
    expect(cards[0].key).toBe('g:s1/60');
    expect(cards[1].key).toBe('g:s1/0');
  });
});

describe('shownEdges', () => {
  const places = (n: number) =>
    Array.from({ length: n }, (_, i) =>
      node(`s:o${i}`, { kind: 'source', outside: true }),
    );

  it('drops what does not touch the level, or has no card', () => {
    const { edges, nodes } = shownEdges(
      [node('g:s1/a'), ...places(2)],
      [
        { from: 's:o0', to: 'g:s1/a', count: 2 },
        { from: 's:o0', to: 's:o1', count: 9 },
        { from: 'g:s1/a', to: 'g:s1/unshown', count: 1 },
        { from: 'g:s1/a', to: 'g:s1/a', count: 1 },
      ],
    );
    expect(edges).toEqual([{ from: 's:o0', to: 'g:s1/a', count: 2 }]);
    // A place nothing on the level touches has no card either.
    expect(nodes.map((n) => n.key)).toEqual(['g:s1/a', 's:o0']);
  });

  it('sums the places beyond twelve into one card', () => {
    const { nodes, edges } = shownEdges(
      [node('g:s1/a'), ...places(14)],
      places(14).map((p, i) => ({ from: p.key, to: 'g:s1/a', count: i + 1 })),
    );
    const outside = nodes.filter((n) => n.outside);
    expect(outside).toHaveLength(12);
    // The least linked three: 1 + 2 + 3 links.
    expect(outside.at(-1)).toMatchObject({
      key: 'o:',
      kind: 'places',
      total: 3,
    });
    expect(edges.find((e) => e.from === 'o:')).toEqual({
      from: 'o:',
      to: 'g:s1/a',
      count: 6,
    });
    expect(edges.reduce((sum, e) => sum + e.count, 0)).toBe(105);
  });
});
