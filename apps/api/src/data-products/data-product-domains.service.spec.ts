import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  DataProductDomainsService,
  splitTerms,
} from './data-product-domains.service';

const SALES = { id: 'd1', key: 'sales', term: 'Sales', status: 'APPROVED' };

function setup(known: unknown = null, scheme: unknown = { id: 'scheme-1' }) {
  const prisma = {
    glossaryTerm: {
      findFirst: jest.fn(() => Promise.resolve(known)),
      findMany: jest.fn((): Promise<unknown[]> => Promise.resolve([])),
    },
    glossaryScheme: { findUnique: jest.fn(() => Promise.resolve(scheme)) },
  };
  const glossary = {
    upsertScheme: jest.fn(() => Promise.resolve({ id: 'scheme-new' })),
    upsert: jest.fn(({ term }: { term: string }) =>
      Promise.resolve({ id: 'd-new', key: 'new', term, merged: false }),
    ),
  };
  return {
    prisma,
    glossary,
    service: new DataProductDomainsService(prisma as never, glossary as never),
  };
}

describe('DataProductDomainsService', () => {
  it('reuses a domain whatever its spelling, and never changes it', async () => {
    const { service, glossary } = setup(SALES);
    await expect(
      service.ensure('  sales ', { actor: 'user:a', approved: true }),
    ).resolves.toEqual({ id: 'd1', key: 'sales', term: 'Sales' });
    expect(glossary.upsert).not.toHaveBeenCalled();
  });

  it('starts a new one as a glossary concept in the Domains scheme', async () => {
    const { service, glossary } = setup();
    await service.ensure('Customer   service', {
      actor: 'user:a',
      approved: false,
    });
    expect(glossary.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        term: 'Customer service',
        kind: 'CONCEPT',
        schemeId: 'scheme-1',
        status: 'DRAFT',
        author: 'user:a',
      }),
    );
  });

  it('brings the scheme back when someone deleted it', async () => {
    const { service, glossary } = setup(null, null);
    await service.ensure('Sales', { actor: null, approved: true });
    expect(glossary.upsertScheme).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'domains' }),
    );
    expect(glossary.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ schemeId: 'scheme-new', status: 'APPROVED' }),
    );
  });

  it('refuses a deprecated one and an empty name', async () => {
    const { service } = setup({ ...SALES, status: 'DEPRECATED' });
    const by = { actor: null, approved: false };
    await expect(service.ensure('Sales', by)).rejects.toThrow(
      ConflictException,
    );
    await expect(service.ensure('  ', by)).rejects.toThrow(BadRequestException);
  });

  it('keeps the order picked, and refuses none or a term that is no domain', async () => {
    const { service, prisma } = setup();
    prisma.glossaryTerm.findMany.mockResolvedValue([
      { id: 'a', key: 'a', term: 'A' },
      { id: 'b', key: 'b', term: 'B' },
    ]);
    await expect(service.resolve(['b', 'a', 'b'])).resolves.toMatchObject([
      { id: 'b' },
      { id: 'a' },
    ]);
    await expect(service.resolve(['a', 'x'])).rejects.toThrow(/"x"/);
    await expect(service.resolve([])).rejects.toThrow(/at least one/);
  });

  it('splits the links of a product', () => {
    const term = (id: string) => ({ id, key: id, term: id });
    expect(
      splitTerms([
        { role: 'domain', glossaryTerm: term('d') },
        { role: 'term', glossaryTerm: term('t') },
      ]),
    ).toEqual({ domains: [term('d')], glossaryTerms: [term('t')] });
  });
});
