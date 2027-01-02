// ─────────────────────────────────────────────────────────────────────────────
// What a tag may hold, and the one check for it
// (docs/prd/tags/01-model-and-guard.md §1–4).
//
// Only this file understands the definition of a tag. It compiles one to a
// plain JSON Schema (2020-12): the API and the web app run it with ajv, the CLI
// runs the same schema with jsonschema. tag_value_cases.json holds good and bad
// values for every kind, and both sides test all of them.
//
// Self-contained single file with no extension-less relative imports: the API
// loads this file directly under Node type-stripping at runtime.
// ─────────────────────────────────────────────────────────────────────────────

export const TAG_KINDS = [
  "label",
  "choice",
  "business",
  "basic",
  "pattern",
  "json",
] as const;
export type TagKind = (typeof TAG_KINDS)[number];

export const TAG_BUSINESS_TYPES = [
  "email",
  "url",
  "phone",
  "country",
  "currency",
  "language",
  "percentage",
  "period",
] as const;
export type TagBusinessType = (typeof TAG_BUSINESS_TYPES)[number];

export const TAG_BASIC_TYPES = [
  "text",
  "integer",
  "decimal",
  "boolean",
  "date",
  "datetime",
] as const;
export type TagBasicType = (typeof TAG_BASIC_TYPES)[number];

/** Where a tag can be set. */
export const TAG_PLACES = ["asset", "column", "data_product", "link"] as const;
export type TagPlace = (typeof TAG_PLACES)[number];

/** Who may set it: everyone who may tag, or only owners and stewards. */
export const TAG_ASSIGNERS = ["taggers", "stewards"] as const;
export type TagAssigner = (typeof TAG_ASSIGNERS)[number];

export const TAG_TEXT_MAX = 1_000;
export const TAG_JSON_MAX_BYTES = 64 * 1024;
export const TAG_OPTIONS_MAX = 500;
/** Longer texts cannot be picked in a filter. */
export const TAG_FILTER_TEXT_MAX = 200;

const SAFE_INTEGER = 9_007_199_254_740_991;

export interface TagOption {
  /** What is stored, and what notebooks and filters use. Never changes. */
  key: string;
  label: string;
  description?: string | null;
  /** False: stays where it is set, and cannot be set again. */
  active?: boolean | null;
}

export interface TagValueDefinition {
  kind: TagKind;
  /** `choice`: several choices at once. */
  multiple?: boolean | null;
  options?: TagOption[] | null;
  /** `business` and `basic`: which type. */
  type?: TagBusinessType | TagBasicType | null;
  min_length?: number | null;
  max_length?: number | null;
  minimum?: number | null;
  maximum?: number | null;
  earliest?: string | null;
  latest?: string | null;
  pattern?: string | null;
  json_schema?: Record<string, unknown> | null;
  /** `pattern` and `json`: a value that shows what is meant. */
  example?: unknown;
}

/** The parts of a TAG pipeline schema this file reads. */
export interface TagDefinition {
  value?: TagValueDefinition | null;
  applies_to?: TagPlace[] | null;
  assignable_by?: TagAssigner | null;
  report_finding?: boolean | null;
}

export type JsonSchema = Record<string, unknown>;

/** The value of a tag as it is stored. */
export type TagValue =
  true | string | number | boolean | string[] | Record<string, unknown>;

// ── Defaults: what a tag from before typed values means ─────────────────────

export function tagPlaces(tag: TagDefinition): readonly TagPlace[] {
  return tag.applies_to?.length ? tag.applies_to : ["asset"];
}

export function tagAssigner(tag: TagDefinition): TagAssigner {
  return tag.assignable_by ?? "taggers";
}

/** Tags from before this setting create findings, and go on doing so. */
export function tagReportsFinding(tag: TagDefinition): boolean {
  return tag.report_finding ?? true;
}

/** Free text: a tag without a kind. Its values stay as hidden as findings. */
export function isFreeTextTag(tag: TagDefinition): boolean {
  return !tag.value;
}

// ── Lists of codes, taken 2027-01-02 ────────────────────────────────────────

/** ISO 3166-1 alpha-2. */
export const COUNTRY_CODES: readonly string[] =
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".split(
    " ",
  );

