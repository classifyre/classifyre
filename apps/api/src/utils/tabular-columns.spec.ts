import { tabularColumnsOf, withTabularColumns } from './tabular-columns';

describe('tabular columns of a finding', () => {
  it('reads the column, the list of columns, or both', () => {
    expect(tabularColumnsOf(null)).toEqual([]);
    expect(tabularColumnsOf({ tabular_column_name: 'Email' })).toEqual([
      'Email',
    ]);
    expect(
      tabularColumnsOf({
        tabular_column_name: 'Email',
        tabular_column_names: ['Billing_Email__c', 'Email', 7, ''],
      }),
    ).toEqual(['Billing_Email__c', 'Email']);
  });

  it('adds the columns an earlier page or run found the value in', () => {
    expect(
      withTabularColumns({ tabular_column_name: 'Billing_Email__c', a: 1 }, [
        'Email',
      ]),
    ).toEqual({
      tabular_column_name: 'Billing_Email__c',
      tabular_column_names: ['Billing_Email__c', 'Email'],
      a: 1,
    });
  });

  it('keeps a known column when the value is next seen outside any cell', () => {
    expect(withTabularColumns(null, ['Email'])).toEqual({
      tabular_column_name: 'Email',
    });
  });

  it('leaves metadata alone when there is nothing to add', () => {
    const metadata = { tabular_column_name: 'Email' };
    expect(withTabularColumns(metadata, ['Email'])).toBe(metadata);
    expect(withTabularColumns(null, [])).toBeNull();
  });
});
