import { Logger } from '@nestjs/common';
import { compileUserPattern, userPatternProblem } from './user-pattern';

const took = (run: () => void): number => {
  const started = Date.now();
  run();
  return Date.now() - started;
};

describe('patterns people write', () => {
  let warn: jest.SpyInstance;
  beforeEach(() => {
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });
  afterEach(() => jest.restoreAllMocks());

  it('names what is wrong with a pattern', () => {
    expect(userPatternProblem('a+')).toBeNull();
    expect(userPatternProblem('(')).toMatch(/Unterminated group/);
    expect(compileUserPattern('(')).toBeNull();
  });

  // Both ways of running one answer alike, for all syntax JavaScript has.
  it.each([
    ['^[\\w.]+@[\\w.]+\\.(com|de)$', 'anna@example.com', 'anna@example'],
    ['^(\\d{3}-)+\\d{4}$', '123-456-7890', '123-456-'],
    ['^(?!test)(?:[a-z]+ ?)+$', 'real words', 'test words'],
    ['(["\'])(?:a|b)+\\1', `say "abba"`, `say "abba'`],
    ['[)+*]{2}', 'x)+', 'x)y'],
  ])('%s', (source, yes, no) => {
    const pattern = compileUserPattern(source)!;
    expect(pattern.test(yes)).toBe(true);
    expect(pattern.test(no)).toBe(false);
    const long = `${' '.repeat(5000)}`;
    expect(pattern.test(long)).toBe(new RegExp(source).test(long));
  });

  it('keeps flags', () => {
    expect(compileUserPattern('^abc$', 'i')!.test('ABC')).toBe(true);
  });

  it.each([
    ['a repeated group', '^(a+)+$', 40],
    ['a repeated choice', '^(a|a)*$', 40],
    ['optional letters', `^${'a?'.repeat(40)}${'a'.repeat(40)}$`, 39],
    ['many repeats', '^a*a*a*a*a*a*b$', 2000],
  ])('stops %s that would take for ever', (_, source, length) => {
    const pattern = compileUserPattern(source)!;
    const text = `${'a'.repeat(length)}!`;
    expect(took(() => pattern.test(text))).toBeLessThan(2000);
    // Once is enough: a thousand findings must not take a thousand limits.
    expect(
      took(() => {
        for (let i = 0; i < 1000; i += 1) pattern.test(text);
      }),
    ).toBeLessThan(2000);
    // None when this machine was done in time after all.
    expect(warn.mock.calls.length).toBeLessThanOrEqual(1);
  });

  it('says so when it gives up on a pattern', () => {
    const pattern = compileUserPattern('^(a+)+$')!;
    expect(pattern.test(`${'a'.repeat(60)}!`)).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
