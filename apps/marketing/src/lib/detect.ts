/**
 * The scan box on the home page: a handful of patterns, checked in the
 * visitor's browser. It shows the idea of Classifyre's detectors (read the
 * value, then prove it), it is not the detectors themselves.
 */

export const FINDING_KINDS = [
  "iban",
  "card",
  "email",
  "phone",
  "ssn",
  "cloudKey",
  "token",
  "password",
] as const;
export type FindingKind = (typeof FINDING_KINDS)[number];

export interface Finding {
  kind: FindingKind;
  start: number;
  end: number;
  /** `false`: has the shape, but its check digits are wrong. */
  valid: boolean;
}

/** Length of an IBAN by country. */
const IBAN_LENGTH: Record<string, number> = {
  AT: 20,
  BE: 16,
  CH: 21,
  CZ: 24,
  DE: 22,
  DK: 18,
  ES: 24,
  FI: 18,
  FR: 27,
  GB: 22,
  HU: 28,
  IE: 22,
  IT: 27,
  LI: 21,
  LU: 20,
  NL: 18,
  NO: 15,
  PL: 28,
  PT: 25,
  SE: 24,
  SI: 19,
  SK: 24,
};

/** ISO 7064 mod 97-10: the remainder of a correct IBAN is 1. */
export function ibanIsValid(iban: string): boolean {
  const text = iban.replace(/\s/g, "").toUpperCase();
  if (IBAN_LENGTH[text.slice(0, 2)] !== text.length) return false;
  let rest = 0;
  for (const char of text.slice(4) + text.slice(0, 4)) {
    for (const digit of String(parseInt(char, 36))) {
      rest = (rest * 10 + Number(digit)) % 97;
    }
  }
  return rest === 1;
}

/** The Luhn checksum of card numbers. */
export function cardIsValid(card: string): boolean {
  const digits = card.replace(/\D/g, "");
  let sum = 0;
  for (let i = 0; i < digits.length; i += 1) {
    let digit = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) digit = digit > 4 ? digit * 2 - 9 : digit * 2;
    sum += digit;
  }
  return digits.length >= 13 && sum % 10 === 0;
}

/** Where the IBAN starting at `start` ends, or -1 if the text is too short. */
function ibanEnd(text: string, start: number): number {
  let left = IBAN_LENGTH[text.slice(start, start + 2)] ?? 0;
  if (!left) return -1;
  let at = start;
  while (left > 0) {
    const char = text[at];
    if (char && /[A-Z0-9]/.test(char)) left -= 1;
    else if (char !== " " || text[at - 1] === " ") return -1;
    at += 1;
  }
  return /[A-Za-z0-9]/.test(text[at] ?? "") ? -1 : at;
}

const PATTERNS: readonly [FindingKind, RegExp][] = [
  ["card", /\b\d(?:[ -]?\d){12,18}\b/g],
  ["email", /[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}/g],
  ["cloudKey", /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g],
  ["token", /\bgh[pousr]_[A-Za-z0-9]{36}\b/g],
  ["ssn", /\b(?!000|666|9\d\d)\d{3}-(?!00)\d{2}-(?!0000)\d{4}\b/g],
  ["phone", /\+\d{1,3}(?:[ ()/-]{0,2}\d){7,12}\b/g],
];

/** Everything recognised in `text`, in reading order, never overlapping. */
export function detect(text: string): Finding[] {
  const found: Finding[] = [];
  const add = (kind: FindingKind, start: number, end: number, valid = true) => {
    if (found.every((f) => end <= f.start || start >= f.end)) {
      found.push({ kind, start, end, valid });
    }
  };

  for (const match of text.matchAll(/\b[A-Z]{2}\d{2}/g)) {
    const end = ibanEnd(text, match.index);
    if (end > 0) {
      add("iban", match.index, end, ibanIsValid(text.slice(match.index, end)));
    }
  }
  for (const [kind, pattern] of PATTERNS) {
    for (const match of text.matchAll(pattern)) {
      const end = match.index + match[0].length;
      add(kind, match.index, end, kind !== "card" || cardIsValid(match[0]));
    }
  }
  const secret =
    /\b(?:password|passwort|pwd)\s*(?:is|ist|lautet|:|=)\s*(\S+)/gi;
  for (const match of text.matchAll(secret)) {
    const end = match.index + match[0].length;
    add("password", end - (match[1]?.length ?? 0), end);
  }
  return found.sort((a, b) => a.start - b.start);
}
