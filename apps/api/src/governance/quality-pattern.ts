import { userPatternProblem } from '../utils/user-pattern';

const UNREADABLE =
  'Checks read RE2 patterns: no lookahead, lookbehind or back-references.';

/** What may follow `(`: a group, a named group, or flags. */
const GROUP = /^\((?!\?)|^\(\?(:|P<[A-Za-z_]\w*>|[imsU]*(-[imsU]+)?[:)])/;
const REPEAT = /^(?:[*+?]|\{(\d+)(?:,(\d*))?\})/;
/** The letters RE2 gives a meaning after a backslash, everywhere or outside […]. */
const SET_ESCAPES = 'aftnrvxdDsSwWpP';
const ESCAPES = `${SET_ESCAPES}bBAzCQE`;
const NAMED_SETS =
  /^\^?(alnum|alpha|ascii|blank|cntrl|digit|graph|lower|print|punct|space|upper|word|xdigit)$/;
const MOST_REPEATS = 1000;

/**
 * Why the engine could not read `pattern`, or null when it can. DuckDB
 * matches with RE2, which has no lookaround or back-references, and all rules
 * of a table are one query: a pattern it cannot read fails every one of them.
 */
export function patternProblem(pattern: string): string | null {
  const refuse = (part: string) =>
    `The pattern has ${part}, which cannot be checked here. ${UNREADABLE}`;
  let depth = 0;
  // Whether there is something a `*` or `{2}` could repeat.
  let repeatable = false;
  for (let i = 0; i < pattern.length;) {
    const rest = pattern.slice(i);
    const ch = pattern[i];
    if (ch === '\\') {
      const next = pattern[i + 1];
      if (next === undefined) return 'The pattern ends in a backslash.';
      if (!readableEscape(next, ESCAPES)) return refuse(`\\${next}`);
      if (next === 'Q') {
        const end = pattern.indexOf('\\E', i + 2);
        i = end < 0 ? pattern.length : end + 2;
      } else {
        i += 2;
      }
      repeatable = true;
      continue;
    }
    if (ch === '[') {
      const end = classEnd(pattern, i);
      if (end < 0) return 'The pattern has a [ that is never closed.';
      const set = pattern.slice(i, end + 1);
      const odd = unreadableInSet(set);
      if (odd) return refuse(odd);
      if (userPatternProblem(set) !== null) {
        return `The pattern has a range that runs backwards in ${set}.`;
      }
      i = end + 1;
      repeatable = true;
      continue;
    }
    if (ch === '(') {
      const group = GROUP.exec(rest)?.[0];
      if (!group) return refuse(rest.slice(0, rest[2] === '<' ? 4 : 3));
      // `(?i)` sets a flag and opens nothing.
      if (!group.endsWith(')')) depth += 1;
      i += group.length;
      repeatable = false;
      continue;
    }
    if (ch === ')') {
      depth -= 1;
      if (depth < 0) return 'The pattern closes a parenthesis it never opened.';
      i += 1;
      repeatable = true;
      continue;
    }
    const repeat = REPEAT.exec(rest);
    if (repeat) {
      const [whole, low, high] = repeat;
      if (!repeatable) return `The pattern has nothing for ${whole} to repeat.`;
      if (Math.max(Number(low ?? 0), Number(high || 0)) > MOST_REPEATS)
        return `The pattern repeats more than ${MOST_REPEATS} times in ${whole}.`;
      if (high && Number(low) > Number(high))
        return `The pattern has a range that runs backwards in ${whole}.`;
      i += whole.length;
      if (pattern[i] === '?') i += 1; // as few as possible
      const again = REPEAT.exec(pattern.slice(i));
      if (again) return refuse(`${whole}${again[0]}`);
      continue;
    }
    repeatable = ch !== '|';
    i += 1;
  }
  return depth ? 'The pattern leaves a parenthesis open.' : null;
}

function readableEscape(next: string, letters: string): boolean {
  if (next > '\x7f' || /[1-9]/.test(next)) return false;
  return !/[a-z]/i.test(next) || letters.includes(next);
}

/** What RE2 does not read inside `[…]`: an escape, a name, a range to a set. */
function unreadableInSet(set: string): string | null {
  const parts =
    set.replace(/^\[\^?|\]$/g, '').match(/\\.|\[:.*?:\]|./gsu) ?? [];
  const isSet = (part: string) => /^(\\[dDsSwWpP]|\[:.*)$/s.test(part);
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i];
    if (part[0] === '\\' && !readableEscape(part.slice(1), SET_ESCAPES))
      return part;
    if (part.startsWith('[:') && !NAMED_SETS.test(part.slice(2, -2)))
      return part;
    const end = parts[i + 2];
    if (parts[i + 1] === '-' && end && !isSet(part)) {
      if (isSet(end)) return `${part}-${end}`;
      if (end[0] === '\\' && !readableEscape(end.slice(1), SET_ESCAPES))
        return end;
      i += 2;
    }
  }
  return null;
}

/** Where the `[…]` starting at `start` ends, or -1. */
function classEnd(pattern: string, start: number): number {
  let i = start + 1;
  if (pattern[i] === '^') i += 1;
  if (pattern[i] === ']') i += 1; // first, it is itself
  for (; i < pattern.length; i += 1) {
    if (pattern[i] === '\\') i += 1;
    else if (pattern.startsWith('[:', i)) {
      const end = pattern.indexOf(':]', i + 2);
      if (end >= 0) i = end + 1;
    } else if (pattern[i] === ']') return i;
  }
  return -1;
}
