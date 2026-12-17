import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { validateOdcs, validateOdps } from './bitol';
import { zipFiles } from './zip';

describe('official Bitol schemas', () => {
  it('accept the smallest valid documents', () => {
    expect(
      validateOdps({ apiVersion: 'v1.1.0', kind: 'DataProduct', id: 'p' }),
    ).toEqual([]);
    expect(
      validateOdcs({
        apiVersion: 'v3.2.0',
        kind: 'DataContract',
        id: 'c',
        version: '1.0.0',
        status: 'active',
      }),
    ).toEqual([]);
  });

  it('name what is wrong in words', () => {
    expect(
      validateOdps({
        apiVersion: 'v1.1.0',
        kind: 'DataProduct',
        id: 'p',
        outputPorts: [{ name: 'main', server: {} }],
      }),
    ).toEqual(['outputPorts.0: "server" is not allowed']);
  });
});

describe('zipFiles', () => {
  it('writes an archive other tools read, with UTF-8 names', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'zip-'));
    const file = path.join(dir, 'bundle.zip');
    writeFileSync(
      file,
      zipFiles([
        { name: 'a.yaml', content: 'name: Größe\n' },
        { name: 'contracts/größe.yaml', content: 'x'.repeat(5000) },
      ]),
    );
    const script =
      'import sys,zipfile,json;z=zipfile.ZipFile(sys.argv[1]);print(json.dumps([z.testzip(),{n:z.read(n).decode() for n in z.namelist()}]))';
    const [bad, files] = JSON.parse(
      execFileSync('python3', ['-c', script, file], { encoding: 'utf8' }),
    ) as [string | null, Record<string, string>];
    expect(bad).toBeNull();
    expect(files['a.yaml']).toBe('name: Größe\n');
    expect(files['contracts/größe.yaml']).toHaveLength(5000);
    expect(readFileSync(file).subarray(0, 2).toString()).toBe('PK');
  });
});
