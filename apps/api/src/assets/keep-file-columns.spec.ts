import {
  preserveDiscoveryMetadata,
  shouldPreserveSourcePermissions,
  stableMetadataEqual,
} from './keep-file-columns';

describe('preserveDiscoveryMetadata', () => {
  const columns = [{ name: 'email', type: 'VARCHAR' }];
  const stored = { object_key: 'a/b.csv', size_bytes: 3, columns };

  it('keeps columns when discovery sends the unchanged file without them', () => {
    expect(
      preserveDiscoveryMetadata(
        { object_key: 'a/b.csv', size_bytes: 3 },
        stored,
      ),
    ).toEqual(stored);
  });

  it('takes the columns a scan sends', () => {
    const next = { object_key: 'a/b.csv', columns: [{ name: 'id', type: '' }] };
    expect(preserveDiscoveryMetadata(next, stored)).toBe(next);
  });

  it('adds nothing to another file, a database table, or a first sighting', () => {
    const other = { object_key: 'a/c.csv' };
    expect(preserveDiscoveryMetadata(other, stored)).toBe(other);
    const table = { table_name: 'orders' };
    expect(
      preserveDiscoveryMetadata(table, { table_name: 'orders', columns }),
    ).toBe(table);
    expect(preserveDiscoveryMetadata(other, undefined)).toBe(other);
  });

  it('preserves Phase-2-only metadata fields and drops removed non-Phase-2 custom fields', () => {
    const prior = {
      object_key: 'a/report.pdf',
      drive_name: 'Finance',
      size_bytes: 10,
      columns,
      row_count: 500,
      page_count: 12,
      author: 'Ann',
      exported_as: 'application/pdf',
      augmentation: { owner: 'sales' },
      permissions: [{ grantee: 'bob@corp', role: 'reader' }],
      removed_notebook_field: 'stale',
    };
    const stub = {
      object_key: 'a/report.pdf',
      drive_name: 'Finance',
      size_bytes: 10,
    };

    const merged = preserveDiscoveryMetadata(stub, prior, {
      preservePermissions: true,
    }) as Record<string, unknown>;

    expect(merged).toEqual({
      object_key: 'a/report.pdf',
      drive_name: 'Finance',
      size_bytes: 10,
      columns,
      row_count: 500,
      page_count: 12,
      author: 'Ann',
      exported_as: 'application/pdf',
      augmentation: { owner: 'sales' },
      permissions: [{ grantee: 'bob@corp', role: 'reader' }],
    });
    expect(merged).not.toHaveProperty('removed_notebook_field');
  });

  it('drops stored permissions when preservePermissions is false', () => {
    const prior = {
      drive_name: 'Finance',
      item_path: '/report.pdf',
      permissions: [{ email: 'alice@example.com', role: 'reader' }],
      page_count: 4,
    };
    const stub = { drive_name: 'Finance', item_path: '/report.pdf' };

    const merged = preserveDiscoveryMetadata(stub, prior, {
      preservePermissions: false,
    }) as Record<string, unknown>;

    expect(merged).toEqual({
      drive_name: 'Finance',
      item_path: '/report.pdf',
      page_count: 4,
    });
    expect(merged).not.toHaveProperty('permissions');
  });

  it('computes shouldPreserveSourcePermissions from Google/M365 config toggles', () => {
    expect(
      shouldPreserveSourcePermissions('GOOGLE_WORKSPACE', {
        optional: { scope: { include_permissions: true } },
      }),
    ).toBe(true);
    expect(
      shouldPreserveSourcePermissions('GOOGLE_WORKSPACE', {
        optional: { scope: { include_permissions: false } },
      }),
    ).toBe(false);
    expect(shouldPreserveSourcePermissions('GOOGLE_WORKSPACE', {})).toBe(false);
    expect(
      shouldPreserveSourcePermissions('MICROSOFT_365', {
        optional: { extraction: { include_permissions: true } },
      }),
    ).toBe(true);
    expect(shouldPreserveSourcePermissions('MICROSOFT_365', {})).toBe(false);
    expect(shouldPreserveSourcePermissions('LOCAL_FOLDER', {})).toBe(true);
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
