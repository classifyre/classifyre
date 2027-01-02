import { readFileSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import {
  compileTagValue,
  expectedTagValue,
  storedTagValue,
  tagValueKeys,
  type TagDefinition,
} from '@workspace/schemas/tag-values';
import { tagChecker, tagProblems } from './tag-check';

/**
 * The shared file of good and bad values. The CLI runs the same ones against
 * the same compiled schema (apps/cli/tests/test_tag_values.py), so a tag means
 * the same in the app and in a notebook.
 */
const FILE = path.resolve(
  __dirname,
  '../../../../packages/schemas/src/tag_value_cases.json',
);
interface Case {
  name: string;
  tag: TagDefinition;
  good: unknown[];
  bad: unknown[];
  notebookGood?: unknown[];
  notebookBad?: unknown[];
  compiled: unknown;
  compiledForNotebook?: unknown;
  expects: string;
}
const file = JSON.parse(readFileSync(FILE, 'utf8')) as {
  description: string;
  cases: Case[];
  wrongDefinitions: {
    name: string;
    tag: TagDefinition;
    path: string;
    says: string;
  }[];
};
if (process.env.UPDATE_TAG_CASES) {
  for (const one of file.cases) {
    one.compiled = compileTagValue(one.tag);
    if (one.compiledForNotebook)
      one.compiledForNotebook = compileTagValue(one.tag, { forNotebook: true });
    one.expects = expectedTagValue(one.tag);
  }
  writeFileSync(FILE, `${JSON.stringify(file, null, 1)}\n`);
}

const short = (value: unknown) => JSON.stringify(value)?.slice(0, 60);

describe('what a tag may hold', () => {
  describe.each(file.cases)('$name', (one) => {
    it('compiles to the schema the CLI is tested with', () => {
      expect(compileTagValue(one.tag)).toEqual(one.compiled);
      expect(expectedTagValue(one.tag)).toBe(one.expects);
      if (one.compiledForNotebook)
        expect(compileTagValue(one.tag, { forNotebook: true })).toEqual(
          one.compiledForNotebook,
        );
    });

    it('is a definition without a problem', () => {
      expect(tagProblems(one.tag)).toEqual([]);
    });

    it('takes the good values and refuses the bad ones', () => {
      const checker = tagChecker(one.tag);
      const wrong = [
        ...one.good
          .filter((value) => !checker.check(value).ok)
          .map((value) => `refused ${short(value)}`),
        ...one.bad
          .filter((value) => checker.check(value).ok)
          .map((value) => `took ${short(value)}`),
      ];
      expect(wrong).toEqual([]);
    });

    it('takes what a notebook may write', () => {
      const checker = tagChecker(one.tag, { forNotebook: true });
      const wrong = [
        ...(one.notebookGood ?? one.good).filter((v) => !checker.check(v).ok),
        ...(one.notebookBad ?? []).filter((v) => checker.check(v).ok),
      ];
      expect(wrong).toEqual([]);
    });
  });

  it.each(file.wrongDefinitions)(
    'refuses a definition: $name',
    ({ tag, path: at, says }) => {
      expect(tagProblems(tag)).toContainEqual({
        path: at,
        message: expect.stringContaining(says),
      });
    },
  );

  it.each(['(CC', 'CC)', '*CC', 'CC{3,1}', '[9-0]'])(
    'refuses a pattern no engine can read: %s',
    (pattern) => {
      const problems = [{ path: 'value.pattern' }];
      expect(
        tagProblems({ value: { kind: 'pattern', pattern } }),
      ).toMatchObject(problems);
      const json_schema = { properties: { code: { pattern } } };
      expect(
        tagProblems({ value: { kind: 'json', json_schema } }),
      ).toMatchObject([{ path: 'value.json_schema' }]);
    },
  );

  it('refuses an example the tag does not allow', () => {
    expect(
      tagProblems({
        value: { kind: 'pattern', pattern: 'CC-\\d{4}', example: 'CC-1' },
      }),
    ).toEqual([
      { path: 'value.example', message: expect.stringContaining('CC-1') },
    ]);
  });

  it('says where a JSON value is wrong', () => {
    const tag: TagDefinition = {
      value: {
        kind: 'json',
        json_schema: { properties: { keep: { type: 'string' } } },
      },
    };
    expect(tagChecker(tag).check({ keep: 10 })).toEqual({
      ok: false,
      message:
        'Needs an object that fits its JSON Schema: keep must be string.',
    });
  });

  it('refuses a value over 64 KB before looking at it', () => {
    const tag: TagDefinition = { value: { kind: 'json', json_schema: {} } };
    expect(tagChecker(tag).check({ a: 'x'.repeat(70_000) })).toEqual({
      ok: false,
      message: 'The value is over 64 KB.',
    });
  });

  it('gives up on a slow pattern instead of waiting for it', () => {
    const tag: TagDefinition = {
      value: { kind: 'pattern', pattern: '(a+)+b' },
    };
    const started = Date.now();
    expect(tagChecker(tag).check('a'.repeat(60)).ok).toBe(false);
    expect(Date.now() - started).toBeLessThan(2_000);
  });

  describe('what is stored', () => {
    const regions: TagDefinition = {
      value: {
        kind: 'choice',
        multiple: true,
        options: [
          { key: 'at', label: 'Austria' },
          { key: 'de', label: 'Germany' },
        ],
      },
    };
    it('is the key of a choice, and a list in the order of the choices for several', () => {
      expect(storedTagValue(regions, 'Austria')).toEqual(['at']);
      expect(storedTagValue(regions, ['Germany', 'de', 'at'])).toEqual([
        'at',
        'de',
      ]);
    });
    it('can be found in lower case, and is left out of filters when long or JSON', () => {
      const email: TagDefinition = {
        value: { kind: 'business', type: 'email' },
      };
      expect(tagValueKeys(email, 'Data@Bergfeld.example')).toEqual([
        'data@bergfeld.example',
      ]);
      expect(tagValueKeys(regions, ['at', 'de'])).toEqual(['at', 'de']);
      expect(tagValueKeys({}, 'x'.repeat(201))).toEqual([]);
      expect(
        tagValueKeys({ value: { kind: 'json', json_schema: {} } }, { a: 1 }),
      ).toEqual([]);
    });
  });
});
