import { absoluteLink, qualifiedPath } from './notification-links';

describe('qualifiedPath', () => {
  it.each([
    ['/scans/r1', 'acme', '/acme/scans/r1'],
    [
      '/findings?source=s1&status=RESOLVED',
      'acme',
      '/acme/findings?source=s1&status=RESOLVED',
    ],
    // A page that has the same name as the workspace.
    ['/data-products/p1', 'data-products', '/data-products/data-products/p1'],
    ['/data-products/assets/a1', 'data-products', '/data-products/assets/a1'],
    ['/acme/scans/r1', 'acme', '/acme/scans/r1'],
    ['/investigations/c1', 'acme', '/acme/incidents/c1'],
    ['/cases/c1', 'acme', '/acme/incidents/c1'],
    ['/cases/inquiries/w1', 'acme', '/acme/incidents/watches/w1'],
    ['/acme/investigations', 'acme', '/acme/incidents'],
    ['https://example.com/x', 'acme', null],
    ['javascript:alert(1)', 'acme', null],
    ['//evil.test', 'acme', null],
    ['/\\evil.test', 'acme', null],
    ['/\t/evil.test', 'acme', null],
    ['/scans/r1', undefined, '/scans/r1'],
    [null, 'acme', null],
  ])('%s in %s', (path, slug, expected) => {
    expect(qualifiedPath(path, slug)).toBe(expected);
  });
});

describe('absoluteLink', () => {
  const base = 'https://data.example.com';
  it('leads into the app', () => {
    expect(absoluteLink('/assets/a1?tab=governance', 'acme', base)).toBe(
      'https://data.example.com/acme/assets/a1?tab=governance',
    );
  });
  it.each(['https://evil.test', '//evil.test', '/\\evil.test', 'x', null])(
    'is none for %s',
    (path) => expect(absoluteLink(path, 'acme', base)).toBeNull(),
  );
  it('is none while the app’s address is unknown', () => {
    expect(absoluteLink('/assets/a1', 'acme', null)).toBeNull();
  });
});