/** ISO 4217, the currencies in use. */
export const CURRENCY_CODES: readonly string[] =
  "AED AFN ALL AMD AOA ARS AUD AWG AZN BAM BBD BDT BHD BIF BMD BND BOB BRL BSD BTN BWP BYN BZD CAD CDF CHF CLP CNY COP CRC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GNF GTQ GYD HKD HNL HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES KGS KHR KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF SAR SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN SVC SYP SZL THB TJS TMT TND TOP TRY TTD TWD TZS UAH UGX USD UYU UZS VED VES VND VUV WST XAF XCD XCG XOF XPF YER ZAR ZMW ZWG".split(
    " ",
  );

/** ISO 639-1. */
export const LANGUAGE_CODES: readonly string[] =
  "aa ab ae af ak am an ar as av ay az ba be bg bi bm bn bo br bs ca ce ch co cr cs cu cv cy da de dv dz ee el en eo es et eu fa ff fi fj fo fr fy ga gd gl gn gu gv ha he hi ho hr ht hu hy hz ia id ie ig ii ik io is it iu ja jv ka kg ki kj kk kl km kn ko kr ks ku kv kw ky la lb lg li ln lo lt lu lv mg mh mi mk ml mn mr ms mt my na nb nd ne ng nl nn no nr nv ny oc oj om or os pa pi pl ps pt qu rm rn ro ru rw sa sc sd se sg si sk sl sm sn so sq sr ss st su sv sw ta te tg th ti tk tl tn to tr ts tt tw ty ug uk ur uz ve vi vo wa wo xh yi yo za zh zu".split(
    " ",
  );

// ── The check ───────────────────────────────────────────────────────────────

/**
 * Every white space JavaScript knows, as the characters themselves: `\s` means
 * something else in each engine, and RE2 has no `\uXXXX`.
 */
const WS =
  "\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff";
const NOT_BLANK = `[^${WS}]`;
const LINE_BREAK = "[\n\r\u2028\u2029]";

/** A day that exists: 2026-02-29 does not. */
const DAY =
  "(?:[0-9]{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12][0-9]|3[01])|(?:0[469]|11)-(?:0[1-9]|[12][0-9]|30)|02-(?:0[1-9]|1[0-9]|2[0-8]))|(?:[0-9]{2}(?:0[48]|[2468][048]|[13579][26])|(?:[02468][048]|[13579][26])00)-02-29)";
const TIME =
  "(?:[01][0-9]|2[0-3]):[0-5][0-9](?::[0-5][0-9](?:\\.[0-9]{1,9})?)?(?:Z|[+-](?:0[0-9]|1[0-4]):[0-5][0-9])";

/** The whole text matches, and it is one line: `$` alone allows a last break. */
const wholeLine = (pattern: string, maxLength = TAG_TEXT_MAX): JsonSchema => ({
  type: "string",
  maxLength,
  pattern: `^(?:${pattern})$`,
  not: { pattern: LINE_BREAK },
});

/** What a business value has to be, or null for a type nobody knows. */
function businessValue(type: unknown): JsonSchema | null {
  switch (type) {
    // Repeats with an end, so that Python may run it without RE2.
    case "email":
      return wholeLine(
        `[^${WS}@<>(),;:"]+@[^${WS}@<>(),;:".]+(?:\\.[^${WS}@<>(),;:".]{1,63}){1,12}`,
        254,
      );
    // No `@` before the path: an address with a password in it is not for a tag.
    case "url":
      return wholeLine(`https?://[^${WS}/?#@]+(?:[/?#][^${WS}]*)?`);
    case "phone":
      return wholeLine("\\+[1-9][0-9]{6,14}");
    case "country":
      return { enum: [...COUNTRY_CODES] };
    case "currency":
      return { enum: [...CURRENCY_CODES] };
    case "language":
      return { enum: [...LANGUAGE_CODES] };
    case "percentage":
      return { type: "number", minimum: 0, maximum: 100 };
    case "period":
      return wholeLine("P[1-9][0-9]{0,3}[DMY]");
    default:
      return null;
  }
}

const given = <T>(value: T | null | undefined): value is T =>
  value !== null && value !== undefined;

