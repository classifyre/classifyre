import { trimBothOf, trimEndOf } from './trim-ends';

describe('trimming the ends of a text', () => {
  it.each([
    ['__a_b__', 'a_b', '__a_b'],
    ['____', '', ''],
    ['', '', ''],
    ['a', 'a', 'a'],
  ])('%j', (text, both, end) => {
    expect(trimBothOf(text, /_/)).toBe(both);
    expect(trimEndOf(text, /_/)).toBe(end);
  });

  it('takes a class of characters', () => {
    expect(trimEndOf('SELECT 1 ; \n;', /[;\s]/)).toBe('SELECT 1');
  });

  it('refuses a list where a text belongs', () => {
    const twice = ['a_', 'b_'] as unknown as string;
    expect(() => trimEndOf(twice, /_/)).toThrow(TypeError);
    expect(() => trimBothOf(twice, /_/)).toThrow(TypeError);
  });

  it('takes no longer for a long run in the middle', () => {
    const text = `a${'_'.repeat(500_000)}b`;
    const started = Date.now();
    expect(trimBothOf(text, /_/)).toHaveLength(text.length);
    expect(Date.now() - started).toBeLessThan(1000);
  });
});
