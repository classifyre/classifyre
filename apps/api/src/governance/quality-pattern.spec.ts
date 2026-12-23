import { patternProblem } from './quality-pattern';

// Each verdict here is DuckDB's own (2.0.1, regexp_matches).
describe('patternProblem', () => {
  it.each([
    '^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$',
    '^[^@\\s]+@[^@\\s]+\\.[a-z]{2,}$',
    '^\\+?[0-9 ()-]{7,20}$',
    '(?i)abc',
    '(?i-s:abc)',
    '(?P<year>\\d{4})-\\d{2}',
    'a+?',
    'a{1000}',
    'a{x}',
    '[]a]',
    '[[:alpha:]-z]',
    '[\\w-\\d]',
    '[a\\]b]',
    '\\p{L}+',
    '\\Qa(b\\E',
    '(|a)',
    '',
  ])('reads %s', (pattern) => {
    expect(patternProblem(pattern)).toBeNull();
  });

  it.each([
    ['^(?!000)\\d{3}$', '(?!'],
    ['(?=a)b', '(?='],
    ['(?<=a)b', '(?<='],
    ['(?<!a)b', '(?<!'],
    ['(?>a)', '(?>'],
    ['(a)\\1', '\\1'],
    ['a++', '++'],
    ['a{2}{3}', '{2}{3}'],
    ['a{1001}', '1000 times'],
    ['a{2,1}', 'backwards'],
    ['[z-a]', 'backwards'],
    ['[a-\\d]', 'a-\\d'],
    ['[[:foo:]]', '[:foo:]'],
    ['*a', 'nothing for *'],
    ['(a', 'parenthesis open'],
    ['a)', 'never opened'],
    ['[a', 'never closed'],
    ['a\\', 'backslash'],
  ])('says why it cannot read %s', (pattern, part) => {
    expect(patternProblem(pattern)).toContain(part);
  });
});