/** What a basic value has to be, or null for a type nobody knows. */
function basicValue(value: TagValueDefinition): JsonSchema | null {
  switch (value.type) {
    case "text":
      return {
        type: "string",
        minLength: value.min_length ?? 1,
        maxLength: value.max_length ?? TAG_TEXT_MAX,
        pattern: NOT_BLANK,
      };
    case "integer":
      return {
        type: "integer",
        minimum: value.minimum ?? -SAFE_INTEGER,
        maximum: value.maximum ?? SAFE_INTEGER,
      };
    case "decimal":
      return {
        type: "number",
        ...(given(value.minimum) ? { minimum: value.minimum } : {}),
        ...(given(value.maximum) ? { maximum: value.maximum } : {}),
      };
    case "boolean":
      return { type: "boolean" };
    case "date":
      return {
        ...wholeLine(DAY),
        ...(value.earliest ? { [EARLIEST]: value.earliest } : {}),
        ...(value.latest ? { [LATEST]: value.latest } : {}),
      };
    case "datetime":
      return wholeLine(`${DAY}T${TIME}`);
    default:
      return null;
  }
}

/**
 * Two keywords of our own, as JSON Schema cannot compare dates: the text is not
 * before, or not after, this one. Both sides add them to their validator.
 */
export const EARLIEST = "x-earliest";
export const LATEST = "x-latest";

export interface CompileOptions {
  /**
   * What a notebook may write: the exact label of a choice as well as its key,
   * and one choice without a list around it. The API stores the key.
   */
  forNotebook?: boolean;
}

const known = (
  schema: JsonSchema | null,
  value: TagValueDefinition,
): JsonSchema => {
  if (!schema)
    throw new TagDefinitionError(`There is no type "${String(value.type)}".`);
  return schema;
};

/** The JSON Schema a value of this tag has to fit. */
export function compileTagValue(
  tag: TagDefinition,
  options: CompileOptions = {},
): JsonSchema {
  const value = tag.value;
  // As before typed values: any text. Its length was never limited.
  if (!value) return { type: "string", pattern: NOT_BLANK };
  switch (value.kind) {
    case "label":
      return { const: true };
    case "choice": {
      const active = (value.options ?? []).filter((o) => o.active !== false);
      const one = {
        enum: [
          ...new Set(
            active.flatMap((o) =>
              options.forNotebook ? [o.key, o.label] : [o.key],
            ),
          ),
        ],
      };
      if (!value.multiple) return one;
      const several = {
        type: "array",
        minItems: 1,
        maxItems: TAG_OPTIONS_MAX,
        uniqueItems: true,
        items: one,
      };
      return options.forNotebook ? { anyOf: [several, one] } : several;
    }
    case "business":
      return known(businessValue(value.type), value);
    case "basic":
      return known(basicValue(value), value);
    case "pattern":
      return wholeLine(portable(value.pattern ?? ""));
    case "json":
      return { type: "object", ...portableSchema(value.json_schema ?? {}) };
  }
}

/** What the value of this tag has to be, for a warning or an error. */
export function expectedTagValue(tag: TagDefinition): string {
  const value = tag.value;
  if (!value) return "text";
  switch (value.kind) {
    case "label":
      return "True, as it is just a label";
    case "choice": {
      const keys = (value.options ?? [])
        .filter((o) => o.active !== false)
        .map((o) => o.key);
      const list =
        keys.length > 10
          ? `${keys.slice(0, 10).join(", ")} and ${keys.length - 10} more`
          : keys.join(", ");
      return value.multiple
        ? `a list of its choices (${list})`
        : `one of its choices (${list})`;
    }
    case "business":
      return {
        email: "an email address",
        url: "a web address that starts with http:// or https://",
        phone: "a phone number such as +43123456789",
        country: "a country code such as AT",
        currency: "a currency code such as EUR",
        language: "a language code such as de",
        percentage: "a number from 0 to 100",
        period: "a period such as P10Y, P6M or P30D",
      }[value.type as TagBusinessType];
    case "basic":
      return basicText(value);
    case "pattern":
      return typeof value.example === "string"
        ? `text such as ${value.example}`
        : `text that matches ${value.pattern}`;
    case "json":
      return "an object that fits its JSON Schema";
  }
}

function basicText(value: TagValueDefinition): string {
  const range = (low: unknown, high: unknown) =>
    given(low) && given(high)
      ? ` from ${String(low)} to ${String(high)}`
      : given(low)
        ? ` from ${String(low)}`
        : given(high)
          ? ` up to ${String(high)}`
          : "";
  switch (value.type as TagBasicType) {
    case "text":
      return given(value.min_length) && value.min_length > 1
        ? `text of ${value.min_length} to ${value.max_length ?? TAG_TEXT_MAX} characters`
        : `text of at most ${value.max_length ?? TAG_TEXT_MAX} characters`;
    case "integer":
      return `a whole number${range(value.minimum, value.maximum)}`;
    case "decimal":
      return `a number${range(value.minimum, value.maximum)}`;
    case "boolean":
      return "True or False";
    case "date":
      return `a date such as 2026-12-31${range(value.earliest, value.latest)}`;
    case "datetime":
      return "a date and time with its time zone, such as 2026-12-31T18:00:00Z";
  }
}

