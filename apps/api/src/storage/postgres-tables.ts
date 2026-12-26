import { Socket } from 'net';
import { checkServerIdentity } from 'tls';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { Client, type ClientConfig } from 'pg';
import { from as copyFrom } from 'pg-copy-streams';
import { guardedLookup } from '../utils/network-guard';
import {
  RESULT_SCHEMA,
  ResultTables,
  type ResultColumn,
  type RunSql,
} from './result-tables';
import { UploadRefused } from './storage-errors';

/** A PostgreSQL source as it is kept (all_input_sources.json). */
export interface PostgresConfig {
  required?: { host?: string; port?: number };
  masked?: { username?: string; password?: string; ssl_ca?: string };
  optional?: {
    connection?: { ssl_mode?: string; connect_timeout_seconds?: number };
    scope?: { database?: string };
  };
}

type Ssl = ClientConfig['ssl'];

/** How long a statement waits for a reader of the table it drops or renames. */
const LOCK_WAIT_MS = 15_000;
/** PostgreSQL's own limit. */
const MOST_COLUMNS = 1600;
const NAME_BYTES = 63;

/**
 * The ways to connect that a mode allows, in the order libpq tries them. Never
 * a weaker one than the scan of the same source uses
 * (apps/cli/src/utils/postgres_tls.py).
 */
export function sslAttempts(mode: string | undefined, ca?: string): Ssl[] {
  const unchecked = { rejectUnauthorized: false };
  switch (mode ?? 'prefer') {
    case 'disable':
      return [false];
    case 'allow':
      return [false, unchecked];
    case 'prefer':
      return [unchecked, false];
    case 'require':
      // Encrypts only, unless there is a certificate to check against.
      if (!ca) return [unchecked];
      return [{ ca, checkServerIdentity: () => undefined }];
    case 'verify-ca':
      if (!ca) {
        throw new UploadRefused(
          'SSL mode verify-ca needs the server’s CA certificate. Add it to the source.',
        );
      }
      return [{ ca, checkServerIdentity: () => undefined }];
    default:
      return [{ ...(ca ? { ca } : {}), checkServerIdentity }];
  }
}

