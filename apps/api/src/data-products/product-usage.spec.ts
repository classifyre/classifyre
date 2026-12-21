import { productUsage, type ReadRow } from './product-usage';

const now = new Date('2026-12-17T15:00:00Z');
const read = (assetId: string, day: string, person: string | null, count = 1) =>
  ({
    assetId,
    day: new Date(`${day}T00:00:00Z`),
    person,
    count,
  }) satisfies ReadRow;

describe('productUsage', () => {
  it('adds up the ports and counts a person once', () => {
    const usage = productUsage(
      ['port-a', 'port-b'],
      [
        read('port-a', '2026-12-17', 'user:ines', 2),
        read('port-b', '2026-12-16', 'user:ines', 3),
        read('port-b', '2026-12-16', 'user:mark'),
        read('other', '2026-12-16', 'user:zoe', 9),
      ],
      3,
      now,
    );
    expect(usage).toEqual({
      days: 3,
      reads: 6,
      readers: 2,
      previous: 0,
      perDay: [0, 4, 2],
    });
  });

  it('keeps the period before apart', () => {
    const usage = productUsage(
      ['p'],
      [
        read('p', '2026-12-15', 'user:a'),
        read('p', '2026-12-14', 'user:b', 5),
        read('p', '2026-12-11', 'user:c', 7),
      ],
      3,
      now,
    );
    expect(usage).toMatchObject({ reads: 1, readers: 1, previous: 5 });
  });

  it('is all zeros without reads, and counts reads by nobody known', () => {
    expect(productUsage([], [], 2, now)).toEqual({
      days: 2,
      reads: 0,
      readers: 0,
      previous: 0,
      perDay: [0, 0],
    });
    expect(
      productUsage(['p'], [read('p', '2026-12-17', null)], 2, now),
    ).toMatchObject({ reads: 1, readers: 0 });
  });
});
