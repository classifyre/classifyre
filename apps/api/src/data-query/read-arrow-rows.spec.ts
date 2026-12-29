import {
  DateDay,
  Decimal,
  Field,
  List,
  Struct,
  Table,
  TimestampMicrosecond,
  tableToIPC,
  vectorFromArray,
  type DataType,
} from 'apache-arrow';
import { readArrowRows } from './query-run.service';

/** What an assistant reads: MCP query_data and cells get rows this way. */
function read(type: DataType, values: unknown[]): unknown[] {
  const table = new Table({ v: vectorFromArray(values, type) });
  const bytes = Buffer.from(tableToIPC(table, 'stream'));
  return readArrowRows(bytes, 100).rows.map((row) => row.v);
}

const unscaled = (n: bigint) => {
  const raw = BigInt.asUintN(128, n);
  return new Uint32Array(
    [0n, 32n, 64n, 96n].map((shift) => Number((raw >> shift) & 0xffffffffn)),
  );
};

describe('readArrowRows', () => {
  it('keeps the scale of a decimal and quotes it once', () => {
    const money = new Decimal(2, 18, 128);
    expect(
      read(money, [unscaled(1234n), unscaled(-5n), unscaled(200416713n), null]),
    ).toEqual(['12.34', '-0.05', '2004167.13', null]);
  });

  it('reads a sum of integers, a decimal without scale', () => {
    expect(read(new Decimal(0, 38, 128), [unscaled(43n)])).toEqual(['43']);
  });

  it('gives dates and timestamps as ISO text', () => {
    const day = new Date('2026-12-14T00:00:00Z');
    expect(read(new DateDay(), [day])).toEqual(['2026-12-14']);
    const at = new Date('2026-12-14T10:30:00Z');
    expect(read(new TimestampMicrosecond(), [at])).toEqual([
      '2026-12-14T10:30:00.000Z',
    ]);
  });

  it('keeps the scale inside a list and a struct', () => {
    const money = new Decimal(2, 18, 128);
    expect(
      read(new List(new Field('item', money, true)), [[unscaled(1234n)]]),
    ).toEqual([['12.34']]);
    expect(
      read(new Struct([new Field('eur', money, true)]), [
        { eur: unscaled(1234n) },
      ]),
    ).toEqual([{ eur: '12.34' }]);
  });
});
