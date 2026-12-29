import {
  nextVersion,
  parseVersionPorts,
  sameSql,
  versionPortName,
  versionState,
} from './product-versions';

describe('product versions', () => {
  it('numbers after the highest version, not after the main one', () => {
    expect(nextVersion([], 'major')).toBe('1.0.0');
    expect(nextVersion(['1.0.0', '1.10.0', '1.9.0'], 'minor')).toBe('1.11.0');
    expect(nextVersion(['2.0.0', '1.4.0'], 'major')).toBe('3.0.0');
  });

  it('gives a version its own address', () => {
    expect(versionPortName('orders', '1.2.0')).toBe('orders_v1_2_0');
  });

  it('tells the main version by the product, not by its status', () => {
    const v = { version: '1.0.0', status: 'served' };
    expect(versionState(v, '1.0.0')).toBe('main');
    expect(versionState(v, '1.1.0')).toBe('available');
    expect(versionState({ ...v, status: 'retired' }, '1.1.0')).toBe('retired');
  });

  it('reads snapshots written before versions kept their SQL', () => {
    expect(
      parseVersionPorts({
        outputPorts: [
          { id: 'p1', portName: 'main', columns: null, inputs: ['a', 3] },
          { portName: 'no id' },
        ],
      }),
    ).toEqual([
      {
        id: 'p1',
        portName: 'main',
        displayName: 'main',
        description: '',
        portType: 'live_sql',
        revision: 1,
        sql: null,
        columns: [],
        inputs: ['a'],
      },
    ]);
    expect(parseVersionPorts(null)).toEqual([]);
  });

  it('does not take a final semicolon for a change', () => {
    expect(sameSql('SELECT 1;\n', ' SELECT 1')).toBe(true);
    expect(sameSql('SELECT 1', 'SELECT 2')).toBe(false);
  });
});
