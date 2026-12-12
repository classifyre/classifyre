import type { IamConfig } from './iam-config';
import { MembershipService } from './membership.service';

const config = {
  adminUrl: 'http://iam/admin/realms/classifyre',
  internalRealmUrl: 'http://iam/realms/classifyre',
  apiClientId: 'classifyre-api',
  apiClientSecret: 's',
} as IamConfig;

describe('MembershipService cache', () => {
  let now: number;
  let down: boolean;
  let userLookups: number;

  const fetchImpl = ((url: string) => {
    if (url.endsWith('/token')) {
      return Promise.resolve(
        Response.json({ access_token: 't', expires_in: 3600 }),
      );
    }
    if (down) return Promise.resolve(new Response('', { status: 503 }));
    if (url.endsWith('/federated-identity')) {
      return Promise.resolve(Response.json([{ identityProvider: 'entra' }]));
    }
    if (url.includes('/users/')) {
      userLookups += 1;
      return Promise.resolve(
        Response.json({ enabled: true, firstName: 'Ada', lastName: 'K' }),
      );
    }
    return Promise.resolve(
      Response.json([{ id: 'o1', alias: 'acme', name: 'Acme' }]),
    );
  }) as typeof fetch;

  beforeEach(() => {
    now = 1_000_000;
    down = false;
    userLookups = 0;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
  });
  afterEach(() => jest.restoreAllMocks());

  it('looks a person up once for many requests at the same moment', async () => {
    const membership = new MembershipService(config, fetchImpl);
    const answers = await Promise.all(
      Array.from({ length: 20 }, () => membership.membership('u1')),
    );
    expect(userLookups).toBe(1);
    expect(answers[19].displayName).toBe('Ada K');
  });

  it('serves the last answer while the identity server is briefly down, then refuses', async () => {
    const membership = new MembershipService(config, fetchImpl);
    await membership.membership('u1');
    down = true;

    now += 5 * 60_000; // past the one-minute cache, within the grace period
    await expect(membership.membership('u1')).resolves.toMatchObject({
      enabled: true,
    });

    now += 20 * 60_000; // past the grace period: stale access is not trusted
    await expect(membership.membership('u1')).rejects.toThrow(/failed/);
  });
});

describe('MembershipService service token', () => {
  // After an identity server upgrade the realm setup can change what the API's
  // token must carry (Keycloak 26.8.2 added the kc-admin-api scope) while the
  // API still holds a token issued before. A refused token must not be reused
  // until it expires.
  it('signs in again once the identity server refuses its token', async () => {
    const issued: string[] = [];
    const fetchImpl = ((url: string, init?: RequestInit) => {
      if (url.endsWith('/token')) {
        const value = issued.length === 0 ? 'before-setup' : 'after-setup';
        issued.push(value);
        return Promise.resolve(
          Response.json({ access_token: value, expires_in: 300 }),
        );
      }
      const auth = new Headers(init?.headers).get('Authorization');
      if (auth !== 'Bearer after-setup') {
        return Promise.resolve(new Response('', { status: 401 }));
      }
      return Promise.resolve(
        Response.json([{ id: 'o1', alias: 'acme', name: 'Acme' }]),
      );
    }) as typeof fetch;
    const membership = new MembershipService(config, fetchImpl);

    await expect(membership.organizations()).rejects.toThrow(/401/);
    await expect(membership.organizations()).resolves.toEqual([
      { id: 'o1', alias: 'acme', name: 'Acme' },
    ]);
    expect(issued).toEqual(['before-setup', 'after-setup']);
  });
});
