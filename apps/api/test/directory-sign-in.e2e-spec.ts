import { randomBytes } from 'node:crypto';
import { Client } from 'pg';
import { TenancyService } from '../src/identity/tenancy.service';
import { IAM_TABLES_DDL } from '../src/identity/tenancy.sql';
import { REGISTRY_TABLE_DDL } from '../src/registry/namespace-registry.sql';

/**
 * What limits access after someone leaves the company directory, in a real
 * PostgreSQL: the upgrade, and the statements that record sign-ins and links.
 * In a database of its own, so it never touches another test's tables.
 */
describe('directory sign-ins in PostgreSQL', () => {
  const original = process.env.DATABASE_URL!;
  const name = `classifyre_directory_${randomBytes(6).toString('hex')}`;
  let server: Client;
  let db: Client;
  let tenancy: TenancyService;

  const days = (n: number) => new Date(Date.now() - n * 86_400_000);
  const seen = (sub: string, at: Date) =>
    db.query(
      `INSERT INTO iam_principals (sub, last_seen_at) VALUES ($1, $2)
       ON CONFLICT (sub) DO UPDATE SET last_seen_at = EXCLUDED.last_seen_at`,
      [sub, at],
    );

  beforeAll(async () => {
    server = new Client({ connectionString: withoutSchema(original) });
    await server.connect();
    await server.query(`CREATE DATABASE ${name}`);
    const url = new URL(withoutSchema(original));
    url.pathname = `/${name}`;
    process.env.DATABASE_URL = url.toString();
    db = new Client({ connectionString: url.toString() });
    await db.connect();
    await db.query(REGISTRY_TABLE_DDL);
    await db.query(IAM_TABLES_DDL);
    tenancy = new TenancyService();
  });

  afterAll(async () => {
    process.env.DATABASE_URL = original;
    await tenancy?.onApplicationShutdown();
    await db?.end();
    await server.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await server.end();
  });

  it('starts each person’s limit when they were last seen, once', async () => {
    await db.query('DROP TABLE iam_directory_sign_ins'); // before the upgrade
    const recently = days(2);
    const longAgo = days(400);
    await seen('here', recently);
    await seen('left', longAgo);

    await db.query(IAM_TABLES_DDL);
    expect(await tenancy.directorySignIns('here')).toEqual(
      new Map([['*', recently]]),
    );
    expect(await tenancy.directorySignIns('left')).toEqual(
      new Map([['*', longAgo]]),
    );

    // Every start runs it again: being seen later must not extend the limit,
    // and people who come later have no such start.
    await seen('left', new Date());
    await seen('new', new Date());
    await db.query(IAM_TABLES_DDL);
    expect(await tenancy.directorySignIns('left')).toEqual(
      new Map([['*', longAgo]]),
    );
    expect((await tenancy.directorySignIns('new')).size).toBe(0);
  });

  it('only ever moves a sign-in forward', async () => {
    await tenancy.rememberDirectorySignIn('here', 'entra', days(1));
    const latest = (await tenancy.directorySignIns('here')).get('entra');
    await tenancy.rememberDirectorySignIn('here', 'entra', days(9));
    expect((await tenancy.directorySignIns('here')).get('entra')).toEqual(
      latest,
    );
    const now = new Date();
    await tenancy.rememberDirectorySignIn('here', 'entra', now);
    expect((await tenancy.directorySignIns('here')).get('entra')).toEqual(now);
  });

  it('records links without counting them as sign-ins', async () => {
    const signedIn = (await tenancy.directorySignIns('here')).get('entra');
    await tenancy.rememberDirectoryLinks('entra', ['here', 'left', 'stranger']);
    expect((await tenancy.directorySignIns('here')).get('entra')).toEqual(
      signedIn,
    );
    expect((await tenancy.directorySignIns('left')).get('entra')).toEqual(
      new Date(0),
    );
    // Someone who has never used Classifyre is not stored.
    expect((await tenancy.directorySignIns('stranger')).size).toBe(0);

    const now = new Date();
    await tenancy.rememberDirectorySignIn('left', 'entra', now);
    expect((await tenancy.directorySignIns('left')).get('entra')).toEqual(now);
  });
});

/** `pg` does not know Prisma's `schema` parameter. */
function withoutSchema(connectionString: string): string {
  const url = new URL(connectionString);
  url.searchParams.delete('schema');
  return url.toString();
}