/** A notebook's label becomes the key, one choice becomes a list of one. */
export function storedTagValue(tag: TagDefinition, raw: unknown): unknown {
  const value = tag.value;
  if (!value) return typeof raw === "string" ? raw.trim() : raw;
  if (value.kind !== "choice") return raw;
  const keys = new Map<unknown, string>();
  for (const option of value.options ?? []) keys.set(option.label, option.key);
  // A key wins over a label that reads the same.
  for (const option of value.options ?? []) keys.set(option.key, option.key);
  const one = (item: unknown) => keys.get(item) ?? item;
  if (!value.multiple) return one(raw);
  const list = new Set((Array.isArray(raw) ? raw : [raw]).map(one));
  // In the order of the choices, so equal sets are equal values.
  const order = (value.options ?? []).map((option) => option.key as unknown);
  return [...list].sort((a, b) => order.indexOf(a) - order.indexOf(b));
}

/** What a filter can look for in this value. Empty: only "has this tag". */
export function tagValueKeys(tag: TagDefinition, value: unknown): string[] {
  if (tag.value?.kind === "json") return [];
  const items: unknown[] = Array.isArray(value) ? value : [value];
  return items
    .filter((item) => ["string", "number", "boolean"].includes(typeof item))
    .map((item) => String(item).trim().toLowerCase())
    .filter((item) => item !== "" && item.length <= TAG_FILTER_TEXT_MAX);
}

// ── Patterns that mean the same everywhere ──────────────────────────────────

export class TagDefinitionError extends Error {}

const SPACE = "\t\n\f\r ";
/** Sets by letter, in the meaning RE2 gives them. */
const SETS: Record<string, string> = { d: "0-9", w: "A-Za-z0-9_", s: SPACE };

/**
 * `pattern` in the part of the syntax that JavaScript and RE2 read the same
 * way, with `\d`, `\w` and `\s` written out. Refuses the rest. Whether an
 * engine can read the result is for the caller, who runs it under a time limit.
 */
