import * as fs from 'fs';
import * as http from 'http';
import * as os from 'os';
import * as path from 'path';
import {
  placedKey,
  splitKey,
  STORAGE_FOLDER,
  storageProblem,
  StorageService,
} from './storage.service';
import { StorageProblem } from './storage-errors';
import { storageRefusal } from './storage-kinds';

const KEYS = { aws_access_key_id: 'id', aws_secret_access_key: 'secret' };
const source = (over: Record<string, unknown> = {}) => ({
  type: 'S3_COMPATIBLE_STORAGE',
  required: { bucket: 'lake' },
  masked: KEYS,
  ...over,
});
const connection = (value: Record<string, unknown>) =>
  source({ optional: { connection: value } });
const lake = (value: Record<string, unknown>, container = 'lake') => ({
  id: 'p',
  type: 'S3_COMPATIBLE_STORAGE' as const,
  container,
  config: connection(value),
});

/**
 * Just enough of an S3 server: buckets with files, and a list of requests.
 * Like SeaweedFS it makes a missing bucket when something is written to it.
 */
function s3Server({ denyWrites = false } = {}) {
  const files = new Map<string, Buffer>();
  const seen: string[] = [];
  const buckets = new Set(['lake']);
  const server = http.createServer((request, response) => {
    const url = new URL(request.url!, 'http://s3');
    const key = decodeURIComponent(url.pathname.slice(1));
    const [bucket] = key.split('/');
    seen.push(`${request.method} ${key}`);
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      const fail = (status: number, code: string) => {
        response.writeHead(status, { 'content-type': 'application/xml' });
        response.end(
          request.method === 'HEAD'
            ? undefined
            : `<Error><Code>${code}</Code><Message>${code}</Message></Error>`,
        );
      };
      if (request.method === 'PUT') buckets.add(bucket);
      if (!buckets.has(bucket)) return fail(404, 'NoSuchBucket');
      const body = Buffer.concat(chunks);
      if (request.method === 'PUT') {
        if (denyWrites) return fail(403, 'AccessDenied');
        const from = request.headers['x-amz-copy-source'];
        files.set(
          key,
          from
            ? files.get(decodeURIComponent(String(from)).replace(/^\//, ''))!
            : body,
        );
        response.writeHead(200, { etag: '"e"' });
        return response.end(
          from
            ? '<CopyObjectResult><ETag>"e"</ETag></CopyObjectResult>'
            : undefined,
        );
      }
      if (request.method === 'POST') {
        for (const [, name] of body.toString().matchAll(/<Key>(.*?)<\/Key>/g)) {
          files.delete(`lake/${name}`);
        }
        response.writeHead(200, { 'content-type': 'application/xml' });
        return response.end('<DeleteResult></DeleteResult>');
      }
      if (request.method === 'DELETE') {
        files.delete(key);
        response.writeHead(204);
        return response.end();
      }
      if (url.searchParams.has('list-type')) {
        const prefix = `lake/${url.searchParams.get('prefix') ?? ''}`;
        response.writeHead(200, { 'content-type': 'application/xml' });
        return response.end(
          `<ListBucketResult><IsTruncated>false</IsTruncated>${[...files.keys()]
            .filter((name) => name.startsWith(prefix))
            .map((name) => `<Contents><Key>${name.slice(5)}</Key></Contents>`)
            .join('')}</ListBucketResult>`,
        );
      }
      const file = files.get(key);
      if (!file) return fail(404, 'NoSuchKey');
      response.writeHead(200, {
        'content-length': file.length,
        etag: '"e"',
      });
      response.end(request.method === 'HEAD' ? undefined : file);
    });
  });
  return new Promise<{
    endpoint: string;
    files: typeof files;
    seen: string[];
    close: () => void;
  }>((resolve) =>
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as { port: number };
      resolve({
        endpoint: `http://127.0.0.1:${port}`,
        files,
        seen,
        close: () => {
          server.closeAllConnections();
          server.close();
        },
      });
    }),
  );
}

const crypto = {
  decryptMaskedConfig: (value: Record<string, unknown>) => value,
} as never;

