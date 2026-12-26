import * as http from 'http';
import { Readable } from 'stream';
import { DatabricksResultTables } from './databricks-tables';

/** Just enough of a workspace: tokens, files in volumes, and statements. */
async function workspace(
  answer: (sql: string) => {
    rows?: (string | null)[][];
    error?: string;
  } = () => ({}),
) {
  const statements: string[] = [];
  const files = new Map<string, Buffer>();
  const requests: string[] = [];
  const server = http.createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      const body = Buffer.concat(chunks);
      const url = new URL(request.url!, 'http://dbx');
      const json = (value: object, status = 200) => {
        response.writeHead(status, { 'content-type': 'application/json' });
        response.end(JSON.stringify(value));
      };
      requests.push(`${request.method} ${url.pathname}`);
      if (url.pathname === '/oidc/v1/token') {
        return json({ access_token: 'short-lived' });
      }
      if (request.headers.authorization !== 'Bearer short-lived') {
        return json({ message: 'no' }, 401);
      }
      if (url.pathname.startsWith('/api/2.0/fs/files')) {
        const path = decodeURIComponent(url.pathname.slice(17));
        if (request.method === 'PUT') files.set(path, body);
        else files.delete(path);
        return json({});
      }
      if (request.method === 'POST') {
        const sql = (JSON.parse(body.toString()) as { statement: string })
          .statement;
        statements.push(sql);
        // Slow at first, as a warehouse that has to start.
        if (statements.length === 1) {
          return json({ statement_id: '0', status: { state: 'PENDING' } });
        }
      }
      const { rows, error } = answer(
        request.method === 'POST' ? statements.at(-1)! : statements[0],
      );
      return json(
        error
          ? { status: { state: 'FAILED', error: { message: error } } }
          : {
              status: { state: 'SUCCEEDED' },
              manifest: {
                schema: {
                  columns: ['name', 'is_view', 'comment'].map((name) => ({
                    name,
                  })),
                },
              },
              result: { data_array: rows ?? [] },
            },
      );
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as { port: number };
  const tables = new DatabricksResultTables(
    {
      required: {
        auth_mode: 'OAUTH_SERVICE_PRINCIPAL',
        workspace_url: `http://127.0.0.1:${port}/`,
        warehouse_id: 'w',
        client_id: 'c',
      },
      masked: { client_secret: 's' },
    },
    'ana`lytics',
  );
  return {
    tables,
    statements,
    files,
    requests,
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}

describe('results as Databricks tables', () => {
  let dbx: Awaited<ReturnType<typeof workspace>>;
  afterEach(() => dbx.close());

  it('makes a table from a file in a volume, and deletes the file', async () => {
    let file = '';
    dbx = await workspace((sql) => {
      if (sql.includes('FROM parquet.')) file = [...dbx.files.keys()].join();
      return {};
    });
    const columns = [{ name: 'n', type: 'int64' }];
    expect(await dbx.tables.open('ns/w/in', columns)).toEqual({
      rows: 'parquet',
    });
    await dbx.tables.receive('ns/w/in', Readable.from([Buffer.from('PAR1')]));
    expect(file).toMatch(
      /^\/Volumes\/ana`lytics\/classifyre_results\/incoming\/r_[0-9a-f]{40}\.parquet$/,
    );
    expect(dbx.files.size).toBe(0);
    expect(dbx.statements).toEqual([
      expect.stringContaining('information_schema.volumes'),
      'CREATE SCHEMA IF NOT EXISTS `ana``lytics`.`classifyre_results`',
      'CREATE VOLUME IF NOT EXISTS `ana``lytics`.`classifyre_results`.`incoming`',
      expect.stringMatching(
        /^CREATE OR REPLACE TABLE .* COMMENT 'classifyre:ns\/w\/in\n/,
      ),
    ]);
    // One sign-in for all of it.
    expect(dbx.requests.filter((one) => one.endsWith('/token'))).toHaveLength(
      1,
    );
  });

  it('drops views before the tables under them', async () => {
    dbx = await workspace((sql) =>
      sql.startsWith('SELECT')
        ? {
            rows: [
              ['r_1', 'false', 'classifyre:ns/w/r/a'],
              ['a_view', 'true', 'classifyre:ns/w/r/a'],
            ],
          }
        : {},
    );
    await dbx.tables.deletePrefix('ns/w');
    expect(dbx.statements.slice(1).map((sql) => sql.split('.')[2])).toEqual([
      '`a_view`',
      '`r_1`',
    ]);
    expect(dbx.statements[0]).toContain("= 'classifyre:ns/w/'");
  });

  it('says what the workspace said, and takes no names Delta refuses', async () => {
    dbx = await workspace(() => ({ error: 'PERMISSION_DENIED: no CREATE' }));
    await expect(dbx.tables.open('k', [])).rejects.toThrow(
      'Databricks refused it: PERMISSION_DENIED: no CREATE',
    );
    await expect(
      dbx.tables.open('k', [{ name: 'full name', type: 'string' }]),
    ).rejects.toThrow('Rename "full name"');
  });
});
