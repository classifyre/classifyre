import { DetectorType, Prisma } from '@prisma/client';
import { TermMatcher, termMatcherFor } from '../semantic/term-snapshot';
import { compileUserPattern, type UserPattern } from '../utils/user-pattern';

/** A question's matcher configuration (which findings the query selects). */
export interface InquiryMatchers {
  matchAllSources: boolean;
  sourceIds: string[];
  detectorTypes: DetectorType[];
  customDetectorKeys: string[];
  findingTypes: string[];
  findingTypeRegex: string[];
  /** Regex patterns matched against the finding's matchedContent value. Empty = any. */
  findingValueRegex: string[];
  /**
   * Glossary term keys (SL3 R7.6): the finding must be evidence of one of
   * them. Empty or absent = any. Reading it needs the term snapshot loaded
   * (`ensureTermSnapshot`) before the matcher is built.
   */
  termKeys?: string[];
  /** Whether `termKeys` include their narrower concepts. */
  termsIncludeNarrower?: boolean;
}

/** The minimal finding shape needed to decide a match. */
export interface FindingCandidate {
  /** Needed for manually linked findings in the term dimension. */
  id?: string;
  sourceId: string;
  detectorType: DetectorType;
  findingType: string;
  customDetectorKey?: string | null;
  matchedContent?: string | null;
}

/**
 * Precompiled matcher for a single question. Regexes are compiled once; invalid
 * patterns are skipped defensively (validated on save, but never trust input).
 *
 * A finding matches iff ALL non-empty dimensions match:
 *   source AND detector AND type (exact OR typeRegex) AND valueRegex
 * Empty list for a dimension means "any". The detector dimension is satisfied by
 * either a built-in detectorType or a customDetectorKey -- except that naming
 * custom keys narrows CUSTOM findings rather than widening them: see matches().
 */
/**
 * The in-memory half of the matcher.
 *
 * It has no status and no newness dimension, and must not grow one. Two
 * reasons, both load-bearing:
 *
 *  - Newness is a property of (finding, run anchor), not of (finding, matcher).
 *    This class has no anchor, and `probeMatches`, `unmonitoredFindings` and
 *    `watchedBy` have no meaningful one to give it.
 *  - `watchersForFindings` is fed row shapes that carry no status column at all
 *    (the orphan check in asset.service, retire-out-of-scope's CandidateRow). A
 *    status dimension would let `undefined` decide watch coverage — and that
 *    coverage is the guard stopping a scan auto-resolving cited evidence.
 *
 * Every path that consults this has already been narrowed by `candidateWhere`.
 */
export class CompiledMatcher {
  private readonly matchAllSources: boolean;
  private readonly sourceIds: Set<string>;
  private readonly detectorTypes: Set<string>;
  private readonly customDetectorKeys: Set<string>;
  private readonly findingTypes: Set<string>;
  private readonly typeRegexes: UserPattern[];
  private readonly valueRegexes: UserPattern[];
  private readonly terms: TermMatcher | null;

  constructor(m: InquiryMatchers) {
    this.matchAllSources = m.matchAllSources;
    this.sourceIds = new Set(m.sourceIds);
    this.detectorTypes = new Set<string>(m.detectorTypes);
    this.customDetectorKeys = new Set(m.customDetectorKeys);
    this.findingTypes = new Set(m.findingTypes);
    this.typeRegexes = compilePatterns(m.findingTypeRegex);
    this.valueRegexes = compilePatterns(m.findingValueRegex);
    this.terms = termMatcherFor(m);
  }

  matches(f: FindingCandidate): boolean {
    // 1. Source
    if (!this.matchAllSources && !this.sourceIds.has(f.sourceId)) return false;

    // 2. Detector (built-in type OR custom key)
    const hasDetectorFilter =
      this.detectorTypes.size > 0 || this.customDetectorKeys.size > 0;
    if (hasDetectorFilter) {
      // CUSTOM is the supertype of every custom key, so a plain OR between the
      // two made `detectorTypes: ['CUSTOM']` swallow the key list entirely: the
      // type matched first and every custom finding in the namespace came back.
      // A question asking for one tag key got all of them, silently, with no
      // error to notice. When keys are named they therefore *restrict* CUSTOM
      // findings; other detector types are unaffected and still match by type.
      const keyFilterApplies =
        this.customDetectorKeys.size > 0 && f.detectorType === 'CUSTOM';
      const detectorOk = keyFilterApplies
        ? f.customDetectorKey != null &&
          this.customDetectorKeys.has(f.customDetectorKey)
        : this.detectorTypes.has(f.detectorType) ||
          (f.customDetectorKey != null &&
            this.customDetectorKeys.has(f.customDetectorKey));
      if (!detectorOk) return false;
    }

    // 3. Finding type (exact match OR typeRegex; empty = any)
    const noTypeFilter =
      this.findingTypes.size === 0 && this.typeRegexes.length === 0;
    if (!noTypeFilter) {
      const typeOk =
        this.findingTypes.has(f.findingType) ||
        this.typeRegexes.some((re) => re.test(f.findingType));
      if (!typeOk) return false;
    }

    // 4. Matched-content value regex (all must pass at least one; empty = any)
    if (this.valueRegexes.length > 0) {
      const content = f.matchedContent ?? '';
      if (!this.valueRegexes.some((re) => re.test(content))) return false;
    }

    // 5. Meaning: evidence of one of the named glossary terms (SL3 R7.6).
    if (this.terms && !this.terms.matches(f)) return false;

    return true;
  }
}

