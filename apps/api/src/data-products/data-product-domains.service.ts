import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { GlossaryService } from '../glossary/glossary.service';
import { DOMAIN_SCHEME_KEY } from '../glossary/domain-scheme';
import type { DataProductGlossaryTermDto } from './data-products.dto';

const TERM = { id: true, key: true, term: true } as const;

/** What a product's link to a glossary term says about it. */
export const TERM_ROLE = { domain: 'domain', term: 'term' } as const;

/** The links of a product as it is read: its domains first, in their order. */
export const TERM_LINKS = {
  include: { glossaryTerm: { select: TERM } },
  orderBy: [{ position: 'asc' as const }],
};

/** A product's linked terms, split into its domains and what it is about. */
export function splitTerms(
  links: readonly {
    role: string;
    glossaryTerm: DataProductGlossaryTermDto;
  }[] = [],
): {
  domains: DataProductGlossaryTermDto[];
  glossaryTerms: DataProductGlossaryTermDto[];
} {
  const of = (domain: boolean) =>
    links
      .filter((link) => (link.role === TERM_ROLE.domain) === domain)
      .map(({ glossaryTerm: { id, key, term } }) => ({ id, key, term }));
  return { domains: of(true), glossaryTerms: of(false) };
}

/**
 * The domains Data Products belong to: the glossary's terms in the "Domains"
 * scheme. They are defined, given a steward and ordered in the glossary; here
 * they are listed, picked and started.
 */
@Injectable()
export class DataProductDomainsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly glossary: GlossaryService,
  ) {}

  list(): Promise<DataProductGlossaryTermDto[]> {
    return this.prisma.glossaryTerm.findMany({
      where: {
        scheme: { key: DOMAIN_SCHEME_KEY },
        kind: 'CONCEPT',
        status: { not: 'DEPRECATED' },
      },
      select: TERM,
      orderBy: { term: 'asc' },
    });
  }

  /** The domains with these ids, in the order given; anything else is refused. */
  async resolve(
    ids: readonly string[] | undefined,
  ): Promise<DataProductGlossaryTermDto[]> {
    const wanted = [...new Set((ids ?? []).filter(Boolean))];
    if (!wanted.length) {
      throw new BadRequestException('Pick at least one domain.');
    }
    const found = await this.prisma.glossaryTerm.findMany({
      where: { id: { in: wanted }, scheme: { key: DOMAIN_SCHEME_KEY } },
      select: TERM,
    });
    const byId = new Map(found.map((term) => [term.id, term]));
    return wanted.map((id) => {
      const term = byId.get(id);
      if (!term) {
        throw new BadRequestException(`No domain has the id "${id}".`);
      }
      return term;
    });
  }

  /** The terms with these ids, in the order given; unknown ones are refused. */
  async terms(
    ids: readonly string[] | undefined,
  ): Promise<DataProductGlossaryTermDto[]> {
    const wanted = [...new Set((ids ?? []).filter(Boolean))];
    if (!wanted.length) return [];
    const found = await this.prisma.glossaryTerm.findMany({
      where: { id: { in: wanted } },
      select: TERM,
    });
    const byId = new Map(found.map((term) => [term.id, term]));
    return wanted.map((id) => {
      const term = byId.get(id);
      if (!term) {
        throw new BadRequestException(`No glossary term has the id "${id}".`);
      }
      return term;
    });
  }

  /** Terms by name or key, for callers that have no ids. */
  async termIds(names: readonly string[]): Promise<string[]> {
    const ids: string[] = [];
    for (const name of names) {
      const text = name.trim();
      if (!text) continue;
      const found = await this.prisma.glossaryTerm.findMany({
        where: {
          status: { not: 'DEPRECATED' },
          OR: [
            { term: { equals: text, mode: 'insensitive' } },
            { key: text.toLowerCase() },
          ],
        },
        select: { id: true, key: true, kind: true },
      });
      // A key names one term; a name may be a concept and an entity at once.
      const term =
        found.find((one) => one.key === text.toLowerCase()) ??
        found.find((one) => one.kind === 'CONCEPT') ??
        found[0];
      if (!term) {
        throw new BadRequestException(`The glossary has no term "${text}".`);
      }
      ids.push(term.id);
    }
    return [...new Set(ids)];
  }

  /** A domain by its name or key, if there is one. */
  async find(nameOrKey: string): Promise<DataProductGlossaryTermDto | null> {
    const known = await this.lookup(nameOrKey);
    return known ? { id: known.id, key: known.key, term: known.term } : null;
  }

  /**
   * The domain with this name, started if there is none. It is a draft until
   * someone who approves glossary terms looks at it, unless `approved`.
   */
  async ensure(
    name: string,
    by: { actor: string | null; approved: boolean },
  ): Promise<DataProductGlossaryTermDto> {
    const term = name.trim().replace(/\s+/g, ' ');
    if (!term) throw new BadRequestException('Give the domain a name.');
    const known = await this.lookup(term);
    if (known?.status === 'DEPRECATED') {
      throw new ConflictException(
        `The domain "${known.term}" is deprecated. Reinstate it in the Glossary first.`,
      );
    }
    if (known) return { id: known.id, key: known.key, term: known.term };
    // Someone may have deleted the scheme while it was empty.
    const scheme =
      (await this.prisma.glossaryScheme.findUnique({
        where: { key: DOMAIN_SCHEME_KEY },
        select: { id: true },
      })) ??
      (await this.glossary.upsertScheme({
        key: DOMAIN_SCHEME_KEY,
        name: 'Domains',
        description: 'Business domains Data Products belong to.',
        actor: by.actor ?? undefined,
      }));
    const created = await this.glossary.upsert({
      term,
      kind: 'CONCEPT',
      schemeId: scheme.id,
      status: by.approved ? 'APPROVED' : 'DRAFT',
      origin: 'OPERATOR',
      author: by.actor ?? undefined,
    });
    return { id: created.id, key: created.key, term: created.term };
  }

  private lookup(nameOrKey: string) {
    const text = nameOrKey.trim();
    return this.prisma.glossaryTerm.findFirst({
      where: {
        scheme: { key: DOMAIN_SCHEME_KEY },
        kind: 'CONCEPT',
        OR: [
          { term: { equals: text, mode: 'insensitive' } },
          { key: text.toLowerCase() },
        ],
      },
      select: { ...TERM, status: true },
    });
  }
}
