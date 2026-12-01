import {
  keepFileColumns,
  preserveDiscoveryMetadata,
  stableMetadataEqual,
} from './keep-file-columns';

describe('keepFileColumns / preserveDiscoveryMetadata', () => {
  const columns = [{ name: 'email', type: 'VARCHAR' }];
  const stored = { object_key: 'a/b.csv', size_bytes: 3, columns };

  it('keeps the columns when discovery sends the unchanged file without them', () => {
    expect(
      keepFileColumns({ object_key: 'a/b.csv', size_bytes: 3 }, stored),
    ).toEqual(stored);
  });

  it('takes the columns a scan sends', () => {
    const next = { object_key: 'a/b.csv', columns: [{ name: 'id', type: '' }] };
    expect(keepFileColumns(next, stored)).toBe(next);
  });

  it('adds nothing to another file, a database table, or a first sighting', () => {
    const other = { object_key: 'a/c.csv' };
    expect(keepFileColumns(other, stored)).toBe(other);
    const table = { table_name: 'orders' };
    expect(keepFileColumns(table, { table_name: 'orders', columns })).toBe(
      table,
    );
    expect(keepFileColumns(other, undefined)).toBe(other);
  });

  it('preserves stored permissions when a discovery stub omits them', () => {
    const prior = {
      drive_name: 'Finance',
      item_path: '/report.pdf',
      permissions: [{ email: 'alice@example.com', role: 'reader' }],
    };
    const stub = { drive_name: 'Finance', item_path: '/report.pdf' };
    expect(preserveDiscoveryMetadata(stub, prior)).toEqual(prior);
  });

  it('compares metadata structurally independent of key order', () => {
    expect(
      stableMetadataEqual(
        { b: 2, a: { y: 1, x: [1, 2] } },
        { a: { x: [1, 2], y: 1 }, b: 2 },
      ),
    ).toBe(true);
    expect(stableMetadataEqual({ a: 1 }, { a: 2 })).toBe(false);
  });
});
