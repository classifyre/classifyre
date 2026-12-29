import { NamespaceRegistryService } from './namespace-registry.service';
import { rememberWorkspace } from '../tenant-databases';
import type { Pool } from 'pg';

describe('NamespaceRegistryService tenant pool eviction', () => {
  const originalDbUrl = process.env.DATABASE_URL;
  const originalTenantKey = process.env.CLASSIFYRE_TENANT_DATABASE_KEY;

  beforeEach(() => {
    process.env.DATABASE_URL =
      process.env.DATABASE_URL ?? 'postgresql://user:pass@127.0.0.1:5432/ctrl';
    process.env.CLASSIFYRE_TENANT_DATABASE_KEY =
      process.env.CLASSIFYRE_TENANT_DATABASE_KEY ?? 'test-tenant-db-key';
    rememberWorkspace('ns_eviction_test_schema', 'tenant-eviction-test');
  });

  afterAll(() => {
    if (originalDbUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalDbUrl;
    if (originalTenantKey === undefined)
      delete process.env.CLASSIFYRE_TENANT_DATABASE_KEY;
    else process.env.CLASSIFYRE_TENANT_DATABASE_KEY = originalTenantKey;
  });

  it('never ends active tenant pools when resident count exceeds the limit, and evicts idle pools', async () => {
    const service = Object.create(
      NamespaceRegistryService.prototype,
    ) as NamespaceRegistryService;
    const pools = new Map<string, Pool>();
    (service as unknown as Record<string, unknown>).tenantPools = pools;
    (service as unknown as Record<string, unknown>).maxResidentTenantPools = 2;

    const makeFakePool = (totalCount: number, waitingCount = 0) => {
      const end = jest.fn().mockResolvedValue(undefined);
      const pool = {
        totalCount,
        waitingCount,
        end,
      } as unknown as Pool;
      return { pool, end };
    };

    const active = makeFakePool(1, 0);
    const idle = makeFakePool(0, 0);
    pools.set('postgres://active', active.pool);
    pools.set('postgres://idle', idle.pool);

    // Calling poolFor with a new schema creates a 3rd pool (> maxResidentTenantPools=2).
    const created = (
      service as unknown as { poolFor: (schema: string) => Pool }
    ).poolFor('ns_eviction_test_schema');

    try {
      expect(active.end).not.toHaveBeenCalled();
      expect(pools.has('postgres://active')).toBe(true);
      expect(idle.end).toHaveBeenCalledTimes(1);
      expect(pools.has('postgres://idle')).toBe(false);
    } finally {
      await created.end().catch(() => undefined);
    }
  });
});
