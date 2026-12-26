import { Logger } from '@nestjs/common';
import * as vm from 'node:vm';

/**
 * Regular expressions people write themselves: inquiry matchers, case filters,
 * correlation exclusions.
 *
 * JavaScript tries every way a pattern can match, which for `^(a+)+$` and forty
 * letters is longer than anyone waits, and meanwhile the process answers
 * nobody. So a pattern whose worst case is small for this text simply runs, and
 * any other runs with a time limit. The limit costs a fraction of a
 * millisecond per text, which is why not everything runs under it.
 */

/** Steps a pattern may need at worst and still run without a limit. */
const FREE_STEPS = 1e7;
const LIMIT_MS = 100;

const logger = new Logger('UserPattern');
const script = new vm.Script('pattern.test(text)');

export interface UserPattern {
  test(text: string): boolean;
}

/** Why the pattern is not a regular expression, or null when it is one. */
export function userPatternProblem(
  source: string,
  flags?: string,
): string | null {
  try {
    new RegExp(source, flags);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

/** Null when the pattern is not a regular expression. */
export function compileUserPattern(
  source: string,
  flags?: string,
): UserPattern | null {
  if (userPatternProblem(source, flags) !== null) return null;
  const pattern = new RegExp(source, flags);
  const worst = worstCase(source);
  let context: vm.Context | null = null;
  let tooSlow = false;

  return {
    test(text) {
      if (worst(text.length) <= FREE_STEPS) return pattern.test(text);
      // Given up on: with the same pattern the next text would take as long.
      if (tooSlow) return false;
      context ??= vm.createContext({ pattern, text });
      context.text = text;
      try {
        return Boolean(script.runInContext(context, { timeout: LIMIT_MS }));
      } catch (error) {
        if (
          (error as NodeJS.ErrnoException).code !==
          'ERR_SCRIPT_EXECUTION_TIMEOUT'
        )
          throw error;
        tooSlow = true;
        logger.warn(
          `Pattern takes longer than ${LIMIT_MS} ms on ${text.length} characters and matches nothing further: ${source}`,
        );
        return false;
      }
    },
  };
}

/**
 * An upper bound for the steps on a text of some length: each repeat may stop
 * at any character, each `|` doubles the ways, and the match may start
 * anywhere. A repeated group can multiply all that by itself, so there is no
 * bound for it.
 */
function worstCase(source: string): (length: number) => number {
  // Escapes and sets stand for one character each, whatever is in them.
  const plain = source
    .replace(/\\[^]/g, 'x')
    .replace(/\[[^\]]*\]/g, 'x')
    // `(?:`, `(?=`, `(?<name>`: their `?` repeats nothing.
    .replace(/\(\?/g, '(');
  if (/\)(?:[*+]|\{)/.test(plain)) return () => Infinity;
  const repeats = plain.match(/[*+?]|\{\d*,\d*\}/g)?.length ?? 0;
  const choices = plain.match(/\|/g)?.length ?? 0;
  return (length) => (length + 1) ** (repeats + 1) * 2 ** choices;
}