describe('which other sources can keep results', () => {
  const postgres = (over: object) => ({
    required: { host: 'db.example.com', port: 5432 },
    masked: { username: 'u', password: 'p' },
    ...over,
  });
  const databricks = (over: object) => ({
    required: { workspace_url: 'https://adb-1.example.com', warehouse_id: 'w' },
    masked: { token: 't' },
    ...over,
  });

  it('takes PostgreSQL and Databricks with a sign-in of their own', () => {
    expect(storageRefusal('POSTGRESQL', postgres({}))).toBeNull();
    expect(storageRefusal('DATABRICKS', databricks({}))).toBeNull();
  });

  it.each([
    ['POSTGRESQL', postgres({ masked: {} }), 'user name or password'],
    [
      'POSTGRESQL',
      postgres({ required: { host: '169.254.169.254' } }),
      'cannot be the address',
    ],
    ['DATABRICKS', databricks({ masked: {} }), 'no token'],
    [
      'DATABRICKS',
      databricks({
        required: { workspace_url: 'http://x', warehouse_id: 'w' },
      }),
      'https://',
    ],
    [
      'DATABRICKS',
      databricks({ required: { workspace_url: 'https://x' } }),
      'SQL warehouse',
    ],
    ['MYSQL', {}, 'only be kept in'],
  ] as const)('refuses %s as %j', (type, config, why) => {
    expect(storageRefusal(type, config)).toContain(why);
  });
});

describe('which S3 sources can keep files', () => {
  it('takes one with keys of its own', () => {
    expect(storageRefusal('S3_COMPATIBLE_STORAGE', source())).toBeNull();
    expect(
      storageRefusal(
        'S3_COMPATIBLE_STORAGE',
        connection({ endpoint_url: 'http://10.0.0.8:8333' }),
      ),
    ).toBeNull();
  });

  it.each([
    [source({ masked: {} }), 'no access keys'],
    [source({ masked: { aws_access_key_id: 'id' } }), 'no access keys'],
    [source({ masked: { ...KEYS, aws_session_token: 't' } }), 'temporary'],
    [connection({ verify_ssl: false }), 'certificate checks'],
    [connection({ endpoint_url: 'http://169.254.169.254' }), 'address'],
    [connection({ endpoint_url: 'file:///etc' }), 'http or https'],
    [null, 'no access keys'],
  ])('refuses others and says why', (config, why) => {
    expect(storageRefusal('S3_COMPATIBLE_STORAGE', config)).toContain(why);
  });
});

describe('keys of files', () => {
  it('name the place, so older files open after another was chosen', () => {
    expect(placedKey('p1', 'ns/w/r')).toBe('p1:ns/w/r');
    expect(splitKey('p1:ns/w/r')).toEqual({ placeId: 'p1', file: 'ns/w/r' });
    expect(placedKey(null, 'ns/w/r')).toBe('ns/w/r');
    expect(splitKey('ns/w/r')).toEqual({ placeId: null, file: 'ns/w/r' });
  });
});

