import { groupRowsOf, rowProblems } from './data-product-input-rows';

describe('rows the owning group reads of a Data Product Input Port', () => {
  it('is all without filtering, or with a rule without conditions', () => {
    expect(groupRowsOf({})).toBe('all');
    expect(groupRowsOf({ rowFilter: { anyOf: [[]] } })).toBe('all');
    expect(
      groupRowsOf({
        rowFilter: {
          anyOf: [[], [{ column: 'region', op: 'in', values: ['DACH'] }]],
        },
      }),
    ).toBe('all');
  });

  it('is filtered when a rule with conditions selects its rows', () => {
    expect(
      groupRowsOf({
        rowFilter: {
          anyOf: [[{ column: 'region', op: 'in', values: ['DACH'] }]],
        },
      }),
    ).toBe('filtered');
  });

  it('is none when filtering is on and no rule matches the group (fails closed)', () => {
    expect(groupRowsOf({ rowFilter: { anyOf: [] } })).toBe('none');
  });

  it('is null without a group catalog entry', () => {
    expect(groupRowsOf(undefined)).toBeNull();
  });

  it('names every input the owning group reads no row of, blocking publication', () => {
    expect(
      rowProblems([
        { sqlName: 'crm.contacts', groupRows: 'none' },
        { sqlName: 'loyalty.members', groupRows: 'all' },
        { sqlName: 'sf.contact', groupRows: 'none' },
        { sqlName: 'sf.opportunity', groupRows: 'filtered' },
      ]),
    ).toEqual([
      "The owning group reads no row of crm.contacts, sf.contact: row filtering is on there and no rule matches the group. Add one in the table's Rows step, or pick another owning group.",
    ]);
    expect(rowProblems([{ sqlName: 'x', groupRows: 'filtered' }])).toEqual([]);
  });
});
