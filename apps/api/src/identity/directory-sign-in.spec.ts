import type { Socket } from 'socket.io';
import { readIamConfig, type IamConfig } from './iam-config';
import { IdentityService } from './identity.service';
import type { VerifiedClaims } from './jwt-verifier';
import { MembershipService } from './membership.service';
import { SocketAccessService } from './socket-access.service';
import type { Grant, TenancyService } from './tenancy.service';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const MINUTE = 60_000;

const env = {
  IAM_ISSUER_URL: 'https://app/iam/realms/classifyre',
  IAM_INTERNAL_URL: 'http://iam',
  IAM_REALM: 'classifyre',
  IAM_API_CLIENT_ID: 'classifyre-api',
  IAM_API_CLIENT_SECRET: 's',
};

/**
 * Someone removed in their company directory changes nothing in the identity
 * server until they sign in again, which a leaver never does. These tests run
 * the real services against an identity server that behaves as Keycloak
 * 26.8.1 was measured to (development/directory-smoke).
 */
describe('access after someone leaves the company directory', () => {
  let now: number;
  let tenancyRows: Map<string, Date>;
  let claims: VerifiedClaims;
  let iam: {
    user: { enabled: boolean } | null;
    groups: string[];
    links: string[];
    sessions: { id: string; start: number }[];
    /** Alias → its organizations; null: the API may not list them. */
    providers: Record<string, string[]> | null;
    down: boolean;
  };
  /** The company directory. Nothing here reaches `iam` without a sign-in. */
  let directory: { account: { enabled: boolean; groups: string[] } | null };
  let identity: IdentityService;

  const request = () => ({ headers: { authorization: 'Bearer a.b.c' } });
  const app = () => identity.authenticate(request());
  /** What a SQL connection or MCP token gets now: "works", or why not. */
  const delegated = async (kind: 'sql' | 'mcp') => {
    const found = await identity.principalFor('u1', 'ws', { kind, id: 'x' });
    if ('refused' in found) return found.refused;
    expect(found.capabilities.has('workspace.view')).toBe(true);
    return 'works';
  };

  /** Signs in through the directory, which Force sync copies groups from. */
  function signInThroughDirectory(sid: string) {
    if (!directory.account?.enabled) {
      throw new Error('The directory refused the sign-in');
    }
    iam.groups = [...directory.account.groups];
    signIn(sid, 'entra');
  }

  /** A sign-in as the identity server reports it: a session and its token. */
  function signIn(sid: string, provider?: string) {
    iam.sessions.push({ id: sid, start: now });
    claims = {
      sub: 'u1',
      iss: env.IAM_ISSUER_URL,
      exp: 0,
      organization: ['acme'],
      sid,
      auth_time: Math.floor(now / 1000),
      ...(provider ? { identity_provider: provider } : {}),
    };
  }

  /**
   * The app first: opening it after signing in is what records the sign-in,
   * and a refused request must not renew SQL and MCP access.
   */
  async function expectAccess(open: boolean) {
    if (open) {
      await expect(app()).resolves.toMatchObject({ sub: 'u1' });
    } else {
      await expect(app()).rejects.toMatchObject({
        code: 'DIRECTORY_SIGN_IN_REQUIRED',
      });
    }
    for (const kind of ['sql', 'mcp'] as const) {
      expect(await delegated(kind)).toBe(open ? 'works' : 'directory-sign-in');
    }
  }

  // Their own limit, so the default can change without changing these tests.
  const week = { ...env, IAM_DIRECTORY_SIGN_IN_MAX_AGE_HOURS: '168' };

  function build(config: IamConfig = readIamConfig(week)) {
    const fetchImpl = ((input: string) => {
      const url = new URL(input);
      const path = url.pathname.replace('/admin/realms/classifyre', '');
      if (path.endsWith('/token')) {
        return Promise.resolve(
          Response.json({ access_token: 't', expires_in: 3600 }),
        );
      }
      if (iam.down) return Promise.resolve(new Response('', { status: 503 }));
      const answer = (body: unknown) => Promise.resolve(Response.json(body));
      const missing = () => Promise.resolve(new Response('', { status: 404 }));
      switch (path) {
        case '/users':
          // Everyone linked to one provider, a page at a time.
          return answer(
            iam.user &&
              url.searchParams.get('first') === '0' &&
              iam.links.includes(url.searchParams.get('idpAlias') ?? '')
              ? [{ id: 'u1' }]
              : [],
          );
        case '/users/u1':
          return iam.user ? answer(iam.user) : missing();
        case '/users/u1/federated-identity':
          return iam.user
            ? answer(
                iam.links.map((identityProvider) => ({ identityProvider })),
              )
            : missing();
        case '/users/u1/sessions':
          return iam.user ? answer(iam.sessions) : missing();
        case '/users/u1/role-mappings/realm/composite':
          return answer([{ name: 'classifyre-operator' }]);
        case '/identity-provider/instances':
          return iam.providers
            ? answer(
                Object.entries(iam.providers).map(([alias, organizations]) => ({
                  alias,
                  // As 26.8.1 answers; left out for a provider of none.
                  ...(organizations.length
                    ? {
                        organizationLinks: organizations.map(
                          (organizationId) => ({
                            organizationId,
                            autoMembership: true,
                            membershipType: 'UNMANAGED',
                          }),
                        ),
                      }
                    : {}),
                })),
              )
            : Promise.resolve(new Response('', { status: 403 }));
        case '/organizations/members/u1/organizations':
          return answer([{ id: 'org-acme', alias: 'acme', name: 'Acme' }]);
        case '/organizations/org-acme/members/u1/groups':
          return answer(iam.groups.map((id) => ({ id })));
        case '/organizations/org-acme/groups':
          return answer([{ id: 'analysts', name: 'analysts', path: '/a' }]);
        default:
          return answer([]);
      }
    }) as typeof fetch;

    const tenant = {
      id: 't-acme',
      alias: 'acme',
      name: 'Acme',
      orgId: 'org-acme',
      status: 'active' as const,
    };
    const tenancy = {
      ensureTenant: () => Promise.resolve(tenant),
      tenantById: () => Promise.resolve(tenant),
      adminsPending: () => Promise.resolve(false),
      rememberPrincipal: () => Promise.resolve(),
      workspaceTenancy: () =>
        Promise.resolve({
          tenantId: tenant.id,
          ownerGroupId: null,
          visibility: 'private',
        }),
      grantsFor: (_tenant: string, groupIds: Iterable<string>) =>
        Promise.resolve(
          [...groupIds].includes('analysts')
            ? [
                {
                  id: 'g1',
                  tenantId: tenant.id,
                  subjectType: 'group',
                  subjectId: 'analysts',
                  roleKey: 'viewer',
                  scopeType: 'workspace',
                  scopeId: 'ws',
                  expiresAt: null,
                } satisfies Grant,
              ]
            : [],
        ),
      directorySignIns: () => Promise.resolve(new Map(tenancyRows)),
      rememberDirectoryLinks: (provider: string, subs: string[]) => {
        if (subs.includes('u1') && !tenancyRows.has(provider)) {
          tenancyRows.set(provider, new Date(0));
        }
        return Promise.resolve();
      },
      rememberDirectorySignIn: (_sub: string, provider: string, at: Date) => {
        const known = tenancyRows.get(provider);
        if (!known || known < at) tenancyRows.set(provider, at);
        return Promise.resolve();
      },
    } as unknown as TenancyService;
    return new IdentityService(
      config,
      new MembershipService(config, fetchImpl),
      tenancy,
      { verify: () => Promise.resolve(claims) },
    );
  }

  beforeEach(() => {
    now = Date.UTC(2026, 10, 1);
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    tenancyRows = new Map();
    iam = {
      user: { enabled: true },
      groups: ['analysts'],
      links: ['entra'],
      sessions: [],
      providers: { entra: ['org-acme'] },
      down: false,
    };
    directory = { account: { enabled: true, groups: ['analysts'] } };
    identity = build();
    signInThroughDirectory('s1');
  });
  afterEach(() => jest.restoreAllMocks());

  it.each([
    {
      what: 'removed from a group',
      change: () => (directory.account!.groups = []),
      // They may still sign in, and get what the directory sends now.
      signInAgain: 'no-access',
    },
    {
      what: 'disabled',
      change: () => (directory.account!.enabled = false),
      signInAgain: null,
    },
    {
      what: 'deleted',
      change: () => (directory.account = null),
      signInAgain: null,
    },
  ])(
    'ends SQL, MCP and the app within the limit, without another sign-in: $what in the directory',
    async ({ change, signInAgain }) => {
      await expectAccess(true);
      const before = structuredClone(iam);
      change();
      now += 7 * DAY - MINUTE;
      expect(iam).toEqual(before); // nothing tells the identity server
      await expectAccess(true);
      now += 2 * MINUTE;
      expect(iam).toEqual(before);
      await expectAccess(false);

      if (signInAgain === null) {
        expect(() => signInThroughDirectory('s2')).toThrow('refused');
        await expectAccess(false);
        return;
      }
      signInThroughDirectory('s2');
      await app();
      expect(await delegated('sql')).toBe(signInAgain);
      expect(await delegated('mcp')).toBe(signInAgain);
    },
  );

  it('opens again at once when they sign in through the directory', async () => {
    await app();
    now += 8 * DAY;
    await expectAccess(false);
    signInThroughDirectory('s2');
    await expectAccess(true);
  });

  it.each([
    ['removed from a group', () => (iam.groups = [])],
    ['disabled', () => (iam.user = { enabled: false })],
    ['deleted', () => (iam.user = null)],
  ])(
    'still ends access within a minute when %s in the identity server',
    async (_what, change) => {
      await expectAccess(true);
      change();
      now += MINUTE + 1;
      // Signing in again would not help, so nobody is told to.
      expect(await delegated('sql')).toBe('no-access');
      expect(await delegated('mcp')).toBe('no-access');
    },
  );

  it('does not take a local password in the same session for a directory sign-in', async () => {
    await app();
    now += 8 * DAY;
    // Keycloak moves auth_time and keeps the provider note; only the
    // session's start stays.
    claims = { ...claims, auth_time: Math.floor(now / 1000) };
    identity = build(); // a restarted API has seen no session yet
    await expectAccess(false);
  });

  it('does not take a local password in a new session for one either', async () => {
    await app();
    now += 8 * DAY;
    signIn('s2');
    await expectAccess(false);
  });

  it('keeps the limit for someone who unlinked the directory themselves', async () => {
    await app();
    iam.links = [];
    now += 8 * DAY;
    await expectAccess(false);
  });

  it("only counts the tenant's own directory for someone who uses several", async () => {
    iam.links = ['entra', 'other-company', 'social'];
    iam.providers = {
      entra: ['org-acme'],
      'other-company': ['org-globex'],
      social: [],
    };
    await app();
    now += 8 * DAY;
    for (const provider of ['other-company', 'social']) {
      signIn(`s-${provider}`, provider);
      await expectAccess(false);
    }
    signIn('s-entra', 'entra');
    await expectAccess(true);
  });

  it('counts a directory that several tenants share', async () => {
    iam.links = ['group-wide', 'social'];
    iam.providers = { 'group-wide': ['org-globex', 'org-acme'], social: [] };
    signIn('s-group', 'group-wide');
    await expectAccess(true);
    now += 8 * DAY;
    signIn('s-social', 'social');
    await expectAccess(false);
    signIn('s-group-2', 'group-wide');
    await expectAccess(true);
  });

  it('counts any directory when none belongs to the tenant, or the API may not list them yet', async () => {
    iam.providers = { entra: [] };
    await app();
    now += 8 * DAY;
    await expectAccess(false);
    signIn('s2', 'entra');
    await expectAccess(true);

    iam.providers = null;
    identity = build();
    await expectAccess(true);
    now += 8 * DAY;
    await expectAccess(false);
  });

  it('has no limit for accounts of the identity server itself', async () => {
    iam.links = [];
    signIn('s-local');
    await app();
    now += 400 * DAY;
    await expectAccess(true);
  });

  it('makes them ordinary accounts when an operator deletes the provider', async () => {
    await app();
    iam.links = [];
    iam.providers = {};
    now += 400 * DAY;
    await expectAccess(true);
  });

  it('counts from when people were last seen before this was recorded', async () => {
    tenancyRows.set('*', new Date(now - 6 * DAY));
    expect(await delegated('sql')).toBe('works');
    now += 2 * DAY;
    expect(await delegated('sql')).toBe('directory-sign-in');
  });

  it('refuses someone from a directory nobody has ever seen sign in', async () => {
    expect(await delegated('sql')).toBe('directory-sign-in');
  });

  describe('for someone only known from before the upgrade, who unlinks the directory', () => {
    beforeEach(() => {
      tenancyRows.set('*', new Date(now));
      signIn('s-local'); // a local password: no directory in the token
    });

    it('keeps the limit when the link was seen first', async () => {
      await expectAccess(true);
      iam.links = [];
      now += 8 * DAY;
      await expectAccess(false);
    });

    it('keeps the limit when the link was recorded at startup', async () => {
      await identity.recordDirectoryLinks();
      iam.links = []; // before any request, SQL query or agent saw it
      await expectAccess(true);
      now += 8 * DAY;
      await expectAccess(false);
    });

    it('tries again later when the providers cannot be listed yet', async () => {
      iam.providers = null;
      await expect(identity.recordDirectoryLinks()).rejects.toThrow(
        /identity providers/,
      );
    });
  });

  it('never takes a recorded link for a sign-in', async () => {
    await app();
    const signedIn = tenancyRows.get('entra');
    await identity.recordDirectoryLinks();
    expect(tenancyRows.get('entra')).toEqual(signedIn);
    tenancyRows.clear();
    await identity.recordDirectoryLinks();
    expect(await delegated('sql')).toBe('directory-sign-in');
  });

  it('records the sign-in on a later request when the session cannot be read now', async () => {
    await app();
    now += 6 * DAY;
    await app();
    signIn('s2', 'entra');
    iam.down = true;
    now += 5 * MINUTE; // the last answers are still within their grace period
    await expect(app()).resolves.toMatchObject({ sub: 'u1' });
    iam.down = false;
    now += 2 * DAY; // too long after the first sign-in, not after the second
    await expect(app()).resolves.toMatchObject({ sub: 'u1' });
  });

  it('needs every directory when none is known to be the tenant’s', async () => {
    iam.links = ['entra', 'social'];
    iam.providers = { entra: [], social: ['org-globex'] };
    signIn('s-social', 'social');
    await app().catch(() => undefined);
    signIn('s-entra', 'entra');
    await expectAccess(true);
    now += 8 * DAY;
    signIn('s-social-2', 'social');
    await expectAccess(false); // the company has not let them in for 8 days
    signIn('s-entra-2', 'entra');
    await expectAccess(true);
  });

  it('needs every directory of an operator, who is in no tenant', async () => {
    iam.links = ['entra', 'social'];
    iam.providers = { entra: ['org-acme'], social: [] };
    const operator = () => identity.authenticateOperator(request());
    await operator().catch(() => undefined);
    signIn('s-social', 'social');
    await expect(operator()).resolves.toMatchObject({ sub: 'u1' });
    now += 400 * DAY;
    signIn('s-social-2', 'social');
    await expect(operator()).rejects.toMatchObject({
      code: 'DIRECTORY_SIGN_IN_REQUIRED',
    });
    signIn('s-entra', 'entra');
    await expect(operator()).resolves.toMatchObject({ sub: 'u1' });
  });

  it('holds operators to it too', async () => {
    await expect(
      identity.authenticateOperator(request()),
    ).resolves.toMatchObject({ sub: 'u1' });
    now += 8 * DAY;
    await expect(
      identity.authenticateOperator(request()),
    ).rejects.toMatchObject({ code: 'DIRECTORY_SIGN_IN_REQUIRED' });
  });

  it('follows the limit the admin set', async () => {
    identity = build(
      readIamConfig({ ...env, IAM_DIRECTORY_SIGN_IN_MAX_AGE_HOURS: '12' }),
    );
    await app();
    now += 12 * HOUR - MINUTE;
    await expectAccess(true);
    now += 2 * MINUTE;
    await expectAccess(false);
  });

  describe('live updates', () => {
    let disconnected: boolean;
    let close: () => void;
    const socket = () =>
      ({
        handshake: { headers: {}, auth: { token: 'a.b.c' } },
        data: {},
        once: (_event: string, listener: () => void) => (close = listener),
        conn: {
          close: () => {
            disconnected = true;
            close();
          },
        },
      }) as unknown as Socket;

    beforeEach(() => {
      jest.restoreAllMocks();
      jest.useFakeTimers({ now });
      disconnected = false;
      tenancyRows.clear();
    });
    afterEach(() => jest.useRealTimers());

    it('end for an open page when its person has left', async () => {
      const sockets = new SocketAccessService(identity);
      expect(await sockets.canJoin(socket(), 'ws', 'workspace.view')).toBe(
        true,
      );
      await jest.advanceTimersByTimeAsync(5 * MINUTE);
      expect(disconnected).toBe(false);
      iam.user = { enabled: false };
      await jest.advanceTimersByTimeAsync(2 * MINUTE);
      expect(disconnected).toBe(true);
      expect(jest.getTimerCount()).toBe(0);
    });

    it('end when a group is taken away, even with access left', async () => {
      iam.groups = ['analysts', 'hr'];
      const sockets = new SocketAccessService(identity);
      await sockets.canJoin(socket(), 'ws', 'workspace.view');
      await jest.advanceTimersByTimeAsync(5 * MINUTE);
      expect(disconnected).toBe(false);
      iam.groups = ['analysts'];
      await jest.advanceTimersByTimeAsync(2 * MINUTE);
      expect(disconnected).toBe(true);
    });

    it('end when the identity server stays away past its grace period', async () => {
      const sockets = new SocketAccessService(identity);
      await sockets.canJoin(socket(), 'ws', 'workspace.view');
      await jest.advanceTimersByTimeAsync(MINUTE);
      iam.down = true;
      iam.user = { enabled: false }; // nobody can find out
      await jest.advanceTimersByTimeAsync(14 * MINUTE);
      expect(disconnected).toBe(false); // the last answers still count
      await jest.advanceTimersByTimeAsync(5 * MINUTE);
      expect(disconnected).toBe(true);
      expect(jest.getTimerCount()).toBe(0);
    });

    it('go on through one failed check', async () => {
      const sockets = new SocketAccessService(identity);
      await sockets.canJoin(socket(), 'ws', 'workspace.view');
      const check = jest
        .spyOn(identity, 'accessOf')
        .mockRejectedValueOnce(new Error('connection reset'));
      await jest.advanceTimersByTimeAsync(5 * MINUTE);
      expect(check).toHaveBeenCalledTimes(5);
      expect(disconnected).toBe(false);
    });

    it('end when the directory sign-in is too old', async () => {
      identity = build(
        readIamConfig({ ...env, IAM_DIRECTORY_SIGN_IN_MAX_AGE_HOURS: '1' }),
      );
      const sockets = new SocketAccessService(identity);
      await sockets.canJoin(socket(), 'ws', 'workspace.view');
      await jest.advanceTimersByTimeAsync(58 * MINUTE);
      expect(disconnected).toBe(false);
      await jest.advanceTimersByTimeAsync(4 * MINUTE);
      expect(disconnected).toBe(true);
    });
  });
});

describe('the directory sign-in limit', () => {
  const limit = (value?: string) =>
    readIamConfig({ ...env, IAM_DIRECTORY_SIGN_IN_MAX_AGE_HOURS: value })
      .directorySignInMaxAgeMs;

  it('is 30 days unless set', () => {
    expect(limit()).toBe(30 * DAY);
    expect(limit('')).toBe(30 * DAY);
    expect(limit('24')).toBe(DAY);
  });

  it.each(['0', '-1', '1.5', 'soon', '2161'])(
    'cannot be turned off or misspelt: %s',
    (value) => {
      expect(() => limit(value)).toThrow(/IAM_DIRECTORY_SIGN_IN_MAX_AGE_HOURS/);
    },
  );
});
