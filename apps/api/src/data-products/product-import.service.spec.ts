import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BadRequestException } from '@nestjs/common';
import { ProductImportService } from './product-import.service';
import type { OssieImportDto } from './product-semantics.dto';
import { ORDERS } from './product-ossie.fixture';
import { EMPTY_SEMANTICS } from './product-semantics';

const EXAMPLES = join(
  __dirname,
  '../../../../docs/prd/semantic_layer/examples',
);
const file = (name: string) => ({
  name,
  content: readFileSync(join(EXAMPLES, name), 'utf8'),
});
const MODEL = file('orders.semantic_model.yaml');
const MAPPING = file('orders.mapping.yaml');
const ONTOLOGY = file('commerce.ontology.yaml');

const PORTS = ORDERS.ports.map((port) => ({
  ...port,
  sqlName: `products.${ORDERS.slug}.${port.portName}`,
}));

function setup() {
  const saveDraft = jest.fn().mockResolvedValue({ draftVersion: 2 });
  const forImport = jest
    .fn()
    .mockResolvedValue({ ports: PORTS, semantics: EMPTY_SEMANTICS });
  const service = new ProductImportService(
    { forImport, saveDraft } as never,
    {
      conceptKeys: () => Promise.resolve(new Map()),
      objects: () => Promise.resolve(new Map()),
      approvedIds: () => Promise.resolve(new Map()),
    } as never,
  );
  const send = (files: OssieImportDto['files'], more = {}) =>
    service.ossie('dp-1', { draftVersion: 1, files, ...more });
  const why = async (files: OssieImportDto['files']) => {
    const error: unknown = await send(files).catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(BadRequestException);
    return (error as BadRequestException).getResponse();
  };
  return { send, why, saveDraft, forImport };
}

describe('Ossie files into a draft', () => {
  it('writes nothing until somebody says so', async () => {
    const { send, saveDraft } = setup();
    const looked = await send([MODEL, MAPPING, ONTOLOGY]);
    expect(looked).toMatchObject({ applied: false, draft: null });
    expect(looked.items.length).toBeGreaterThan(0);
    expect(saveDraft).not.toHaveBeenCalled();
    const done = await send([MODEL], { apply: true });
    expect(done).toMatchObject({ applied: true, draft: { draftVersion: 2 } });
    expect(saveDraft).toHaveBeenCalledWith(
      'dp-1',
      expect.objectContaining({ draftVersion: 1 }),
    );
  });

  it('asks who it is before it reads the file', async () => {
    const { send, forImport } = setup();
    forImport.mockRejectedValue(new Error('may not'));
    await expect(send([{ name: 'x', content: '{{' }])).rejects.toThrow(
      'may not',
    );
  });

  it('names the file that is wrong', async () => {
    const { why } = setup();
    expect(await why([MODEL, { name: 'b.yaml', content: 'a: *b' }])).toEqual(
      expect.objectContaining({ code: 'not_yaml', file: 'b.yaml' }),
    );
    expect(await why([MODEL, { ...MODEL, name: 'again.yaml' }])).toEqual(
      expect.objectContaining({ code: 'twice', file: 'again.yaml' }),
    );
    expect(await why([ONTOLOGY])).toEqual(
      expect.objectContaining({ code: 'no_model' }),
    );
  });

  it('refuses more than a draft holds, together and one by one', async () => {
    const { why } = setup();
    const half = '#'.repeat(3 * 1024 * 1024);
    expect(
      await why([
        { name: 'a', content: half },
        { name: 'b', content: half },
      ]),
    ).toEqual(expect.objectContaining({ code: 'too_large' }));
    const metrics = Array.from(
      { length: 201 },
      (_, at) => `  - {name: m${at}, expression: {sql: COUNT(*)}}`,
    ).join('\n');
    const content = `version: 0.3.0.dev0\nname: x\ndatasets:\n  - {name: a, source: a.b.c}\nmetrics:\n${metrics}\n`;
    expect(await why([{ name: 'many.yaml', content }])).toEqual(
      expect.objectContaining({
        code: 'too_large',
        details: ['A Data Product has at most 200 metrics.'],
      }),
    );
  });
});
