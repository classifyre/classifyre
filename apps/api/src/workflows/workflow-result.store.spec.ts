import { ServiceUnavailableException } from '@nestjs/common';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { UploadRefused, WorkflowResultStore } from './workflow-result.store';

const ENV_KEYS = [
  'S3_BUCKET',
  'S3_CONFIGURED',
  'WORKFLOW_RESULTS_DIR',
  'CLASSIFYRE_ALLINONE',
] as const;

describe('WorkflowResultStore', () => {
  const saved: Record<string, string | undefined> = {};
  let dir: string;

  beforeEach(() => {
    for (const key of ENV_KEYS) {
      saved[key] = process.env[key];
      delete process.env[key];
    }
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'classifyre-results-'));
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const configured = async () => {
    const store = new WorkflowResultStore();
    await store.onModuleInit();
    return store;
  };

  it('keeps nothing without storage, and says what is missing', async () => {
    const store = await configured();
    expect(store.enabled).toBe(false);
    await expect(store.put('a', Buffer.from('x'))).rejects.toThrow(
      ServiceUnavailableException,
    );
    await expect(store.link('a', 60)).rejects.toThrow('object storage');
    // Deleting a workflow must still work then.
    await expect(store.deletePrefix('a/')).resolves.toBeUndefined();
  });

  it('keeps files in a folder, and deletes the ones of one run', async () => {
    process.env.WORKFLOW_RESULTS_DIR = dir;
    const store = await configured();
    expect(store.enabled).toBe(true);
    await store.put('ns/w/r1/t.parquet', Buffer.from('one'));
    await store.put('ns/w/r2/t.parquet', Buffer.from('two'));

    const link = await store.link('ns/w/r1/t.parquet', 60);
    expect(fs.readFileSync(link, 'utf8')).toBe('one');

    await store.deletePrefix('ns/w/r1');
    expect(fs.existsSync(link)).toBe(false);
    expect(
      fs.readFileSync(await store.link('ns/w/r2/t.parquet', 60), 'utf8'),
    ).toBe('two');
  });

  describe('taking in an uploaded file', () => {
    const parquet = (text: string) => Buffer.from(`PAR1${text}PAR1`);
    const uploaded = async (body: Buffer, bytes = body.length) => {
      process.env.WORKFLOW_RESULTS_DIR = dir;
      const store = await configured();
      const target = await store.uploadTarget(
        'ns/w/r/incoming/t.parquet',
        bytes,
        60,
      );
      if (!('path' in target)) throw new Error('expected a path');
      fs.writeFileSync(target.path, body);
      return { store, path: target.path };
    };

    it('moves it to where nothing can write to it any more', async () => {
      const body = parquet('a table of rows');
      const { store, path: incoming } = await uploaded(body);
      await store.accept(
        'ns/w/r/incoming/t.parquet',
        'ns/w/r/t.parquet',
        body.length,
      );
      const final = await store.link('ns/w/r/t.parquet', 60);
      expect(fs.existsSync(incoming)).toBe(false);
      // What a late upload through the same link does: nothing readers see.
      fs.mkdirSync(path.dirname(incoming), { recursive: true });
      fs.writeFileSync(incoming, parquet('something else'));
      expect(fs.readFileSync(final).equals(body)).toBe(true);
    });

    it('refuses another size than was announced, and what is no Parquet file', async () => {
      const body = parquet('a table of rows');
      const { store } = await uploaded(body);
      const take = (bytes: number) =>
        store.accept('ns/w/r/incoming/t.parquet', 'ns/w/r/t.parquet', bytes);
      await expect(take(body.length + 1)).rejects.toThrow(UploadRefused);
      const csv = Buffer.from('id,name\n1,Ada\n2,Grace\n');
      const other = await uploaded(csv);
      await expect(
        other.store.accept(
          'ns/w/r/incoming/t.parquet',
          'ns/w/r/t.parquet',
          csv.length,
        ),
      ).rejects.toThrow('Parquet');
      expect(fs.existsSync(path.join(dir, 'ns/w/r/t.parquet'))).toBe(false);
    });

    it('says when nothing was uploaded', async () => {
      process.env.WORKFLOW_RESULTS_DIR = dir;
      const store = await configured();
      await expect(store.verify('ns/w/r/reads/x.parquet', 12)).rejects.toThrow(
        'never arrived',
      );
    });
  });

  it('is off when the folder cannot be written', async () => {
    const file = path.join(dir, 'file');
    fs.writeFileSync(file, '');
    process.env.WORKFLOW_RESULTS_DIR = path.join(file, 'results');
    expect((await configured()).enabled).toBe(false);
  });
});
