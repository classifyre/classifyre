import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  readTagProblems,
  shownValue,
  suggestedKey,
  tagProblemText,
  TagProblems,
  type TagProblem,
} from './tag-problems';

const cases = JSON.parse(
  readFileSync(
    join(__dirname, '../../../../packages/schemas/src/tag_problem_cases.json'),
    'utf8',
  ),
) as {
  texts: { problem: TagProblem; text: string }[];
  hints: { key: string; keys: string[]; hint: string | null }[];
};

describe('the words for tag problems, the same as in the CLI', () => {
  it.each(cases.texts)('$text', ({ problem, text }) => {
    expect(tagProblemText(problem)).toBe(text);
  });

  it.each(cases.hints)('$key suggests $hint', ({ key, keys, hint }) => {
    expect(suggestedKey(key, keys) ?? null).toBe(hint);
  });

  it('counts a problem once per tag and reason', () => {
    const problems = new TagProblems();
    for (let i = 0; i < 10_000; i += 1)
      problems.add({ reason: 'off', tag: 'department', names: [`t${i}`] });
    expect(problems.list()).toEqual([
      {
        reason: 'off',
        tag: 'department',
        count: 10_000,
        names: ['t0', 't1', 't2'],
      },
    ]);
  });

  it('shows values as Python writes them, and never prints an object', () => {
    expect(shownValue(true)).toBe('True');
    expect(shownValue({ secret: 'x' })).toBe('an object');
    expect(shownValue('x'.repeat(100))).toHaveLength(42);
  });

  it('reads only what it knows from a scan', () => {
    expect(
      readTagProblems([
        { reason: 'off', tag: 'a', count: 2, names: ['x', 7], more: 'y' },
        { reason: 'made up', count: 1 },
        { reason: 'size', tag: 'b', count: 'many' },
        null,
      ]),
    ).toEqual([{ reason: 'off', tag: 'a', count: 2, names: ['x'] }]);
    expect(readTagProblems('no list')).toEqual([]);
  });
});
