import { inflateRawSync } from 'node:zlib';
import { conceptNames, toOntology } from '../glossary/glossary-ossie';
import { ProductExportService } from './product-export.service';
import type { OssieProduct } from './product-ossie';
import { COMMERCE, ORDERS } from './product-ossie.fixture';
import { EMPTY_SEMANTICS } from './product-semantics';

/** name → text of every file. */
function unzip(zip: Buffer): Record<string, string> {
  const out: Record<string, string> = {};
  for (let at = 0; zip.readUInt32LE(at) === 0x04034b50;) {
    const size = zip.readUInt32LE(at + 18);
    const nameEnd = at + 30 + zip.readUInt16LE(at + 26);
    const start = nameEnd + zip.readUInt16LE(at + 28);
    out[zip.toString('utf8', at + 30, nameEnd)] = inflateRawSync(
      zip.subarray(start, start + size),
    ).toString();
    at = start + size;
  }
  return out;
}

function setup(product: Partial<OssieProduct> = {}, seesAll = true) {
  const exported = { ...ORDERS, ...product };
  const exportOdps = jest
    .fn()
    .mockResolvedValue({ yaml: 'odps', manifest: {} });
  const exportContract = jest.fn().mockResolvedValue({ contract: { id: 'c' } });
  const restrictedColumns = jest.fn().mockResolvedValue(['region']);
  const service = new ProductExportService(
    {
      exportOdps,
      workspaceSlug: () => 'acme',
      get: jest.fn().mockResolvedValue({
        slug: exported.slug,
        outputPorts: [
          ...exported.ports.map(({ id, portName }) => ({
            id,
            portName,
            backingAssetId: `asset-${id}`,
          })),
          { id: 'wip', portName: 'wip', backingAssetId: null },
        ],
      }),
    } as never,
    {
      forExport: jest.fn().mockResolvedValue({ product: exported, seesAll }),
    } as never,
    {
      ontologyOf: (
        ids: string[],
        isMeant: () => boolean,
        fallbackName: string,
      ) =>
        Promise.resolve({
          ...toOntology({
            name: ids.length ? 'commerce' : fallbackName,
            model: COMMERCE,
            names: conceptNames(COMMERCE),
            wanted: ids.map((id) => COMMERCE.terms.get(id)!),
            isMeant,
          }),
          conceptOf: conceptNames(COMMERCE),
        }),
    } as never,
    { exportContract, restrictedColumns } as never,
  );
  return { service, exportOdps, exportContract, restrictedColumns };
}

it('puts the Ossie files beside the contracts, and the ODPS file names them', async () => {
  const { service, exportOdps, exportContract } = setup();
  const { fileName, content } = await service.bundle('dp');
  expect(fileName).toBe('orders.zip');
  const files = unzip(content);
  expect(Object.keys(files)).toEqual([
    'product.odps.yaml',
    'contracts/order_lines.odcs.yaml',
    'contracts/returns.odcs.yaml',
    'contracts/customers.odcs.yaml',
    'semantics/orders.semantic_model.yaml',
    'ontology/commerce.ontology.yaml',
    'mappings/orders.mapping.yaml',
  ]);
  expect(files['mappings/orders.mapping.yaml']).toContain(
    'iri: ../semantics/orders.semantic_model.yaml',
  );
  expect(exportOdps).toHaveBeenCalledWith('dp', undefined, {
    semanticModel: 'semantics/orders.semantic_model.yaml',
    hidden: new Map(),
  });
  expect(exportContract).toHaveBeenCalledWith(
    'asset-lines',
    undefined,
    undefined,
  );
});

it('has no Ossie files without metrics, keys, links or objects', async () => {
  const { service, exportOdps } = setup({ semantics: EMPTY_SEMANTICS });
  expect((await service.ossie('dp')).files).toEqual([]);
  expect(Object.keys(unzip((await service.bundle('dp')).content))).toHaveLength(
    4,
  );
  expect(exportOdps.mock.calls[0][2].semanticModel).toBeUndefined();
});

it('has only the semantic model in the older format', async () => {
  const { files } = await setup().service.ossie('dp', { format: '0.1' });
  expect(files.map(({ kind }) => kind)).toEqual(['semantic_model']);
  expect(files[0].yaml).toMatch(/^version: 0\.1\.1\nsemantic_model:\n/);
});

it('tells every file which columns not to name', async () => {
  const { service, exportOdps, exportContract, restrictedColumns } = setup(
    {
      // Reads the order lines without their amounts, and not the customers.
      sees: (port, column) => port !== 'customers' && column !== 'net_amount',
    },
    false,
  );
  const files = unzip((await service.bundle('dp')).content);
  expect(JSON.stringify(files)).not.toMatch(
    /net_amount|region|- customers|customers\.c/,
  );
  expect(exportContract.mock.calls.map((call) => call[2])).toEqual([
    ['net_amount'],
    [],
    // Without access: what is kept from most people. The rest is on the page.
    ['region'],
  ]);
  expect(restrictedColumns.mock.calls).toEqual([['asset-customers']]);
  expect(exportOdps.mock.calls[0][2].hidden).toEqual(
    new Map([
      ['lines', ['net_amount']],
      ['returns', []],
      ['customers', ['region']],
    ]),
  );
  expect((await service.ossie('dp')).leftOut).toEqual({
    tables: 1,
    columns: 1,
    links: 2,
    metrics: 2,
    objects: 0,
    properties: 0,
    dialects: 0,
  });
});
