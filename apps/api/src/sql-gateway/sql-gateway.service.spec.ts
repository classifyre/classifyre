import type { AccessRefusal } from '../identity/identity.service';
import { SqlGatewayService } from './sql-gateway.service';

/**
 * Open sessions, as the sweep checks them every 30 s. A session can list
 * tables and FETCH rows a cursor loaded earlier without running a query, so
 * refusing new queries is not enough.
 */
describe('open SQL sessions', () => {
  let now: number;
  let access: () => Promise<
    { refused: AccessRefusal } | { groupIds: Set<string> }
  >;
  let connection: () => Promise<object | null>;
  let sent: string;
  let closed: boolean;
  let service: SqlGatewayService;
  let live: Map<number, unknown>;

  const sweep = () =>
    (service as unknown as { sweep(): Promise<void> }).sweep();

  beforeEach(() => {
    now = 1_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    access = () => Promise.resolve({ groupIds: new Set(['analysts']) });
    connection = () => Promise.resolve({});
    sent = '';
    closed = false;
    // Only what the sweep uses: the rest of the gateway needs real sockets.
    service = Object.create(SqlGatewayService.prototype) as SqlGatewayService;
    live = new Map();
    Object.assign(service, {
      live,
      logger: { warn: () => undefined },
      metrics: { setSessionsActive: () => undefined },
      identity: { accessOf: () => access() },
      connections: { current: () => connection() },
      inWorkspace: (_ns: unknown, work: () => unknown) => work(),
    });
    live.set(1, {
      pid: 1,
      connectionId: 'c1',
      ns: { namespaceId: 'ws' },
      groupIds: new Set(['analysts']),
      principal: { value: { sub: 'u1' }, at: now },
      socket: {
        destroyed: false,
        end(bytes?: Buffer) {
          sent += bytes?.toString('utf8') ?? '';
          this.destroyed = true;
        },
      },
      session: {
        close: () => {
          closed = true;
          return Promise.resolve();
        },
      },
    });
  });
  afterEach(() => jest.restoreAllMocks());

  function expectEnded(message: string | RegExp) {
    expect(sent).toMatch(message);
    expect(sent).toContain('57P01');
    expect(closed).toBe(true);
    expect(live.size).toBe(0);
  }

  it('stay open while nothing changed, also with a new group', async () => {
    await sweep();
    access = () => Promise.resolve({ groupIds: new Set(['analysts', 'hr']) });
    await sweep();
    expect(live.size).toBe(1);
    expect(sent).toBe('');
  });

  it('end when the person has no access any more', async () => {
    access = () => Promise.resolve({ refused: 'no-access' });
    await sweep();
    expectEnded('no longer has access to this workspace');
  });

  it('end when their directory sign-in is too old', async () => {
    access = () => Promise.resolve({ refused: 'directory-sign-in' });
    await sweep();
    expectEnded('must sign in to Classifyre through their company directory');
  });

  it('end when they lost a group, even with access left', async () => {
    access = () => Promise.resolve({ groupIds: new Set(['hr']) });
    await sweep();
    expectEnded('Connect again');
  });

  it('still end when the connection was revoked', async () => {
    connection = () => Promise.resolve(null);
    await sweep();
    expectEnded('was revoked or has expired');
  });

  it('end after two minutes without a check that worked, not before', async () => {
    access = () => Promise.reject(new Error('identity server away'));
    now += 119_000;
    await sweep();
    expect(live.size).toBe(1);
    now += 1_000;
    await sweep();
    expectEnded('cannot be checked');
  });

  it('start the two minutes again after a check that worked', async () => {
    now += 119_000;
    await sweep();
    access = () => Promise.reject(new Error('identity server away'));
    now += 119_000;
    await sweep();
    expect(live.size).toBe(1);
  });
});
