import { readdirSync, readFileSync } from 'fs';
import * as path from 'path';
import { WorkspaceFilesService } from './workspace-files.service';

const workspace = {
  id: 'ns-1',
  schemaName: 'ns_acme',
  sourceIds: ['s1'],
  places: [],
};

describe('the files of a workspace that goes', () => {
  it('are deleted everywhere, also when one place fails, which is said', async () => {
    const files = new WorkspaceFilesService();
    const logs = jest.fn().mockResolvedValue(undefined);
    files.register('uploads', () => Promise.reject(new Error('no storage')));
    files.register('scan logs', logs);
    await expect(files.deleteAll(workspace)).rejects.toThrow(
      /uploads: Error: no storage/,
    );
    expect(logs).toHaveBeenCalledWith(workspace);
  });

  it('are known: whoever opens object storage registers its files', () => {
    const root = path.resolve(__dirname, '..');
    const opens = (readdirSync(root, { recursive: true }) as string[])
      .filter((file) => file.endsWith('.ts') && !file.endsWith('.spec.ts'))
      .map((file) => ({
        file,
        code: readFileSync(path.join(root, file), 'utf8'),
      }))
      .filter(
        ({ code }) =>
          /=\s+createS3ClientFromEnv\(\)|storage: StorageService,/.test(code) &&
          // Decides who may use it; keeps nothing itself.
          !code.includes('class StorageAccessService'),
      );
    expect(opens.map(({ file }) => file).sort()).toEqual([
      'cli-runner/runner-log-storage.service.ts',
      'source-file-storage.service.ts',
      'workflows/workflow-result.store.ts',
    ]);
    for (const { file, code } of opens) {
      expect([file, /workspaceFiles\?*\.register\(/.test(code)]).toEqual([
        file,
        true,
      ]);
    }
  });
});