/** The column a value of this Arrow type goes into. */
export function postgresType(arrow: string): string {
  const type = arrow.trim().toLowerCase();
  const values = /^dictionary<values=([^,]+)/.exec(type);
  if (values) return postgresType(values[1]);
  const decimal = /^decimal\d+\((\d+), ?(-?\d+)\)$/.exec(type);
  if (decimal) return `numeric(${decimal[1]},${decimal[2]})`;
  if (/^timestamp\[/.test(type)) {
    return type.includes('tz=') ? 'timestamptz' : 'timestamp';
  }
  if (/^(large_|fixed_size_)?binary/.test(type)) return 'bytea';
  if (/^((large_|fixed_size_)?list|struct|map)/.test(type)) return 'jsonb';
  if (/^time(32|64)\[/.test(type)) return 'time';
  if (/^date(32|64)/.test(type)) return 'date';
  if (/^duration\[/.test(type)) return 'bigint';
  return PLAIN_TYPES[type] ?? 'text';
}

const PLAIN_TYPES: Record<string, string> = {
  bool: 'boolean',
  int8: 'smallint',
  uint8: 'smallint',
  int16: 'smallint',
  uint16: 'integer',
  int32: 'integer',
  uint32: 'bigint',
  int64: 'bigint',
  uint64: 'numeric(20,0)',
  halffloat: 'real',
  float: 'real',
  double: 'double precision',
};

/** A connection only to addresses a source may have, checked as it connects. */
function guardedSocket(): Socket {
  const socket = new Socket();
  const connect = socket.connect.bind(socket) as (options: object) => Socket;
  socket.connect = ((port: number, host: string) =>
    connect({
      port,
      host,
      lookup: guardedLookup('private-allowed'),
    })) as Socket['connect'];
  return socket;
}

/** Whether another way to connect may work where this one did not. */
const otherWayMayWork = (error: unknown): boolean => {
  const { code, message } = error as { code?: string; message?: string };
  return (
    // No pg_hba.conf entry for a connection with, or without, TLS.
    code === '28000' ||
    /does not support SSL|SSL|TLS|certificate/i.test(message ?? '')
  );
};

/** Results of workflows as tables of a PostgreSQL database. */
export class PostgresResultTables extends ResultTables {
  readonly format = 'csv' as const;
  protected readonly commentSql = "obj_description(c.oid, 'pg_class')";

  constructor(
    private readonly config: PostgresConfig,
    database: string,
  ) {
    super(database);
  }

  protected ident(name: string): string {
    return `"${name.replaceAll('"', '""')}"`;
  }

  protected literal(value: string): string {
    // E'…' reads the same whatever `standard_conforming_strings` is.
    return `E'${value.replaceAll('\\', '\\\\').replaceAll("'", "''")}'`;
  }

  protected listing(where: string): string {
    return (
      `SELECT c.relname AS name, c.relkind = 'v' AS is_view, ${this.commentSql} AS comment` +
      ' FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace' +
      ` WHERE n.nspname = '${RESULT_SCHEMA}' AND c.relkind IN ('r', 'v') AND ${where}`
    );
  }

  private async connect(): Promise<Client> {
    const { required, masked, optional } = this.config;
    const attempts = sslAttempts(
      optional?.connection?.ssl_mode,
      masked?.ssl_ca?.trim() || undefined,
    );
    for (const [index, ssl] of attempts.entries()) {
      const client = new Client({
        host: required!.host,
        port: Number(required!.port ?? 5432),
        user: masked!.username,
        password: masked!.password,
        database: this.database,
        ssl,
        application_name: 'classifyre-results',
        connectionTimeoutMillis:
          (optional?.connection?.connect_timeout_seconds ?? 10) * 1000,
        lock_timeout: LOCK_WAIT_MS,
        keepAlive: true,
        stream: guardedSocket,
      });
      // A connection that breaks between two statements fails the next one;
      // unheard, this event would end the process.
      client.on('error', () => undefined);
      try {
        await client.connect();
        return client;
      } catch (error) {
        await client.end().catch(() => undefined);
        if (index + 1 < attempts.length && otherWayMayWork(error)) continue;
        throw error;
      }
    }
    throw new UploadRefused('The database cannot be reached.');
  }

  private async connected<T>(work: (client: Client) => Promise<T>): Promise<T> {
    const client = await this.connect();
    try {
      return await work(client);
    } finally {
      await client.end().catch(() => undefined);
    }
  }

  protected session<T>(work: (run: RunSql) => Promise<T>): Promise<T> {
    return this.connected((client) =>
      work(async (sql) => (await client.query(sql)).rows as never),
    );
  }

  protected assertColumns(columns: readonly ResultColumn[]): void {
    if (columns.length > MOST_COLUMNS) {
      throw new UploadRefused(
        `PostgreSQL takes at most ${MOST_COLUMNS} columns, not ${columns.length}.`,
      );
    }
    const long = columns.find(
      ({ name }) => Buffer.byteLength(name) > NAME_BYTES,
    );
    if (long) {
      throw new UploadRefused(
        `PostgreSQL takes column names of at most ${NAME_BYTES} characters. Rename "${long.name}".`,
      );
    }
  }

  protected async create(
    run: RunSql,
    table: string,
    comment: string,
    columns: readonly ResultColumn[],
  ): Promise<void> {
    // Asked first: without the right to create schemas one that is there
    // already will do, which IF NOT EXISTS alone does not accept.
    const [there] = await run(
      `SELECT 1 AS found FROM pg_catalog.pg_namespace WHERE nspname = '${RESULT_SCHEMA}'`,
    );
    if (!there) await run(`CREATE SCHEMA IF NOT EXISTS "${RESULT_SCHEMA}"`);
    await run(`DROP TABLE IF EXISTS ${this.path(table)}`);
    await run(
      `CREATE TABLE ${this.path(table)} (${columns
        .map(({ name, type }) => `${this.ident(name)} ${postgresType(type)}`)
        .join(', ')})`,
    );
    await run(
      `COMMENT ON TABLE ${this.path(table)} IS ${this.literal(comment)}`,
    );
  }

  protected fill(
    table: string,
    comment: string,
    rows: Readable,
  ): Promise<void> {
    return this.connected(async (client) => {
      await client.query('BEGIN');
      // Taken back with everything else when the connection closes.
      await client.query(`TRUNCATE ${this.path(table)}`);
      await pipeline(
        rows,
        client.query(
          copyFrom(
            `COPY ${this.path(table)} FROM STDIN (FORMAT csv, ENCODING 'UTF8')`,
          ),
        ),
      );
      await client.query(
        `COMMENT ON TABLE ${this.path(table)} IS ${this.literal(comment)}`,
      );
      await client.query('COMMIT');
    });
  }

  protected probe(): Readable {
    return Readable.from(['ok\n']);
  }

  problem(error: unknown): string {
    if (error instanceof UploadRefused) return error.message;
    const { code, message = String(error) } = error as {
      code?: string;
      message?: string;
    };
    switch (code) {
      case '28P01':
      case '28000':
        return `The database does not accept the user name or password of this source: ${message}.`;
      case '3D000':
        return `There is no database "${this.database}". Create it first, or check the name.`;
      case '42501':
        return `The user of this source may not do that in "${this.database}": ${message}. It needs the right to create the schema ${RESULT_SCHEMA}, or to create tables in it.`;
      case '25006':
        return 'The database takes no changes: it is a read-only copy.';
      case '55P03':
        return 'Somebody is reading the table, so it could not be replaced yet.';
      case 'EBLOCKEDTARGET':
        return message;
    }
    return /^[0-9A-Z]{5}$/.test(code ?? '')
      ? `The database refused it: ${message}`
      : `The database cannot be reached: ${message || code}.`;
  }
}
