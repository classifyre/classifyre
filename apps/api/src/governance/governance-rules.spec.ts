import { BadRequestException } from '@nestjs/common';
import { governanceAssetSql, governanceAssetWhere } from './governance-filter';
import { columnsOf } from './governance-columns.service';
import {
  canGovern,
  checklist,
  classificationReviewed,
  deriveClassification,
  effectiveRoles,
  effectiveStatus,
  holdsRole,
  judgesWholeTable,
  principalError,
  protectedColumns,
  type RoleRow,
} from './governance-rules';

let seq = 0;
function row(over: Partial<RoleRow>): RoleRow {
  seq += 1;
  return {
    id: `r${seq}`,
    scopeType: 'ASSET',
    scopeId: 'a1',
    role: 'OWNER',
    principalRef: 'user:alice',
    dateIn: new Date(2026, 0, seq),
    dateOut: null,
    replacedByRef: null,
    assignedBy: null,
    removedBy: null,
    ...over,
  };
}

describe('governance rules (GOV R1–R3)', () => {
  describe('principalError', () => {
    it('makes the owner one person', () => {
      expect(principalError('OWNER', 'user:alice')).toBeNull();
      expect(principalError('OWNER', 'group:finance')).toMatch(/one person/);
    });
    it('makes the custodian a team', () => {
      expect(principalError('CUSTODIAN', 'group:platform')).toBeNull();
      expect(principalError('CUSTODIAN', 'user:bob')).toMatch(/group/);
    });
    it('lets a steward be a person or a group', () => {
      expect(principalError('STEWARD', 'user:bob')).toBeNull();
      expect(principalError('STEWARD', 'group:finance')).toBeNull();
    });
    it('refuses tokens, agents and plain names', () => {
      expect(principalError('STEWARD', 'mcp:t1')).not.toBeNull();
      expect(principalError('STEWARD', 'agent:autopilot')).not.toBeNull();
      expect(principalError('STEWARD', 'Alice')).not.toBeNull();
      expect(principalError('OWNER', 'user:alice@mcp:t1')).not.toBeNull();
    });
  });

  describe('effectiveRoles', () => {
    const sourceOwner = row({ scopeType: 'SOURCE', scopeId: 's1' });
    const sourceSteward = row({
      scopeType: 'SOURCE',
      scopeId: 's1',
      role: 'STEWARD',
      principalRef: 'group:finance',
    });
    const sourceCustodian = row({
      scopeType: 'SOURCE',
      scopeId: 's1',
      role: 'CUSTODIAN',
      principalRef: 'group:platform',
    });

    it('inherits every kind from the source when the asset sets none', () => {
      const roles = effectiveRoles(
        [],
        [sourceOwner, sourceSteward, sourceCustodian],
      );
      expect(roles.map((r) => [r.role, r.inherited])).toEqual([
        ['OWNER', true],
        ['STEWARD', true],
        ['CUSTODIAN', true],
      ]);
    });

    it("lets an asset's own role replace the source's, per kind", () => {
      const ownSteward = row({ role: 'STEWARD', principalRef: 'user:bob' });
      const roles = effectiveRoles([ownSteward], [sourceOwner, sourceSteward]);
      expect(roles.map((r) => [r.role, r.principalRef, r.inherited])).toEqual([
        ['OWNER', 'user:alice', true],
        ['STEWARD', 'user:bob', false],
      ]);
    });

    it('ignores ended roles', () => {
      const ended = row({ principalRef: 'user:carol', dateOut: new Date() });
      expect(effectiveRoles([ended], [sourceOwner])).toEqual([
        expect.objectContaining({
          principalRef: 'user:alice',
          inherited: true,
        }),
      ]);
    });
  });

  describe('holdsRole and canGovern', () => {
    const steward = row({ role: 'STEWARD', principalRef: 'group:finance' });
    const owner = row({ principalRef: 'user:alice' });

    it('names a person directly or through a group', () => {
      expect(holdsRole([owner], { actorRef: 'user:alice', groupIds: [] })).toBe(
        true,
      );
      expect(
        holdsRole([steward], { actorRef: 'user:bob', groupIds: ['finance'] }),
      ).toBe(true);
      expect(
        holdsRole([steward], { actorRef: 'user:bob', groupIds: ['sales'] }),
      ).toBe(false);
    });

    it('does not count custodians or ended roles', () => {
      const custodian = row({
        role: 'CUSTODIAN',
        principalRef: 'group:platform',
      });
      const ended = row({ principalRef: 'user:bob', dateOut: new Date() });
      const bob = { actorRef: 'user:bob', groupIds: ['platform'] };
      expect(holdsRole([custodian, ended], bob)).toBe(false);
    });

    it('allows the capability, or an owner or steward, and no one else', () => {
      expect(canGovern({ hasCapability: true, person: null, rows: [] })).toBe(
        true,
      );
      expect(
        canGovern({
          hasCapability: false,
          person: { actorRef: 'user:alice', groupIds: [] },
          rows: [owner],
        }),
      ).toBe(true);
      expect(
        canGovern({
          hasCapability: false,
          person: { actorRef: 'user:mallory', groupIds: [] },
          rows: [owner, steward],
        }),
      ).toBe(false);
      expect(
        canGovern({ hasCapability: false, person: null, rows: [owner] }),
      ).toBe(false);
    });
  });

  describe('effectiveStatus and checklist', () => {
    it('is ungoverned without an owner, whatever was written', () => {
      expect(effectiveStatus({ status: 'ACTIVE' }, false)).toBeNull();
      expect(effectiveStatus(null, true)).toBe('DRAFT');
      expect(effectiveStatus({ status: 'DEPRECATED' }, true)).toBe(
        'DEPRECATED',
      );
    });

    it('lists what is missing', () => {
      const roles = effectiveRoles([row({})], []);
      const items = checklist({
        roles,
        description: '  ',
        approvedTerms: 2,
        status: 'DRAFT',
      });
      expect(Object.fromEntries(items.map((i) => [i.key, i.done]))).toEqual({
        owner: true,
        steward: false,
        description: false,
        meaning: true,
        certified: false,
      });
    });
  });
});

