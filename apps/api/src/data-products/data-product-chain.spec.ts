import {
  chainDepth,
  chainProblem,
  chainWarning,
  productsBelow,
} from './data-product-chain';

describe('how long a chain of Data Products gets', () => {
  const upstreamOf = new Map<string, string[]>([
    ['b', ['a']],
    ['c', ['b']],
    ['d', ['c', 'a']],
    ['e', ['d']],
  ]);

  it('is 1 for a port that reads tables only, and grows along the longest path', () => {
    expect(chainDepth([], upstreamOf)).toBe(1);
    expect(chainDepth(['a'], upstreamOf)).toBe(2);
    expect(chainDepth(['c'], upstreamOf)).toBe(4);
    expect(chainDepth(['a', 'e'], upstreamOf)).toBe(6);
  });

  it('warns from 3 and refuses above 5', () => {
    expect(chainWarning(2)).toBeNull();
    expect(chainWarning(3)).toMatch(/chain of 3/);
    expect(chainProblem(5)).toBeNull();
    expect(chainWarning(5)).not.toBeNull();
    expect(chainProblem(6)).toMatch(/at most 5/);
    expect(chainWarning(6)).toBeNull();
  });

  it('does not loop on a cycle', () => {
    expect(
      chainDepth(
        ['x'],
        new Map([
          ['x', ['y']],
          ['y', ['x']],
        ]),
      ),
    ).toBeGreaterThan(1);
  });

  it('counts the products built on a port too, so editing one in the middle cannot make a chain too long', () => {
    // a <- b <- c <- d <- e: b has c, d and e below it.
    expect(productsBelow('b', upstreamOf)).toBe(3);
    expect(productsBelow('e', upstreamOf)).toBe(0);
    expect(productsBelow(undefined, upstreamOf)).toBe(0);
    // b now reads x2, which reads x1: 3 above and with b, 3 below = 6.
    const moved = new Map(upstreamOf).set('x2', ['x1']);
    expect(chainDepth(['x2'], moved) + productsBelow('b', moved)).toBe(6);
  });

  it('does not loop on a cycle below either', () => {
    expect(
      productsBelow(
        'x',
        new Map([
          ['x', ['y']],
          ['y', ['x']],
        ]),
      ),
    ).toBeGreaterThan(0);
  });
});