export function portable(pattern: string): string {
  const refuse = (part: string, hint = ""): never => {
    throw new TagDefinitionError(
      `The pattern has ${part}, which does not mean the same everywhere.${hint ? ` ${hint}` : ""}`,
    );
  };
  let out = "";
  let inSet = false;
  for (let i = 0; i < pattern.length; i += 1) {
    const ch = pattern[i]!;
    if (ch === "\\") {
      const next = pattern[(i += 1)];
      if (next === undefined)
        throw new TagDefinitionError("The pattern ends in a backslash.");
      const set = SETS[next.toLowerCase()];
      if (set !== undefined) {
        const not = next !== next.toLowerCase();
        if (inSet && not) refuse(`\\${next} inside […]`);
        out += inSet ? set : `[${not ? "^" : ""}${set}]`;
      } else if (/[a-z0-9]/i.test(next)) {
        if (!"tnrfv".includes(next) && (inSet || !"bB".includes(next)))
          refuse(
            `\\${next}`,
            next.toLowerCase() === "p"
              ? "Write the letters out, such as [A-Za-zÄÖÜäöüß]."
              : "",
          );
        out += `\\${next}`;
      } else out += `\\${next}`;
    } else if (inSet) {
      if (ch === "[") refuse("[ inside […]", "Write \\[ for the character.");
      if (ch === "]") inSet = false;
      out += ch;
    } else if (ch === "[") {
      inSet = true;
      out += ch;
      if (pattern[i + 1] === "^") out += pattern[(i += 1)];
      if (pattern[i + 1] === "]")
        refuse("] right after [", "Write \\] for the character.");
    } else if (ch === "(" && pattern[i + 1] === "?") {
      // Nothing refers to a group by name, so a name is only a comment.
      const group = /^\(\?(?::|P?<[A-Za-z_][A-Za-z0-9_]*>)/.exec(
        pattern.slice(i),
      )?.[0];
      if (!group)
        refuse(
          pattern.slice(i, i + 3),
          "Lookahead, lookbehind and flags such as (?i) cannot be used.",
        );
      out += "(?:";
      i += group!.length - 1;
    } else out += ch;
  }
  if (inSet)
    throw new TagDefinitionError("The pattern has a [ that is never closed.");
  return out;
}

/** Values of these are data, not schemas. */
const DATA_KEYWORDS = new Set([
  "const",
  "default",
  "enum",
  "example",
  "examples",
]);
const MAX_DEPTH = 40;

/** Somebody's JSON Schema: its patterns portable, nothing loaded from outside. */
function portableSchema(schema: Record<string, unknown>): JsonSchema {
  const walk = (node: unknown, depth: number): unknown => {
    if (depth > MAX_DEPTH)
      throw new TagDefinitionError(
        `The JSON Schema is nested more than ${MAX_DEPTH} levels deep.`,
      );
    if (Array.isArray(node)) return node.map((item) => walk(item, depth + 1));
    if (!node || typeof node !== "object") return node;
    const out: JsonSchema = {};
    for (const [key, item] of Object.entries(node)) {
      if (DATA_KEYWORDS.has(key)) out[key] = item;
      else if (key === "$schema" || key === "$id") {
        // Read as 2020-12, and never looked up anywhere.
        if (typeof item !== "string") out[key] = walk(item, depth + 1);
      } else if (
        (key === "$ref" || key === "$dynamicRef") &&
        typeof item === "string"
      ) {
        if (!item.startsWith("#"))
          throw new TagDefinitionError(
            `The JSON Schema points to ${item}. It can only use its own parts, such as #/$defs/name.`,
          );
        out[key] = item;
      } else if (key === "pattern" && typeof item === "string")
        out[key] = portable(item);
      else if (
        key === "patternProperties" &&
        item &&
        typeof item === "object" &&
        !Array.isArray(item)
      )
        out[key] = Object.fromEntries(
          Object.entries(item).map(([name, part]) => [
            portable(name),
            walk(part, depth + 1),
          ]),
        );
      else out[key] = walk(item, depth + 1);
    }
    return out;
  };
  return walk(schema, 0) as JsonSchema;
}

/** Every pattern a definition holds, for a stricter look by the API. */
export function tagPatterns(tag: TagDefinition): string[] {
  const found: string[] = [];
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== "object") return;
    for (const [key, item] of Object.entries(node)) {
      if (DATA_KEYWORDS.has(key)) continue;
      if (key === "pattern" && typeof item === "string") found.push(item);
      else {
        if (key === "patternProperties" && item && typeof item === "object")
          found.push(...Object.keys(item));
        walk(item);
      }
    }
  };
  if (tag.value?.kind === "pattern" && tag.value.pattern)
    found.push(tag.value.pattern);
  if (tag.value?.kind === "json") walk(tag.value.json_schema);
  return found;
}

// ── Is the definition itself right? ─────────────────────────────────────────

export interface TagProblem {
  /** The field it is about, such as `value.options[2].label`. */
  path: string;
  message: string;
}

const OPTION_KEY = /^[a-z0-9][a-z0-9_.-]{0,99}$/;
const size = (value: unknown) =>
  new TextEncoder().encode(JSON.stringify(value) ?? "").length;

/** Whether a value is small enough to be stored. */
export function fitsTagSize(value: unknown): boolean {
  return size(value) <= TAG_JSON_MAX_BYTES;
}

/** Everything wrong with the definition of a tag. Empty: it can be saved. */
export function tagDefinitionProblems(tag: TagDefinition): TagProblem[] {
  const problems: TagProblem[] = [];
  const add = (path: string, message: string) =>
    void problems.push({ path, message });

  if (given(tag.applies_to)) {
    if (!Array.isArray(tag.applies_to) || tag.applies_to.length === 0)
      add("applies_to", "Choose at least one place where the tag can be set.");
    else if (tag.applies_to.some((place) => !TAG_PLACES.includes(place)))
      add("applies_to", `A place is one of ${TAG_PLACES.join(", ")}.`);
  }
  if (given(tag.assignable_by) && !TAG_ASSIGNERS.includes(tag.assignable_by))
    add("assignable_by", `It is one of ${TAG_ASSIGNERS.join(", ")}.`);
  if (given(tag.report_finding) && typeof tag.report_finding !== "boolean")
    add("report_finding", "It is true or false.");

  const value = tag.value;
  if (!given(value)) return problems;
  if (typeof value !== "object" || !TAG_KINDS.includes(value.kind)) {
    add("value.kind", `The kind of a tag is one of ${TAG_KINDS.join(", ")}.`);
    return problems;
  }

  if (value.kind === "choice") optionProblems(value, add);
  else if (value.multiple)
    add("value.multiple", "Only choices can have several values.");

  if (
    value.kind === "business" &&
    !(TAG_BUSINESS_TYPES as readonly unknown[]).includes(value.type)
  )
    add("value.type", `The type is one of ${TAG_BUSINESS_TYPES.join(", ")}.`);
  if (value.kind === "basic") basicProblems(value, add);
  if (value.kind === "pattern" && !value.pattern?.trim())
    add("value.pattern", "Write a pattern.");
  if (value.kind === "json") {
    const schema = value.json_schema;
    if (!schema || typeof schema !== "object" || Array.isArray(schema))
      add("value.json_schema", "Write a JSON Schema.");
    else if (given(schema.type) && schema.type !== "object")
      add("value.json_schema", 'The value is an object: use "type": "object".');
    else if (!fitsTagSize(schema))
      add("value.json_schema", "The JSON Schema is over 64 KB.");
  }
  if (problems.length === 0) {
    try {
      compileTagValue(tag);
    } catch (error) {
      if (!(error instanceof TagDefinitionError)) throw error;
      add(
        value.kind === "json" ? "value.json_schema" : "value.pattern",
        error.message,
      );
    }
  }
  return problems;
}

