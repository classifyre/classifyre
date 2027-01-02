import Ajv2020, { type ErrorObject } from 'ajv/dist/2020';
import {
  compileTagValue,
  EARLIEST,
  expectedTagValue,
  fitsTagSize,
  LATEST,
  storedTagValue,
  tagDefinitionProblems,
  tagPatterns,
  tagValueKeys,
  type JsonSchema,
  type TagDefinition,
  type TagProblem,
  type TagValue,
} from '@workspace/schemas/tag-values';
import { patternProblem } from '../governance/quality-pattern';
import { compileUserPattern } from '../utils/user-pattern';

/**
 * The check of a tag's value in the API (docs/prd/tags/01-model-and-guard.md
 * §4). What a tag may hold is decided in `@workspace/schemas/tag-values`; this
 * runs the compiled schema, with patterns under a time limit.
 */

/**
 * What ajv needs of a regular expression. It keeps one per `toString()`, so
 * without that every pattern of a schema would be the first one.
 */
const regExp = Object.assign(
  (source: string, flags: string) => {
    const pattern = compileUserPattern(source, flags);
    if (!pattern) throw new Error(`Not a regular expression: ${source}`);
    return {
      test: (text: string) => pattern.test(text),
      toString: () => `/${source}/${flags}`,
    };
  },
  { code: 'userPattern' },
);

function newAjv(): Ajv2020 {
  const ajv = new Ajv2020({
    strict: false,
    allErrors: false,
    validateFormats: false,
    code: { regExp },
  });
  const day = (keyword: string, ok: (data: string, limit: string) => boolean) =>
    ajv.addKeyword({
      keyword,
      type: 'string',
      schemaType: 'string',
      validate: (limit: string, data: string) => ok(data, limit),
    });
  day(EARLIEST, (data, limit) => data >= limit);
  day(LATEST, (data, limit) => data <= limit);
  return ajv;
}

export type TagValueCheck =
  | { ok: true; value: TagValue; keys: string[] }
  | { ok: false; message: string };

/** Checks many values of one tag. Compiling costs more than checking. */
export interface TagChecker {
  /** `raw` as a person, an agent or a notebook gave it. */
  check(raw: unknown): TagValueCheck;
}

/** `forNotebook`: a choice may be named by its label too. */
export function tagChecker(
  tag: TagDefinition,
  { forNotebook = false }: { forNotebook?: boolean } = {},
): TagChecker {
  // An ajv of its own: it keeps every schema it compiled.
  const validate = newAjv().compile(compileTagValue(tag, { forNotebook }));
  return {
    check(raw) {
      if (!fitsTagSize(raw))
        return { ok: false, message: 'The value is over 64 KB.' };
      if (!validate(raw)) {
        const detail =
          tag.value?.kind === 'json' ? where(validate.errors?.[0]) : '';
        return {
          ok: false,
          message: `Needs ${expectedTagValue(tag)}${detail}.`,
        };
      }
      const value = storedTagValue(tag, raw) as TagValue;
      return { ok: true, value, keys: tagValueKeys(tag, value) };
    },
  };
}

/** Where a JSON value is wrong. Only of typed tags, whose values are no secret. */
function where(error: ErrorObject | undefined): string {
  if (!error?.message) return '';
  const path = error.instancePath.replace(/^\//, '').replaceAll('/', '.');
  return `: ${path ? `${path} ` : ''}${error.message}`;
}

/** Everything wrong with a definition, by field, for the form and the API. */
export function tagProblems(tag: TagDefinition): TagProblem[] {
  const problems = tagDefinitionProblems(tag);
  if (problems.length) return problems;
  const field = tag.value?.kind === 'json' ? 'json_schema' : 'pattern';
  for (const pattern of tagPatterns(tag)) {
    const problem = patternProblem(pattern);
    if (problem) return [{ path: `value.${field}`, message: problem }];
  }
  let checker: TagChecker;
  try {
    const schema: JsonSchema = compileTagValue(tag);
    if (!newAjv().validateSchema(schema)) throw new Error('not a JSON Schema');
    checker = tagChecker(tag);
  } catch (error) {
    return [
      {
        path: `value.${field}`,
        message: `This is not a JSON Schema that can be used: ${(error as Error).message}`,
      },
    ];
  }
  const example = tag.value?.example;
  if (example !== undefined && example !== null) {
    const result = checker.check(example);
    if (!result.ok)
      return [
        {
          path: 'value.example',
          message: `The example is not a value this tag allows. ${result.message}`,
        },
      ];
  }
  return [];
}
