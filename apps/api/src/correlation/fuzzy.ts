/**
 * Zero-dependency fuzzy-matching primitives (tokenization, Double Metaphone,
 * and Jaro-Winkler similarity) used for duplicate detection and entity
 * resolution.
 */

const TOKEN_SPLIT_RE = /[^a-zA-Z0-9'-]+/;

/**
 * Tokenize a string into lowercase word tokens, preserving internal apostrophes
 * and hyphens while splitting on whitespace, underscores, and punctuation.
 * e.g. "John Smith" → ["john", "smith"]
 */
export function tokenize(text: string): string[] {
  if (!text) return [];
  return text
    .split(TOKEN_SPLIT_RE)
    .map((t) => t.replace(/^['-]+|['-]+$/g, '').toLowerCase())
    .filter((t) => t.length > 0);
}

const VOWELS = new Set(['A', 'E', 'I', 'O', 'U', 'Y']);

function isVowel(ch: string | undefined): boolean {
  return ch !== undefined && VOWELS.has(ch);
}

function isSlavoGermanic(word: string): boolean {
  return (
    word.includes('W') ||
    word.includes('K') ||
    word.includes('CZ') ||
    word.includes('WITZ')
  );
}

/**
 * Lawrence Philips Double Metaphone primary code for a single token.
 * Returns null for tokens that produce an empty code (e.g. pure numbers).
 * e.g. "smith" → "SM0"  "smyth" → "SM0"  "john" → "JN"  "jon" → "JN"
 */
export function metaphoneCode(token: string): string | null {
  if (!token) return null;
  const original = token.toUpperCase();
  const length = original.length;
  const last = length - 1;
  // Pad so lookaheads/lookbehinds never require undefined bounds checks.
  const word = `${original}     `;
  const slavoGermanic = isSlavoGermanic(original);

  let primary = '';
  let current = 0;

  const at = (start: number, len: number, ...targets: string[]): boolean => {
    if (start < 0) return false;
    const slice = word.slice(start, start + len);
    return targets.includes(slice);
  };

  // Skip silent initial prefixes.
  if (at(0, 2, 'GN', 'KN', 'PN', 'WR', 'PS')) {
    current += 1;
  }

  // Initial 'X' is pronounced 'Z' → mapped to 'S'.
  if (word[0] === 'X') {
    primary += 'S';
    current += 1;
  }

  while (current < length) {
    const ch = word[current];
    switch (ch) {
      case 'A':
      case 'E':
      case 'I':
      case 'O':
      case 'U':
      case 'Y':
        if (current === 0) primary += 'A';
        current += 1;
        break;

      case 'B':
        primary += 'P';
        current += word[current + 1] === 'B' ? 2 : 1;
        break;

      case 'Ç':
        primary += 'S';
        current += 1;
        break;

      case 'C':
        if (
          current > 1 &&
          !isVowel(word[current - 2]) &&
          at(current - 1, 3, 'ACH') &&
          word[current + 2] !== 'I' &&
          (word[current + 2] !== 'E' || at(current - 2, 6, 'BACHER', 'MACHER'))
        ) {
          primary += 'K';
          current += 2;
        } else if (current === 0 && at(current, 6, 'CAESAR')) {
          primary += 'S';
          current += 2;
        } else if (at(current, 4, 'CHIA')) {
          primary += 'K';
          current += 2;
        } else if (at(current, 2, 'CH')) {
          if (current > 0 && at(current, 4, 'CHAE')) {
            primary += 'K';
          } else if (
            current === 0 &&
            (at(current + 1, 5, 'HARAC', 'HARIS') ||
              at(current + 1, 3, 'HOR', 'HYM', 'HIA', 'HEM')) &&
            !at(0, 5, 'CHORE')
          ) {
            primary += 'K';
          } else if (
            at(0, 4, 'VAN ', 'VON ') ||
            at(0, 3, 'SCH') ||
            at(current - 2, 6, 'ORCHES', 'ARCHIT', 'ORCHID') ||
            at(current + 2, 1, 'T', 'S') ||
            ((at(current - 1, 1, 'A', 'O', 'U', 'E') || current === 0) &&
              at(
                current + 2,
                1,
                'L',
                'R',
                'N',
                'M',
                'B',
                'H',
                'F',
                'V',
                'W',
                ' ',
              ))
          ) {
            primary += 'K';
          } else if (current > 0) {
            primary += at(0, 2, 'MC') ? 'K' : 'X';
          } else {
            primary += 'X';
          }
          current += 2;
        } else if (at(current, 2, 'CZ') && !at(current - 2, 4, 'WICZ')) {
          primary += 'S';
          current += 2;
        } else if (at(current + 1, 3, 'CIA')) {
          primary += 'X';
          current += 3;
        } else if (
          at(current, 2, 'CC') &&
          !(current === 1 && word[0] === 'M')
        ) {
          if (at(current + 2, 1, 'I', 'E', 'H') && !at(current + 2, 2, 'HU')) {
            if (
              (current === 1 && word[current - 1] === 'A') ||
              at(current - 1, 5, 'UCCEE', 'UCCES')
            ) {
              primary += 'KS';
            } else {
              primary += 'X';
            }
            current += 3;
          } else {
            primary += 'K';
            current += 2;
          }
        } else if (at(current, 2, 'CK', 'CG', 'CQ')) {
          primary += 'K';
          current += 2;
        } else if (at(current, 2, 'CI', 'CE', 'CY')) {
          primary += 'S';
          current += 2;
        } else {
          primary += 'K';
          if (at(current + 1, 2, ' C', ' Q', ' G')) {
            current += 3;
          } else if (
            at(current + 1, 1, 'C', 'K', 'Q') &&
            !at(current + 1, 2, 'CE', 'CI')
          ) {
            current += 2;
          } else {
            current += 1;
          }
        }
        break;

      case 'D':
        if (at(current, 2, 'DG')) {
          if (at(current + 2, 1, 'I', 'E', 'Y')) {
            primary += 'J';
            current += 3;
          } else {
            primary += 'TK';
            current += 2;
          }
        } else if (at(current, 2, 'DT', 'DD')) {
          primary += 'T';
          current += 2;
        } else {
          primary += 'T';
          current += 1;
        }
        break;

      case 'F':
        primary += 'F';
        current += word[current + 1] === 'F' ? 2 : 1;
        break;

      case 'G':
        if (word[current + 1] === 'H') {
          if (current > 0 && !isVowel(word[current - 1])) {
            primary += 'K';
            current += 2;
          } else if (current === 0) {
            primary += word[current + 2] === 'I' ? 'J' : 'K';
            current += 2;
          } else if (
            (current > 1 && at(current - 2, 1, 'B', 'H', 'D')) ||
            (current > 2 && at(current - 3, 1, 'B', 'H', 'D')) ||
            (current > 3 && at(current - 4, 1, 'B', 'H'))
          ) {
            current += 2;
          } else {
            if (
              current > 2 &&
              word[current - 1] === 'U' &&
              at(current - 3, 1, 'C', 'G', 'L', 'R', 'T')
            ) {
              primary += 'F';
            } else if (current > 0 && word[current - 1] !== 'I') {
              primary += 'K';
            }
            current += 2;
          }
        } else if (word[current + 1] === 'N') {
          if (current === 1 && isVowel(word[0]) && !slavoGermanic) {
            primary += 'KN';
          } else if (
            !at(current + 2, 2, 'EY') &&
            word[current + 1] !== 'Y' &&
            !slavoGermanic
          ) {
            primary += 'N';
          } else {
            primary += 'KN';
          }
          current += 2;
        } else if (at(current + 1, 2, 'LI') && !slavoGermanic) {
          primary += 'KL';
          current += 2;
        } else if (
          current === 0 &&
          (word[current + 1] === 'Y' ||
            at(
              current + 1,
              2,
              'ES',
              'EP',
              'EB',
              'EL',
              'EY',
              'IB',
              'IL',
              'IN',
              'IE',
              'EI',
              'ER',
            ))
        ) {
          primary += 'K';
          current += 2;
        } else if (
          (at(current + 1, 2, 'ER') || word[current + 1] === 'Y') &&
          !at(0, 6, 'DANGER', 'RANGER', 'MANGER') &&
          !at(current - 1, 1, 'E', 'I') &&
          !at(current - 1, 3, 'RGY', 'OGY')
        ) {
          primary += 'K';
          current += 2;
        } else if (
          at(current + 1, 1, 'E', 'I', 'Y') ||
          at(current - 1, 4, 'AGGI', 'OGGI')
        ) {
          if (
            at(0, 4, 'VAN ', 'VON ') ||
            at(0, 3, 'SCH') ||
            at(current + 1, 2, 'ET')
          ) {
            primary += 'K';
          } else {
            primary += 'J';
          }
          current += 2;
        } else {
          primary += 'K';
          current += word[current + 1] === 'G' ? 2 : 1;
        }
        break;

      case 'H':
        if (
          (current === 0 || isVowel(word[current - 1])) &&
          isVowel(word[current + 1])
        ) {
          primary += 'H';
          current += 2;
        } else {
          current += 1;
        }
        break;

      case 'J':
        if (at(current, 4, 'JOSE') || at(0, 4, 'SAN ')) {
          if (
            (current === 0 && word[current + 4] === ' ') ||
            at(0, 4, 'SAN ')
          ) {
            primary += 'H';
          } else {
            primary += 'J';
          }
          current += 1;
        } else {
          if (current === 0 && !at(current, 4, 'JOSE')) {
            primary += 'J';
          } else if (
            isVowel(word[current - 1]) &&
            !slavoGermanic &&
            (word[current + 1] === 'A' || word[current + 1] === 'O')
          ) {
            primary += 'J';
          } else if (current === last) {
            primary += 'J';
          } else if (
            !at(current + 1, 1, 'L', 'T', 'K', 'S', 'N', 'M', 'B', 'Z') &&
            !at(current - 1, 1, 'S', 'K', 'L')
          ) {
            primary += 'J';
          }
          current += word[current + 1] === 'J' ? 2 : 1;
        }
        break;

      case 'K':
        primary += 'K';
        current += word[current + 1] === 'K' ? 2 : 1;
        break;

      case 'L':
        primary += 'L';
        current += word[current + 1] === 'L' ? 2 : 1;
        break;

      case 'M':
        primary += 'M';
        if (
          (at(current - 1, 3, 'UMB') &&
            (current + 1 === last || at(current + 2, 2, 'ER'))) ||
          word[current + 1] === 'M'
        ) {
          current += 2;
        } else {
          current += 1;
        }
        break;

      case 'N':
        primary += 'N';
        current += word[current + 1] === 'N' ? 2 : 1;
        break;

      case 'Ñ':
        primary += 'N';
        current += 1;
        break;

      case 'P':
        if (word[current + 1] === 'H') {
          primary += 'F';
          current += 2;
        } else {
          primary += 'P';
          current += at(current + 1, 1, 'P', 'B') ? 2 : 1;
        }
        break;

      case 'Q':
        primary += 'K';
        current += word[current + 1] === 'Q' ? 2 : 1;
        break;

      case 'R':
        if (
          current === last &&
          !slavoGermanic &&
          at(current - 2, 2, 'IE') &&
          !at(current - 4, 2, 'ME', 'MA')
        ) {
          // Silent final French 'R' (e.g. "ROGIER") — skip primary emission.
        } else {
          primary += 'R';
        }
        current += word[current + 1] === 'R' ? 2 : 1;
        break;

      case 'S':
        if (at(current - 1, 3, 'ISL', 'YSL')) {
          current += 1;
        } else if (current === 0 && at(current, 5, 'SUGAR')) {
          primary += 'X';
          current += 1;
        } else if (at(current, 2, 'SH')) {
          primary += at(current + 1, 4, 'HEIM', 'HOEK', 'HOLM', 'HOLZ')
            ? 'S'
            : 'X';
          current += 2;
        } else if (at(current, 3, 'SIO', 'SIA') || at(current, 4, 'SIAN')) {
          primary += slavoGermanic ? 'S' : 'S';
          current += 3;
        } else if (
          (current === 0 && at(current + 1, 1, 'M', 'N', 'L', 'W')) ||
          word[current + 1] === 'Z'
        ) {
          primary += 'S';
          current += word[current + 1] === 'Z' ? 2 : 1;
        } else if (at(current, 2, 'SC')) {
          if (word[current + 2] === 'H') {
            if (at(current + 3, 2, 'OO', 'ER', 'EN', 'UY', 'ED', 'EM')) {
              primary += at(current + 3, 2, 'ER', 'EN') ? 'X' : 'SK';
            } else if (current === 0 && !isVowel(word[3]) && word[3] !== 'W') {
              primary += 'X';
            } else {
              primary += 'X';
            }
          } else if (at(current + 2, 1, 'I', 'E', 'Y')) {
            primary += 'S';
          } else {
            primary += 'SK';
          }
          current += 3;
        } else {
          if (current === last && at(current - 2, 2, 'AI', 'OI')) {
            // Silent final French 'S' — skip primary emission.
          } else {
            primary += 'S';
          }
          current += at(current + 1, 1, 'S', 'Z') ? 2 : 1;
        }
        break;

      case 'T':
        if (at(current, 4, 'TION') || at(current, 3, 'TIA', 'TCH')) {
          primary += 'X';
          current += 3;
        } else if (at(current, 2, 'TH') || at(current, 3, 'TTH')) {
          if (
            at(current + 2, 2, 'OM', 'AM') ||
            at(0, 4, 'VAN ', 'VON ') ||
            at(0, 3, 'SCH')
          ) {
            primary += 'T';
          } else {
            primary += '0';
          }
          current += 2;
        } else {
          primary += 'T';
          current += at(current + 1, 1, 'T', 'D') ? 2 : 1;
        }
        break;

      case 'V':
        primary += 'F';
        current += word[current + 1] === 'V' ? 2 : 1;
        break;

      case 'W':
        if (at(current, 2, 'WR')) {
          primary += 'R';
          current += 2;
        } else if (
          current === 0 &&
          (isVowel(word[current + 1]) || at(current, 2, 'WH'))
        ) {
          primary += 'A';
          current += 1;
        } else if (
          (current === last && isVowel(word[current - 1])) ||
          at(current - 1, 5, 'EWSKI', 'EWSKY', 'OWSKI', 'OWSKY') ||
          at(0, 3, 'SCH')
        ) {
          current += 1;
        } else if (at(current, 4, 'WICZ', 'WITZ')) {
          primary += 'TS';
          current += 4;
        } else {
          current += 1;
        }
        break;

      case 'X':
        if (!(
          current === last &&
          (at(current - 3, 3, 'IAU', 'EAU') || at(current - 2, 2, 'AU', 'OU'))
        )) {
          primary += 'KS';
        }
        current += at(current + 1, 1, 'C', 'X') ? 2 : 1;
        break;

      case 'Z':
        if (word[current + 1] === 'H') {
          primary += 'J';
          current += 2;
        } else {
          primary += 'S';
          current += word[current + 1] === 'Z' ? 2 : 1;
        }
        break;

      default:
        current += 1;
        break;
    }
  }

  return primary || null;
}

/**
 * Jaro-Winkler similarity between two strings. Returns a value in [0, 1];
 * 1 = identical, 0 = completely different. Values ≥ 0.85 are considered
 * high-confidence fuzzy matches for names and short text fields.
 */
export function jaroWinkler(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length === 0 || b.length === 0) return 0;

  const matchWindow = Math.max(
    0,
    Math.floor(Math.max(a.length, b.length) / 2) - 1,
  );
  const aMatched = new Array<boolean>(a.length).fill(false);
  const bMatched = new Array<boolean>(b.length).fill(false);

  let matches = 0;
  for (let i = 0; i < a.length; i++) {
    const start = Math.max(0, i - matchWindow);
    const end = Math.min(i + matchWindow + 1, b.length);
    for (let j = start; j < end; j++) {
      if (bMatched[j] || a[i] !== b[j]) continue;
      aMatched[i] = true;
      bMatched[j] = true;
      matches++;
      break;
    }
  }

  if (matches === 0) return 0;

  let transpositions = 0;
  let k = 0;
  for (let i = 0; i < a.length; i++) {
    if (!aMatched[i]) continue;
    while (!bMatched[k]) k++;
    if (a[i] !== b[k]) transpositions++;
    k++;
  }

  const jaro =
    (matches / a.length +
      matches / b.length +
      (matches - transpositions / 2) / matches) /
    3;

  let prefix = 0;
  const maxPrefix = Math.min(4, a.length, b.length);
  while (prefix < maxPrefix && a[prefix] === b[prefix]) {
    prefix++;
  }

  return jaro + prefix * 0.1 * (1 - jaro);
}