describe(StorageService.name, () => {
  const env = { ...process.env };
  let dir: string;

  beforeEach(() => {
    delete process.env.CLASSIFYRE_ALLINONE;
    delete process.env.UPLOADED_FILES_DIR;
    delete process.env.WORKFLOW_RESULTS_DIR;
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'classifyre-storage-'));
  });
  afterEach(() => {
    process.env = { ...env };
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('keeps nothing on a server of a cluster, and asks to choose', async () => {
    const storage = new StorageService();
    await storage.onModuleInit();
    expect(storage.isChosen('uploads', null)).toBe(false);
    expect(storage.isChosen('uploads', 'p1')).toBe(true);
    await expect(storage.open('uploads', null)).rejects.toThrow(
      'Choose an S3 source',
    );
  });

  it('has a folder of its own where one is set, unless it cannot be written', async () => {
    fs.writeFileSync(path.join(dir, 'file'), '');
    process.env.UPLOADED_FILES_DIR = path.join(dir, 'uploads');
    process.env.WORKFLOW_RESULTS_DIR = path.join(dir, 'file', 'results');
    const storage = new StorageService();
    await storage.onModuleInit();
    expect(storage.hasLocal('uploads')).toBe(true);
    expect(storage.hasLocal('workflows')).toBe(false);
  });

  it('opens a place with the source’s keys, under a folder scans skip', async () => {
    const server = await s3Server();
    try {
      const findUnique = jest.fn().mockResolvedValue({
        container: 'lake',
        source: {
          type: 'S3_COMPATIBLE_STORAGE',
          config: connection({ endpoint_url: server.endpoint }),
        },
      });
      const storage = new StorageService(
        { storagePlace: { findUnique } } as never,
        crypto,
      );
      const { store, file } = await storage.at('uploads', 'p1:ns/s/f');
      await store.put(file, Buffer.from('x'));
      expect(findUnique.mock.calls[0][0].where).toEqual({ id: 'p1' });
      expect([...server.files.keys()]).toEqual([
        `lake/${STORAGE_FOLDER}uploads/ns/s/f`,
      ]);
      const link = new URL(
        await (await storage.open('uploads', 'p1')).link('ns/s/f', 60),
      );
      expect(link.pathname).toBe(`/lake/${STORAGE_FOLDER}uploads/ns/s/f`);
      expect(link.search).not.toContain('secret');
      expect(await (await fetch(link)).text()).toBe('x');
    } finally {
      server.close();
    }
  });

  describe('checking a bucket', () => {
    const check = async (
      options: Parameters<typeof s3Server>[0],
      bucket: string,
    ) => {
      const server = await s3Server(options);
      try {
        const storage = new StorageService(undefined, crypto);
        await storage.check(
          storage.openFiles(
            'workflows',
            lake({ endpoint_url: server.endpoint }, bucket),
          ),
          bucket,
        );
        return server;
      } finally {
        server.close();
      }
    };

    it('writes, reads, moves and deletes a file, and leaves none', async () => {
      const { files, seen } = await check({}, 'lake');
      expect(files.size).toBe(0);
      expect(seen.filter((line) => line.startsWith('PUT'))).toHaveLength(2);
    });

    it('says that there is no such bucket, and makes none', async () => {
      await expect(check({}, 'nowhere')).rejects.toThrow(
        'There is no bucket "nowhere"',
      );
    });

    it('says that the keys may not write', async () => {
      await expect(check({ denyWrites: true }, 'lake')).rejects.toThrow(
        /may not do that in the bucket "lake"/,
      );
    });

    it('says that nobody answers', async () => {
      const storage = new StorageService(undefined, crypto);
      const open = storage.openFiles(
        'workflows',
        lake({ endpoint_url: 'http://127.0.0.1:9' }),
      );
      await expect(storage.check(open, 'lake')).rejects.toThrow(StorageProblem);
      await expect(storage.check(open, 'lake')).rejects.toThrow(
        'cannot be reached',
      );
    });
  });

  it('never keeps a workspace alive because its storage does not answer', async () => {
    process.env.WORKFLOW_RESULTS_DIR = dir;
    const storage = new StorageService(undefined, crypto);
    await storage.onModuleInit();
    const local = await storage.open('workflows', null);
    await local.store.put('ns/w/f', Buffer.from('x'));
    await storage.deleteWorkspaceFiles('workflows', 'ns', [
      lake({ endpoint_url: 'http://127.0.0.1:9' }),
      { ...lake({}), config: source({ masked: {} }) },
      {
        ...lake({}, 'analytics'),
        type: 'POSTGRESQL',
        config: {
          required: { host: '127.0.0.1', port: 9 },
          masked: { username: 'u', password: 'p' },
        },
      },
    ]);
    expect(await local.store.get('ns/w/f')).toBeNull();
  });
});

it('gives other answers of a server as they are', () => {
  const error = Object.assign(new Error('Slow down'), {
    name: 'SlowDown',
    $metadata: { httpStatusCode: 503 },
  });
  expect(storageProblem(error, 'lake')).toBe('Slow down');
});