/**
 * The SQL half of the same matcher: source, detector and (when safe) exact type.
 *
 * Deliberately in THIS file, next to {@link CompiledMatcher.matches}, and not
 * in the service that calls it. The two halves have to agree dimension for
 * dimension, the old code said so in a comment — and then drifted from its own
 * comment anyway, because the halves lived in different files and nobody read
 * them together. `inquiry-matcher.spec.ts` runs both over the same fixtures so
 * a future divergence fails a test rather than a customer's investigation.
 *
 * The stakes are higher than "coarse prefilter": when no regex dimension is
 * configured this `where` IS the answer — `previewRows` returns a COUNT(*) over
 * it and never consults the matcher — so a divergence returns a wrong *number*,
 * not merely a wide candidate set.
 */
export type CandidateStatusScope = 'OPEN' | 'OPEN_AND_RESOLVED';

export function candidateWhere(
  m: InquiryMatchers,
  scope: CandidateStatusScope = 'OPEN',
): Prisma.FindingWhereInput {
  const hasDetectorFilter =
    m.detectorTypes.length > 0 || m.customDetectorKeys.length > 0;
  // Status is the ONLY dimension the two halves do not share, and it stays out
  // of CompiledMatcher on purpose (see its docblock). The widened scope is for
  // reading retired matches — "what did the latest run take away" — so it names
  // RESOLVED explicitly rather than negating OPEN: FALSE_POSITIVE and IGNORED
  // are an operator's verdict, not a disappearance, and must never be admitted.
  const where: Prisma.FindingWhereInput = {
    status: scope === 'OPEN' ? 'OPEN' : { in: ['OPEN', 'RESOLVED'] },
  };
  if (!m.matchAllSources) where.sourceId = { in: m.sourceIds };
  if (hasDetectorFilter) {
    // Naming custom keys RESTRICTS custom findings rather than widening them:
    // CUSTOM is the supertype of every custom key, so a plain OR let
    // `detectorTypes: ['CUSTOM']` swallow the key list and match every custom
    // finding in the namespace. Mirrors the `keyFilterApplies` branch above.
    const nonCustomTypes = m.detectorTypes.filter(
      (t) => t !== DetectorType.CUSTOM,
    );
    const custom: Prisma.FindingWhereInput[] =
      m.customDetectorKeys.length > 0
        ? [{ customDetectorKey: { in: m.customDetectorKeys } }]
        : m.detectorTypes.includes(DetectorType.CUSTOM)
          ? [{ detectorType: DetectorType.CUSTOM }]
          : [];
    where.OR = [
      ...(nonCustomTypes.length > 0
        ? [{ detectorType: { in: nonCustomTypes } }]
        : []),
      ...custom,
    ];
  }
  // Exact-type SQL prefilter: only safe when there are no type-regexes AND no
  // value-regexes, because either can match a type this list does not name.
  if (
    m.findingTypeRegex.length === 0 &&
    m.findingValueRegex.length === 0 &&
    m.findingTypes.length > 0
  ) {
    where.findingType = { in: m.findingTypes };
  }
  // Term dimension: exact for OUTPUT bindings and manual links, a superset
  // (the output selector) for value and lookup bindings — see exactInWhere.
  const terms = termMatcherFor(m);
  if (terms) where.AND = [terms.where()];
  return where;
}

/**
 * Whether {@link candidateWhere} is the whole answer, so a COUNT over it is
 * the match count. False when a regex or a value-testing term binding has to
 * run in memory.
 */
export function exactInWhere(m: InquiryMatchers): boolean {
  if (m.findingTypeRegex.length > 0 || m.findingValueRegex.length > 0) {
    return false;
  }
  const terms = termMatcherFor(m);
  return !terms || terms.exactInWhere;
}

/** Whether the in-memory half reads `matchedContent`. */
export function needsMatchedContent(m: InquiryMatchers): boolean {
  if (m.findingValueRegex.length > 0) return true;
  const terms = termMatcherFor(m);
  return Boolean(terms?.needsContent);
}

function compilePatterns(patterns: string[]): UserPattern[] {
  return patterns.flatMap((p) => compileUserPattern(p) ?? []);
}
