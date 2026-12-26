import { Readable } from 'stream';
import { limited } from './workflow-runs.service';

const read = async (rows: Readable): Promise<string> => {
  let text = '';
  for await (const chunk of rows) text += String(chunk);
  return text;
};

describe('the rows a job sends', () => {
  it('pass as they are', async () => {
    expect(await read(limited(Readable.from(['a\n', 'b\n']), 4))).toBe(
      'a\nb\n',
    );
  });

  it('stop at the most a table may be, and the rest is still read', async () => {
    const rows = Readable.from(['aa', 'bb', 'cc', 'dd']);
    await expect(read(limited(rows, 3))).rejects.toThrow('larger than');
    while (!rows.readableEnded) await new Promise(setImmediate);
  });

  it('are never taken for whole when the job went away', async () => {
    const rows = new Readable({ read: () => undefined });
    rows.push('a');
    setTimeout(() => rows.destroy(), 5);
    await expect(read(limited(rows))).rejects.toThrow('cut short');
  });
});