function optionProblems(
  value: TagValueDefinition,
  add: (path: string, message: string) => void,
): void {
  const options = Array.isArray(value.options) ? value.options : [];
  if (options.length === 0)
    return add("value.options", "Add at least one choice.");
  if (options.length > TAG_OPTIONS_MAX)
    return add(
      "value.options",
      `A tag has at most ${TAG_OPTIONS_MAX} choices, this one has ${options.length}.`,
    );
  const keys = new Map<string, number>();
  const labels = new Map<string, number>();
  options.forEach((option, index) => {
    const path = `value.options[${index}]`;
    const key = option?.key;
    const label = typeof option?.label === "string" ? option.label.trim() : "";
    if (typeof key !== "string" || !OPTION_KEY.test(key))
      add(
        `${path}.key`,
        "A key has lowercase letters, digits, dots, dashes and underscores, and starts with a letter or digit.",
      );
    else if (keys.has(key))
      add(`${path}.key`, `The key ${key} is there twice.`);
    else keys.set(key, index);
    if (!label || label.length > 200)
      add(`${path}.label`, "A choice needs a name of at most 200 characters.");
    else if (labels.has(label))
      add(`${path}.label`, `The name ${label} is there twice.`);
    else labels.set(label, index);
  });
  for (const [label, index] of labels) {
    const other = keys.get(label);
    if (other !== undefined && other !== index)
      add(
        `value.options[${index}].label`,
        `${label} is the key of another choice, so a notebook could mean either.`,
      );
  }
  if (!options.some((option) => option?.active !== false))
    add("value.options", "At least one choice has to be switched on.");
}

function basicProblems(
  value: TagValueDefinition,
  add: (path: string, message: string) => void,
): void {
  if (!(TAG_BASIC_TYPES as readonly unknown[]).includes(value.type))
    return add(
      "value.type",
      `The type is one of ${TAG_BASIC_TYPES.join(", ")}.`,
    );
  const whole = (field: "min_length" | "max_length") => {
    const n = value[field];
    if (given(n) && !(Number.isInteger(n) && n >= 1 && n <= TAG_TEXT_MAX))
      add(`value.${field}`, `It is a whole number from 1 to ${TAG_TEXT_MAX}.`);
  };
  whole("min_length");
  whole("max_length");
  for (const field of ["minimum", "maximum"] as const) {
    const n = value[field];
    if (!given(n)) continue;
    if (typeof n !== "number" || !Number.isFinite(n))
      add(`value.${field}`, "It is a number.");
    else if (value.type === "integer" && !Number.isSafeInteger(n))
      add(`value.${field}`, "It is a whole number.");
  }
  for (const field of ["earliest", "latest"] as const) {
    const day = value[field];
    if (given(day) && !new RegExp(`^${DAY}$`).test(day))
      add(`value.${field}`, "It is a date such as 2026-12-31.");
  }
  const ordered: [string, unknown, unknown][] = [
    ["max_length", value.min_length, value.max_length],
    ["maximum", value.minimum, value.maximum],
    ["latest", value.earliest, value.latest],
  ];
  for (const [field, low, high] of ordered)
    if (given(low) && given(high) && (low as number) > (high as number))
      add(`value.${field}`, "The largest is smaller than the smallest.");
}
