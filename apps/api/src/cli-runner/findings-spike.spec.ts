import { isSpike, stillThere, usualFindings } from './findings-spike';

describe('a sudden rise in findings', () => {
  it('compares with the middle of the last scans', () => {
    expect(usualFindings([])).toBeNull();
    expect(usualFindings([76, 78, 76, 80, 77])).toBe(77);
    expect(usualFindings([284, 76])).toBe(76);
  });

  it('sees a second leak right after the first', () => {
    expect(isSpike(284, usualFindings([284, 78, 76, 76, 76]))).toBe(true);
  });

  it('does not take the end of a leak for another one', () => {
    const cleaned = stillThere({ totalFindings: 283, findingsResolved: 206 });
    expect(cleaned).toBe(77);
    expect(isSpike(cleaned, usualFindings([282, 78, 77, 284, 78]))).toBe(false);
  });

  it('sees a rise from nothing, but not a first scan or a few more', () => {
    expect(isSpike(60, usualFindings([0, 0, 0]))).toBe(true);
    expect(isSpike(60, usualFindings([]))).toBe(false);
    expect(isSpike(20, 0)).toBe(false);
    expect(isSpike(200, 77)).toBe(false);
  });
});