describe('governanceAssetWhere (GOV §5.6)', () => {
  const rows = [
    {
      scopeType: 'ASSET',
      scopeId: 'a1',
      role: 'OWNER',
      principalRef: 'user:alice',
    },
    {
      scopeType: 'SOURCE',
      scopeId: 's1',
      role: 'OWNER',
      principalRef: 'user:bob',
    },
    {
      scopeType: 'SOURCE',
      scopeId: 's2',
      role: 'STEWARD',
      principalRef: 'group:finance',
    },
  ];
  const db = {
    governanceRole: {
      findMany: jest.fn(({ where }: { where: Record<string, unknown> }) =>
        Promise.resolve(
          rows.filter((r) => {
            if (where.role && r.role !== where.role) return false;
            if (where.scopeType && r.scopeType !== where.scopeType)
              return false;
            const refs = (where.principalRef as { in?: string[] } | undefined)
              ?.in;
            if (refs && !refs.includes(r.principalRef)) return false;
            return true;
          }),
        ),
      ),
    },
  } as never;

  it('is null without governance filters', async () => {
    expect(await governanceAssetWhere(db, {}, null)).toBeNull();
  });

  it('splits owned and ungoverned by asset and source owners', async () => {
    expect(
      await governanceAssetWhere(db, { governance: 'governed' }, null),
    ).toEqual({
      AND: [
        {
          OR: [{ id: { in: ['a1'] } }, { sourceId: { in: ['s1'] } }],
        },
      ],
    });
    expect(
      await governanceAssetWhere(db, { governance: 'ungoverned' }, null),
    ).toEqual({
      AND: [
        {
          AND: [{ id: { notIn: ['a1'] } }, { sourceId: { notIn: ['s1'] } }],
        },
      ],
    });
  });

  it("gives a source's owner the assets without an owner of their own", async () => {
    expect(
      await governanceAssetWhere(db, { ownerRef: 'user:bob' }, null),
    ).toEqual({
      AND: [
        {
          OR: [
            { id: { in: [] } },
            {
              AND: [{ sourceId: { in: ['s1'] } }, { id: { notIn: ['a1'] } }],
            },
          ],
        },
      ],
    });
  });

  it('reads `me` as the person, and their groups for stewards', async () => {
    const where = await governanceAssetWhere(
      db,
      { stewardRef: 'me' },
      { actorRef: 'user:carol', groupIds: ['finance'] },
    );
    expect(where).toEqual({
      AND: [{ OR: [{ id: { in: [] } }, { sourceId: { in: ['s2'] } }] }],
    });
  });

  it('narrows the governed to those failing quality, in both forms', async () => {
    const where = await governanceAssetWhere(
      db,
      { governance: 'governed', quality: 'failing' },
      null,
    );
    expect(where).toEqual({
      AND: expect.arrayContaining([
        {
          findings: { some: { detectorType: 'QUALITY', status: 'OPEN' } },
        },
      ]),
    });
    expect((where as { AND: unknown[] }).AND).toHaveLength(2);
    const sql = await governanceAssetSql(
      db,
      { governance: 'governed', quality: 'failing' },
      null,
    );
    expect(sql?.sql).toContain("qf.detector_type = 'QUALITY'");
    expect(sql?.sql).toContain('a.source_id = ANY(');
    await expect(
      governanceAssetWhere(db, { quality: 'passing' }, null),
    ).rejects.toThrow(/quality is failing/);
  });

  it('refuses unknown values and `me` without a person', async () => {
    await expect(
      governanceAssetWhere(db, { governance: 'owned' }, null),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      governanceAssetWhere(db, { ownerRef: 'me' }, null),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('column classification (GOV R6)', () => {
  const group = (detectorType: string, findingType: string) => ({
    detectorType,
    findingType,
    count: 1,
    maxSeverity: 'HIGH',
  });

  it('derives the most guarded label the findings give', () => {
    expect(deriveClassification([])).toBeNull();
    expect(deriveClassification([group('PII', 'EMAIL_ADDRESS')])).toBe(
      'personal',
    );
    expect(
      deriveClassification([
        group('PII', 'EMAIL_ADDRESS'),
        group('PII', 'iban_code'),
      ]),
    ).toBe('sensitive');
    expect(
      deriveClassification([
        group('PII', 'CREDIT_CARD'),
        group('SECRETS', 'aws_access_key'),
      ]),
    ).toBe('secret');
    expect(deriveClassification([group('CUSTOM', 'tag:legal_hold')])).toBe(
      null,
    );
  });

  it("uses a custom detector's level, the strictest winning", () => {
    const custom = (detectorLevel: string | null) => ({
      ...group('CUSTOM', 'regex:bank_change_code'),
      detectorLevel,
    });
    expect(deriveClassification([custom(null)])).toBeNull();
    expect(deriveClassification([custom('confidential')])).toBe('confidential');
    expect(deriveClassification([custom('secret')])).toBe('secret');
    expect(
      deriveClassification([
        custom('sensitive'),
        group('PII', 'EMAIL_ADDRESS'),
      ]),
    ).toBe('sensitive');
    expect(
      deriveClassification([
        custom('confidential'),
        group('PII', 'EMAIL_ADDRESS'),
      ]),
    ).toBe('personal');
    // Not a level a detector can have: ignored, never trusted.
    expect(deriveClassification([custom('public')])).toBeNull();
    // A level is only ever a custom detector's.
    expect(
      deriveClassification([
        { ...group('PII', 'EMAIL_ADDRESS'), detectorLevel: 'secret' },
      ]),
    ).toBe('personal');
  });

  it('classifies European national ids as sensitive, like US ones (GOV §5)', () => {
    for (const type of [
      'AT_SVNR',
      'DE_TAX_ID',
      'CH_AHV',
      'PL_PESEL',
      'FI_PERSONAL_IDENTITY_CODE',
      'ES_NIF',
      'ES_NIE',
      'IT_FISCAL_CODE',
      'IT_PASSPORT',
      'IT_IDENTITY_CARD',
      'EU_NATIONAL_ID',
    ]) {
      expect(deriveClassification([group('PII', type)])).toBe('sensitive');
    }
    // Company and vehicle registrations are not a person's identifier.
    for (const type of ['IT_VAT_CODE', 'AU_ABN', 'SG_UEN']) {
      expect(deriveClassification([group('PII', type)])).toBe('personal');
    }
  });

  it('counts a column reviewed only when findings classify it', () => {
    expect(
      classificationReviewed([
        { derived: null, reviewedAt: null },
        { derived: 'personal', reviewedAt: new Date() },
      ]),
    ).toBe(true);
    expect(
      classificationReviewed([{ derived: 'personal', reviewedAt: null }]),
    ).toBe(false);
  });

  it('adds the checklist item only for assets with columns', () => {
    const base = {
      roles: [],
      description: null,
      approvedTerms: 0,
      status: null,
    };
    expect(checklist(base).map((item) => item.key)).not.toContain(
      'classification',
    );
    expect(
      checklist({ ...base, classificationReviewed: false }).find(
        (item) => item.key === 'classification',
      ),
    ).toEqual({ key: 'classification', done: false });
  });
});

describe('columnsOf', () => {
  it('reads [{name, type}], plain names, and skips duplicates', () => {
    expect(
      columnsOf({
        columns: [
          { name: 'id', type: 'long' },
          'email',
          { name: 'id', type: 'int' },
          { type: 'x' },
        ],
      }),
    ).toEqual([
      { name: 'id', type: 'long' },
      { name: 'email', type: '' },
    ]);
    expect(columnsOf(null)).toEqual([]);
  });
});

describe('governanceAssetSql (the charts and dashboard twin)', () => {
  const db = {
    governanceRole: {
      findMany: jest.fn(({ where }: { where: Record<string, unknown> }) =>
        Promise.resolve(
          [
            {
              scopeType: 'ASSET',
              scopeId: 'a1',
              role: 'OWNER',
              principalRef: 'user:alice',
            },
            {
              scopeType: 'SOURCE',
              scopeId: 's1',
              role: 'OWNER',
              principalRef: 'user:bob',
            },
          ].filter((r) => !where.role || r.role === where.role),
        ),
      ),
    },
  } as never;

  it('is null without governance filters', async () => {
    expect(await governanceAssetSql(db, {}, null)).toBeNull();
  });

  it('matches owned assets by asset or source, and negates for ungoverned', async () => {
    const governed = await governanceAssetSql(
      db,
      { governance: 'governed' },
      null,
    );
    expect(governed?.sql).toContain('a.id = ANY(');
    expect(governed?.values).toEqual([['a1'], ['s1']]);
    const ungoverned = await governanceAssetSql(
      db,
      { governance: 'ungoverned' },
      null,
    );
    expect(ungoverned?.sql.startsWith('NOT (')).toBe(true);
  });

  it('reads failing from open QUALITY findings, on the alias asked for', async () => {
    const failing = await governanceAssetSql(
      db,
      { governance: 'failing' },
      null,
      'fa',
    );
    expect(failing?.sql).toContain(
      "qf.asset_id = fa.id AND qf.detector_type = 'QUALITY'",
    );
  });

  it('reads responsible as owner or steward of the person and their groups', async () => {
    const sql = await governanceAssetSql(
      db,
      { responsibleRef: 'me' },
      { actorRef: 'user:alice', groupIds: ['g1'] },
    );
    expect(sql?.sql).toContain('a.source_id = ANY(');
    const call = (
      db as unknown as { governanceRole: { findMany: jest.Mock } }
    ).governanceRole.findMany.mock.calls.at(-1)?.[0];
    expect(call.where).toMatchObject({
      role: { in: ['OWNER', 'STEWARD'] },
      principalRef: { in: ['user:alice', 'group:g1'] },
    });
  });

  it('rejects an unknown filter and `me` without a person', async () => {
    await expect(
      governanceAssetSql(db, { governance: 'nope' }, null),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      governanceAssetSql(db, { ownerRef: 'me' }, null),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('which columns a finding protects (GOV §5.1)', () => {
  const table = ['Id', 'Name', 'Notes'];
  const ai = { type: 'LLM' };
  const protects = (over: Partial<Parameters<typeof protectedColumns>[0]>) =>
    protectedColumns(
      {
        column: null,
        detectorLevel: 'sensitive',
        detectorColumns: [],
        detectorSchema: ai,
        ...over,
      },
      table,
    );

  it.each([
    ['LLM', true],
    ['DECISION', true],
    ['TEXT_CLASSIFICATION', true],
    ['TAG', true],
    ['CODE_DETECTOR', true],
    ['REGEX', false],
    ['regex', false],
    ['GLINER2', true],
    ['gliner2', true],
    [undefined, true],
  ])('%s without entities judges whole tables: %s', (type, want) => {
    expect(judgesWholeTable({ type })).toBe(want);
  });

  it('a GLiNER detector that finds entities does not', () => {
    const entities = { competitor: { description: 'A rival' } };
    expect(judgesWholeTable({ type: 'GLINER2', entities })).toBe(false);
    expect(judgesWholeTable({ entities })).toBe(false);
    expect(judgesWholeTable({ type: 'GLINER2', entities: {} })).toBe(true);
    expect(judgesWholeTable({ type: 'GLINER2', entities: null })).toBe(true);
  });

  it('is the column a finding names, whatever the detector lists', () => {
    expect(protects({ column: 'Name' })).toEqual(['Name']);
    expect(protects({ column: 'Name', detectorColumns: ['Notes'] })).toEqual([
      'Name',
    ]);
    // Also a built-in detector's.
    expect(
      protects({ column: 'Name', detectorLevel: null, detectorSchema: null }),
    ).toEqual(['Name']);
  });

  it('is every column for a finding about the whole table', () => {
    expect(protects({})).toEqual(table);
    expect(protects({ detectorColumns: null })).toEqual(table);
  });

  it('is only the listed columns, whatever their case', () => {
    expect(protects({ detectorColumns: ['notes', 'salary'] })).toEqual([
      'Notes',
    ]);
  });

  it('is every column where a table has none of the listed ones', () => {
    expect(protects({ detectorColumns: ['salary'] })).toEqual(table);
  });

  it('is none without a level, or for a match outside any cell', () => {
    expect(protects({ detectorLevel: null })).toEqual([]);
    expect(protects({ detectorLevel: 'public' })).toEqual([]);
    expect(protects({ detectorSchema: { type: 'REGEX' } })).toEqual([]);
    expect(protects({ detectorSchema: null })).toEqual([]);
  });
});
