import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  CustomDetector,
  CustomDetectorTrainingRun,
  CustomDetectorTrainingStatus,
  Prisma,
} from '@prisma/client';
import { createHash, randomUUID } from 'crypto';
import { spawn } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { PrismaService } from './prisma.service';
import { AiProviderConfigService } from './ai-provider-config.service';
import { KEYLESS_API_KEY } from './ai/types';
// Value import: injected with @Optional(), and a type-only import would
// silently resolve to undefined (see nest-type-import-breaks-optional-di).
import { MaskedConfigCryptoService } from './masked-config-crypto.service';
import { ActorContextService } from './identity/actor-context.service';
import { ACCESS_POLICY, type AccessPolicy } from './identity/access-policy';
import {
  DETECTOR_LEVELS,
  canClassifyColumns,
  isDetectorLevel,
  judgesWholeTable,
} from './governance/governance-rules';
import {
  CODE_DETECTOR_PIPELINE_TYPE,
  isCodeDetectorSchema,
  withNotebookRevision,
  validateCodeDetectorSchema,
} from './custom-detector-code';
import {
  DECISION_PIPELINE_TYPE,
  decisionEndpointKey,
  isDecisionSchema,
  validateDecisionSchema,
} from './custom-detector-decision';
import {
  carriesSecrets,
  maskDetectorSecrets,
  mergeDetectorSecrets,
  versionedShape,
} from './custom-detector-secrets';
import { stableStringify } from './utils/masked-config.utils';
import { resolveSchemaFile } from './utils/schema-path';
import { CreateCustomDetectorDto } from './dto/create-custom-detector.dto';
import { UpdateCustomDetectorDto } from './dto/update-custom-detector.dto';
import { TrainCustomDetectorDto } from './dto/train-custom-detector.dto';
import { ListCustomDetectorsQueryDto } from './dto/list-custom-detectors-query.dto';
import { CustomDetectorResponseDto } from './dto/custom-detector-response.dto';
import { CustomDetectorTrainingRunDto } from './dto/custom-detector-training-run.dto';
import { CustomDetectorExampleDto } from './dto/custom-detector-example.dto';
import {
  ParseTrainingExamplesResponseDto,
  ParsedTrainingExampleDto,
  ParseTrainingExamplesSkippedReasonsDto,
} from './dto/parse-training-examples-response.dto';
import {
  SaveTrainingExamplesDto,
  TrainingExampleDto,
  TrainingExamplesStatsDto,
} from './dto/training-example.dto';
import { trimBothOf } from './utils/trim-ends';
import {
  assertTagMayChange,
  isTag,
  recheckTagValues,
  runtimeTagSchema,
  TAG_PIPELINE_TYPE,
  validateTagSchema,
} from './tags/tag-definition';

type JsonRecord = Record<string, unknown>;

/** Column names trimmed, without blanks, and once each whatever their case. */
function columnNames(names: readonly string[]): string[] {
  const byName = new Map<string, string>();
  for (const name of names) {
    const trimmed = name.trim();
    const key = trimmed.toLowerCase();
    if (trimmed && !byName.has(key)) byName.set(key, trimmed);
  }
  return [...byName.values()];
}

/** What decides which columns a detector protects, and how. */
interface DetectorProtection {
  level: string | null;
  columns: readonly string[];
  wholeTable: boolean;
}

type DetectorUsageStats = {
  sourcesUsingCount: number;
  sourcesWithFindingsCount: number;
  /**
   * Findings attributed to this detector. Comes from the same grouped scan as
   * `sourcesWithFindingsCount` rather than Prisma's `_count: { findings }`,
   * which compiles to a correlated per-detector subquery (~18.7s on a corpus
   * with 3.1M findings).
   */
  findingsCount: number;
  recentSourceNames: string[];
  sourcesUsing: Array<{ id: string; name: string }>;
};

type ParsedTrainingExamplesDraft = {
  format: string;
  totalRows: number;
  skippedRows: number;
  warnings: string[];
  examples: ParsedTrainingExampleDto[];
  availableColumns?: string[];
  detectedLabelColumn?: string;
  detectedTextColumn?: string;
  skippedReasons?: ParseTrainingExamplesSkippedReasonsDto;
};

const TRAINING_FILE_MAX_BYTES = 5 * 1024 * 1024; // 5 MB
const TRAINING_FILE_ALLOWED_EXTENSIONS = new Set([
  '.csv',
  '.tsv',
  '.txt',
  '.md',
  '.log',
  '.json',
]);
const TRAINING_LABEL_HEADERS = new Set([
  'label',
  'class',
  'category',
  'intent',
  'target',
]);
const TRAINING_TEXT_HEADERS = new Set([
  'text',
  'example',
  'content',
  'message',
  'sentence',
  'input',
  'email_text',
  'email_body',
  'body',
  'mail_text',
  'mail_body',
]);

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonRecord)
    : {};
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0
    ? value.trim()
    : null;
}

/**
 * The custom-detector key carried by a `detectors[]` entry, or null when the
 * entry is a built-in detector. Current configs put the key at the top level;
 * older ones nested it under `config`.
 */
function customDetectorKeyOf(entry: unknown): string | null {
  const record = asRecord(entry);
  if (asString(record.type)?.toUpperCase() !== 'CUSTOM') {
    return null;
  }
  return (
    asString(record.custom_detector_key) ??
    asString(asRecord(record.config).custom_detector_key)
  );
}

/** Point a `detectors[]` CUSTOM entry at `key`, wherever it stores the key. */
function rewriteCustomDetectorKey(entry: unknown, key: string): JsonRecord {
  const record = { ...asRecord(entry) };
  if (asString(asRecord(record.config).custom_detector_key)) {
    record.config = { ...asRecord(record.config), custom_detector_key: key };
    return record;
  }
  record.custom_detector_key = key;
  return record;
}

function normalizeHeaderCell(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, '_');
}

/**
 * Which dimension of a detector's findings carries the answer.
 *
 * A property of the ENGINE, not of the data. A TAG detector's finding type is
 * the label it asserts (`tag:Shell-company risk`) and its matched content is
 * the verdict (`hoch (5/12): amtswegig gelöscht; …`) — the answer. A classifier
 * is the other way round: the predicted label IS the finding type and the value
 * is prose reasoning. Written here and in `inquiries.service.ts` against the
 * same list, because a detector audit and a question author must not disagree
 * about it — getting it backwards produces zero matches and no error.
 */
function answerDimensionFor(
  pipelineType: string | null,
): 'findingType' | 'matchedContent' | null {
  if (!pipelineType) return null;
  switch (pipelineType.toUpperCase()) {
    // A code detector's label names the problem ("total_mismatch"); its value
    // is the evidence ("total 523 != 520"). A decision's answer is the
    // finding type too: `urgency:high`.
    case 'CODE_DETECTOR':
    case 'DECISION':
    case 'LLM':
    case 'TEXT_CLASSIFICATION':
    case 'IMAGE_CLASSIFICATION':
    case 'OBJECT_DETECTION':
      return 'findingType';
    default:
      return 'matchedContent';
  }
}

@Injectable()
export class CustomDetectorsService {
  private readonly logger = new Logger(CustomDetectorsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly aiProviderConfigService: AiProviderConfigService,
    @Optional() private readonly maskedCrypto?: MaskedConfigCryptoService,
    @Optional()
    @Inject(ACCESS_POLICY)
    private readonly policy?: AccessPolicy,
    @Optional() private readonly actors?: ActorContextService,
  ) {}

  /**
   * A level, or a list of columns, is refused where it would look like
   * protection and do nothing: a level on an image detector, a list on one
   * whose findings name their own columns.
   */
  private assertLevelFits(
    level: string | null,
    columns: readonly string[],
    pipelineSchema: Record<string, unknown>,
  ): void {
    if (columns.length && !judgesWholeTable(pipelineSchema)) {
      throw new BadRequestException(
        'Regex matches and GLiNER entities are in a column of their own, which is the one protected, so classifiedColumns does nothing here. Send an empty list.',
      );
    }
    if (level === null) return;
    if (!isDetectorLevel(level)) {
      throw new BadRequestException(
        `columnClassification is one of ${DETECTOR_LEVELS.join(', ')}, or null.`,
      );
    }
    if (!canClassifyColumns(pipelineSchema)) {
      throw new BadRequestException(
        'Image detectors look at pictures, which have no columns, so they cannot have a column classification. Clear it first.',
      );
    }
  }

  /**
   * Lowering or clearing a detector's column level, or deleting the detector,
   * shows the columns it masks (DQ §5.8). So does changing which columns it
   * protects when it judges a whole table, unless to every column: even one
   * more name can, where a table had none of the others and was protected
   * whole. Or making it a detector that finds its own. As everywhere, nobody shows more
   * than they may read: it takes `data.unmask` on the whole workspace, since
   * the detector may run on any source. Unknown callers are refused.
   */
  private async assertMayLoosen(
    from: DetectorProtection,
    to: DetectorProtection,
  ): Promise<void> {
    const rank = (level: string | null) =>
      (DETECTOR_LEVELS as readonly string[]).indexOf(level ?? '');
    const listed = (names: readonly string[]) =>
      names
        .map((name) => name.toLowerCase())
        .sort()
        .join('\n');
    const looserTable =
      from.level !== null &&
      from.wholeTable &&
      (!to.wholeTable ||
        (to.columns.length > 0 && listed(to.columns) !== listed(from.columns)));
    if (rank(to.level) >= rank(from.level) && !looserTable) return;
    const held =
      this.policy && this.actors
        ? await this.policy.capabilities(this.actors.current())
        : null;
    if (held?.has('data.unmask')) return;
    throw new ForbiddenException({
      statusCode: 403,
      error: 'Forbidden',
      code: 'UNMASK_REQUIRED',
      capability: 'data.unmask',
      message:
        'This detector protects columns. Lowering or clearing its column classification, choosing other columns, or deleting it, needs Data reader, unmasked, on the workspace.',
    });
  }

  private get crypto(): MaskedConfigCryptoService {
    // Stateless (it only holds the application key), so a spec that builds
    // the service by hand gets a working one without wiring it.
    return this.maskedCrypto ?? new MaskedConfigCryptoService();
  }

  private parseDelimitedLine(line: string, delimiter: string): string[] {
    const cells: string[] = [];
    let current = '';
    let inQuotes = false;

    for (let index = 0; index < line.length; index += 1) {
      const char = line[index];

      if (char === '"') {
        const next = line[index + 1];
        if (inQuotes && next === '"') {
          current += '"';
          index += 1;
          continue;
        }
        inQuotes = !inQuotes;
        continue;
      }

      if (char === delimiter && !inQuotes) {
        cells.push(current.trim());
        current = '';
        continue;
      }

      current += char;
    }

    cells.push(current.trim());
    return cells;
  }

  private parseCsvLikeContent(
    content: string,
    delimiter: ',' | '\t',
    format: 'csv' | 'tsv',
    opts: { labelColumn?: string; textColumn?: string } = {},
  ): ParsedTrainingExamplesDraft {
    const nonEmptyLines = content
      .split(/\r?\n/)
      .map((line, index) => ({
        value: line.trim(),
        lineNumber: index + 1,
      }))
      .filter((entry) => entry.value.length > 0);

    if (nonEmptyLines.length === 0) {
      return {
        format,
        totalRows: 0,
        skippedRows: 0,
        warnings: [],
        examples: [],
        skippedReasons: { missingLabel: 0, missingText: 0, duplicates: 0 },
      };
    }

    const parsedRows = nonEmptyLines.map((entry) => ({
      lineNumber: entry.lineNumber,
      cells: this.parseDelimitedLine(entry.value, delimiter),
    }));

    const warnings: string[] = [];
    let startIndex = 0;
    let labelIndex = 0;
    let textIndex = 1;
    const firstRowCells = parsedRows[0]?.cells ?? [];
    const firstRowHeaders = firstRowCells.map(normalizeHeaderCell);
    const availableColumns = firstRowCells.filter((h) => h.length > 0);

    const detectedLabelIndex = opts.labelColumn
      ? firstRowHeaders.findIndex(
          (h) => h === normalizeHeaderCell(opts.labelColumn!),
        )
      : firstRowHeaders.findIndex((header) =>
          TRAINING_LABEL_HEADERS.has(header),
        );
    const detectedTextIndex = opts.textColumn
      ? firstRowHeaders.findIndex(
          (h) => h === normalizeHeaderCell(opts.textColumn!),
        )
      : firstRowHeaders.findIndex((header) =>
          TRAINING_TEXT_HEADERS.has(header),
        );

    let detectedLabelColumn: string | undefined;
    let detectedTextColumn: string | undefined;

    if (detectedLabelIndex >= 0 && detectedTextIndex >= 0) {
      startIndex = 1;
      labelIndex = detectedLabelIndex;
      textIndex = detectedTextIndex;
      detectedLabelColumn = firstRowCells[labelIndex];
      detectedTextColumn = firstRowCells[textIndex];
      warnings.push('Detected header row and skipped it.');
    }

    const examples: ParsedTrainingExampleDto[] = [];
    let totalRows = 0;
    let skippedMissingLabel = 0;
    let skippedMissingText = 0;

    for (let index = startIndex; index < parsedRows.length; index += 1) {
      const row = parsedRows[index];
      if (!row) {
        continue;
      }

      totalRows += 1;
      const label = asString(row.cells[labelIndex]);
      const text = asString(row.cells[textIndex]);

      if (!label && !text) {
        skippedMissingLabel += 1;
        skippedMissingText += 1;
        continue;
      }
      if (!label) {
        skippedMissingLabel += 1;
        continue;
      }
      if (!text) {
        skippedMissingText += 1;
        continue;
      }

      examples.push({
        label,
        text,
        accepted: true,
        source: 'upload',
        lineNumber: row.lineNumber,
      });
    }

    const skippedRows = totalRows - examples.length;

    return {
      format,
      totalRows,
      skippedRows,
      warnings,
      examples,
      availableColumns:
        availableColumns.length > 0 ? availableColumns : undefined,
      detectedLabelColumn,
      detectedTextColumn,
      skippedReasons: {
        missingLabel: skippedMissingLabel,
        missingText: skippedMissingText,
        duplicates: 0,
      },
    };
  }

  private parsePlainTextContent(content: string): ParsedTrainingExamplesDraft {
    const lines = content
      .split(/\r?\n/)
      .map((line, index) => ({
        value: line.trim(),
        lineNumber: index + 1,
      }))
      .filter((entry) => entry.value.length > 0);

    const examples: ParsedTrainingExampleDto[] = [];
    const warnings: string[] = [];
    let totalRows = 0;
    let skippedRows = 0;
    let headerSkipped = false;

    for (const line of lines) {
      totalRows += 1;

      let label: string | null = null;
      let text: string | null = null;
      if (line.value.includes('|')) {
        const separatorIndex = line.value.indexOf('|');
        label = asString(line.value.slice(0, separatorIndex));
        text = asString(line.value.slice(separatorIndex + 1));
      } else if (line.value.includes('\t')) {
        const separatorIndex = line.value.indexOf('\t');
        label = asString(line.value.slice(0, separatorIndex));
        text = asString(line.value.slice(separatorIndex + 1));
      } else if (line.value.includes(',')) {
        const cells = this.parseDelimitedLine(line.value, ',');
        label = asString(cells[0]);
        text = asString(cells[1]);
      }

      if (!label || !text) {
        skippedRows += 1;
        continue;
      }

      const normalizedLabel = normalizeHeaderCell(label);
      const normalizedText = normalizeHeaderCell(text);
      if (
        !headerSkipped &&
        TRAINING_LABEL_HEADERS.has(normalizedLabel) &&
        TRAINING_TEXT_HEADERS.has(normalizedText)
      ) {
        skippedRows += 1;
        headerSkipped = true;
        warnings.push('Detected header row and skipped it.');
        continue;
      }

      examples.push({
        label,
        text,
        accepted: true,
        source: 'upload',
        lineNumber: line.lineNumber,
      });
    }

    return {
      format: 'txt',
      totalRows,
      skippedRows,
      warnings,
      examples,
    };
  }

  private parseJsonTrainingExamples(
    content: string,
  ): ParsedTrainingExamplesDraft {
    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch {
      throw new BadRequestException('JSON file could not be parsed.');
    }

    const asArray = Array.isArray(parsed)
      ? parsed
      : asRecord(parsed).training_examples;
    if (!Array.isArray(asArray)) {
      throw new BadRequestException(
        'JSON must be an array or include a training_examples array.',
      );
    }

    const examples: ParsedTrainingExampleDto[] = [];
    let skippedRows = 0;
    for (const item of asArray) {
      const row = asRecord(item);
      const label =
        asString(row.label) ??
        asString(row.class) ??
        asString(row.category) ??
        asString(row.intent);
      const text =
        asString(row.text) ??
        asString(row.example) ??
        asString(row.content) ??
        asString(row.message);

      if (!label || !text) {
        skippedRows += 1;
        continue;
      }

      examples.push({
        label,
        text,
        accepted: true,
        source: 'upload',
      });
    }

    return {
      format: 'json',
      totalRows: asArray.length,
      skippedRows,
      warnings: [],
      examples,
    };
  }

  private findTrainingHeaderIndex(
    headers: string[],
    knownHeaders: Set<string>,
  ) {
    return headers.findIndex((header) => {
      if (knownHeaders.has(header)) {
        return true;
      }

      const headerParts = header.split('_').filter((part) => part.length > 0);
      return headerParts.some((part) => knownHeaders.has(part));
    });
  }

  private dedupeTrainingExamples(examples: ParsedTrainingExampleDto[]): {
    deduped: ParsedTrainingExampleDto[];
    duplicateCount: number;
  } {
    const seen = new Set<string>();
    const deduped: ParsedTrainingExampleDto[] = [];
    let duplicateCount = 0;

    for (const example of examples) {
      const key = `${example.label.toLowerCase()}\u0000${example.text.toLowerCase()}`;
      if (seen.has(key)) {
        duplicateCount += 1;
        continue;
      }
      seen.add(key);
      deduped.push(example);
    }

    return { deduped, duplicateCount };
  }

  parseTrainingExamplesUpload(
    fileBuffer: Buffer,
    fileName: string,
    opts: { labelColumn?: string; textColumn?: string } = {},
  ): ParseTrainingExamplesResponseDto {
    if (!fileBuffer || fileBuffer.length === 0) {
      throw new BadRequestException('Uploaded file is empty.');
    }

    if (fileBuffer.length > TRAINING_FILE_MAX_BYTES) {
      throw new BadRequestException(
        `Uploaded file is too large. Max size is ${Math.floor(TRAINING_FILE_MAX_BYTES / 1024 / 1024)} MB.`,
      );
    }

    const extension = path.extname(fileName).toLowerCase();
    if (!TRAINING_FILE_ALLOWED_EXTENSIONS.has(extension)) {
      throw new BadRequestException(
        `Unsupported file type "${extension || 'unknown'}". Supported: ${Array.from(TRAINING_FILE_ALLOWED_EXTENSIONS).join(', ')}`,
      );
    }

    const content = fileBuffer.toString('utf8').replace(/^\uFEFF/, '');
    if (content.trim().length === 0) {
      throw new BadRequestException('Uploaded file has no parseable text.');
    }

    const parsed: ParsedTrainingExamplesDraft =
      extension === '.csv'
        ? this.parseCsvLikeContent(content, ',', 'csv', opts)
        : extension === '.tsv'
          ? this.parseCsvLikeContent(content, '\t', 'tsv', opts)
          : extension === '.json'
            ? this.parseJsonTrainingExamples(content)
            : this.parsePlainTextContent(content);

    const deduped = this.dedupeTrainingExamples(parsed.examples);
    const warnings = [...parsed.warnings];
    if (deduped.duplicateCount > 0) {
      warnings.push(
        `Dropped ${deduped.duplicateCount} duplicate example${deduped.duplicateCount === 1 ? '' : 's'}.`,
      );
    }

    if (deduped.deduped.length === 0) {
      throw new BadRequestException(
        'No valid training examples found. Expected rows in the form "label|text" or CSV columns for label/text.',
      );
    }

    const skippedReasons = parsed.skippedReasons
      ? { ...parsed.skippedReasons, duplicates: deduped.duplicateCount }
      : undefined;

    return {
      format: parsed.format,
      totalRows: parsed.totalRows,
      importedRows: deduped.deduped.length,
      skippedRows: parsed.skippedRows + deduped.duplicateCount,
      warnings,
      examples: deduped.deduped,
      availableColumns: parsed.availableColumns,
      detectedLabelColumn: parsed.detectedLabelColumn,
      detectedTextColumn: parsed.detectedTextColumn,
      skippedReasons,
    };
  }

  private isUniqueConstraintError(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: string }).code === 'P2002'
    );
  }

  private validateDetectorName(name: string | undefined): void {
    if (!name || name.trim().length === 0) {
      throw new BadRequestException('Detector name must not be empty');
    }
  }

  private normalizeKey(value: string): string {
    const normalized = trimBothOf(
      value
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '_'),
      /_/,
    );
    return normalized.length > 0
      ? normalized
      : `cust_${randomUUID().slice(0, 8)}`;
  }

  private buildDefaultPipelineSchema(params: {
    key: string;
    name: string;
    description?: string | null;
  }): JsonRecord {
    const { key, name, description } = params;
    return {
      custom_detector_key: key,
      name,
      description: description ?? undefined,
      languages: ['de', 'en'],
      confidence_threshold: 0.7,
      max_findings: 100,
      pipeline_schema: {
        model: { name: 'fastino/gliner2.5-base-v1', path: null },
        entities: {},
        classification: {},
        validation: { confidence_threshold: 0.7, rules: [] },
      },
    };
  }

  private canonicalizePipelineSchema(input: {
    key: string;
    name: string;
    description?: string | null;
    pipelineSchema: Record<string, unknown>;
  }): JsonRecord {
    const incoming = input.pipelineSchema;
    const schemaType = (incoming.type as string | undefined) ?? 'GLINER2';

    // Transformer, LLM and TAG pipeline types store config directly in
    // pipeline_schema — don't merge GLINER2 defaults (entities/classification/
    // validation) on top.
    if (
      CustomDetectorsService.TRANSFORMER_PIPELINE_TYPES.has(schemaType) ||
      schemaType === 'LLM' ||
      schemaType === CustomDetectorsService.TAG_PIPELINE_TYPE
    ) {
      const config: JsonRecord = {
        custom_detector_key: input.key,
        name: input.name,
        pipeline_schema: incoming,
      };
      if (input.description) config.description = input.description;
      return config;
    }

    const defaults = this.buildDefaultPipelineSchema(input);

    const config: JsonRecord = {
      ...defaults,
      custom_detector_key: input.key,
      name: input.name,
      description: input.description ?? undefined,
      pipeline_schema: {
        ...asRecord(defaults.pipeline_schema),
        ...asRecord(incoming),
      },
    };

    for (const [entryKey, entryValue] of Object.entries(config)) {
      if (entryValue === undefined) {
        delete config[entryKey];
      }
    }

    return config;
  }

  /**
   * The placeholder engine. A TAG detector runs nothing and reads no content:
   * it exists to give an assertion a CUSTOM connector notebook makes — via
   * `Asset(tags={"<key>": "<value>"})` — a stable identity, label and severity.
   * It is deliberately not selectable in a source's detector list; the runner
   * hydration adds every active one to a CUSTOM source's recipe instead.
   */
  static readonly TAG_PIPELINE_TYPE = TAG_PIPELINE_TYPE;

  private static readonly SEVERITY_LEVELS = [
    'critical',
    'high',
    'medium',
    'low',
    'info',
  ];

  private static readonly TRANSFORMER_PIPELINE_TYPES = new Set([
    'TEXT_CLASSIFICATION',
    'IMAGE_CLASSIFICATION',
    'OBJECT_DETECTION',
  ]);

  /**
   * Validate that `field`, if present on `schema`, is a number within the given
   * bounds. No-op when the field is absent — callers only pass fields that are
   * meaningful for the pipeline type currently being validated.
   */
  private validateNumberRange(
    schema: Record<string, unknown>,
    field: string,
    options: { min?: number; max?: number; integer?: boolean } = {},
  ): void {
    const value = schema[field];
    if (value === undefined || value === null) {
      return;
    }
    if (typeof value !== 'number' || Number.isNaN(value)) {
      throw new BadRequestException(`${field} must be a number`);
    }
    if (options.integer && !Number.isInteger(value)) {
      throw new BadRequestException(`${field} must be an integer`);
    }
    if (options.min !== undefined && value < options.min) {
      throw new BadRequestException(`${field} must be >= ${options.min}`);
    }
    if (options.max !== undefined && value > options.max) {
      throw new BadRequestException(`${field} must be <= ${options.max}`);
    }
  }

  /**
   * Best-effort compile check for a REGEX pipeline pattern. Translates RE2's
   * `(?P<name>` named-group syntax to JS's `(?<name>`, then attempts
   * `new RegExp(...)`. Returns `ok: true` when the pattern uses constructs
   * (e.g. `\p{...}` Unicode property escapes) that this translation can't
   * safely validate — we never want to false-reject a pattern that may be
   * valid RE2 but isn't a 1:1 match for JS regex syntax.
   */
  private compileRegexForValidation(pattern: string): {
    ok: boolean;
    error?: string;
  } {
    const translated = pattern.replace(/\(\?P<([^>]+)>/g, '(?<$1>');
    // RE2 inline flag groups like `(?i)` / `(?is:...)` are valid RE2 but not
    // JS regex syntax — skip validation rather than false-reject them.
    if (/\(\?-?[a-zA-Z]+[):]/.test(translated)) {
      return { ok: true };
    }
    const usesUnicodeProperties = /\\[pP]\{/.test(translated);
    try {
      new RegExp(translated, usesUnicodeProperties ? 'u' : undefined);
      return { ok: true };
    } catch (error) {
      if (usesUnicodeProperties) {
        return { ok: true };
      }
      return {
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  /** Public so MCP's validate_detector_config tool can dry-run it. */
  validatePipelineSchema(schema: Record<string, unknown>): void {
    const schemaType = (schema.type as string | undefined) ?? 'GLINER2';
    const validTypes = [
      'GLINER2',
      'REGEX',
      'LLM',
      'TEXT_CLASSIFICATION',
      'IMAGE_CLASSIFICATION',
      'OBJECT_DETECTION',
      CustomDetectorsService.TAG_PIPELINE_TYPE,
      CODE_DETECTOR_PIPELINE_TYPE,
      DECISION_PIPELINE_TYPE,
    ];
    if (!validTypes.includes(schemaType)) {
      throw new BadRequestException(
        `Unknown pipeline schema type '${schemaType}'. Must be one of: ${validTypes.join(', ')}`,
      );
    }

    if (schemaType === CODE_DETECTOR_PIPELINE_TYPE) {
      // Its own rules: code, packages, variables, secrets, fields, limits.
      // None of the numeric knobs below mean anything to a notebook.
      validateCodeDetectorSchema(schema);
      return;
    }

    if (schemaType === DECISION_PIPELINE_TYPE) {
      // Its own rules too: a model name, typed questions, one secret.
      validateDecisionSchema(schema);
      return;
    }

    // Numeric range checks apply only to fields the client actually supplied;
    // each field is only meaningful for a subset of pipeline types, but
    // checking presence rather than gating on schemaType keeps this simple
    // and never rejects a field that isn't part of the payload.
    this.validateNumberRange(schema, 'confidence_threshold', {
      min: 0,
      max: 1,
    });
    this.validateNumberRange(schema, 'temperature', { min: 0, max: 2 });
    this.validateNumberRange(schema, 'top_k', { min: 1, integer: true });
    this.validateNumberRange(schema, 'chunk_size', { min: 1, integer: true });
    this.validateNumberRange(schema, 'chunk_overlap', {
      min: 0,
      integer: true,
    });
    this.validateNumberRange(schema, 'max_tokens', { min: 1, integer: true });
    this.validateNumberRange(schema, 'max_findings', {
      min: 1,
      integer: true,
    });
    if (
      typeof schema.chunk_size === 'number' &&
      typeof schema.chunk_overlap === 'number' &&
      schema.chunk_overlap >= schema.chunk_size
    ) {
      throw new BadRequestException(
        'chunk_overlap must be smaller than chunk_size',
      );
    }

    if (schemaType === CustomDetectorsService.TAG_PIPELINE_TYPE) {
      if (
        schema.label !== undefined &&
        (typeof schema.label !== 'string' || schema.label.trim().length === 0)
      ) {
        throw new BadRequestException(
          'TAG pipeline schema label must be a non-empty string',
        );
      }
      if (
        schema.severity !== undefined &&
        (typeof schema.severity !== 'string' ||
          !CustomDetectorsService.SEVERITY_LEVELS.includes(schema.severity))
      ) {
        throw new BadRequestException(
          `TAG pipeline schema severity must be one of: ${CustomDetectorsService.SEVERITY_LEVELS.join(', ')}`,
        );
      }
      validateTagSchema(schema);
      // Returns before the GLINER2 fall-through below: a tag detector has no
      // entities and no classification tasks, and never will.
      return;
    }

    if (schemaType === 'REGEX') {
      const hasPatterns =
        schema.patterns &&
        typeof schema.patterns === 'object' &&
        Object.keys(schema.patterns).length > 0;
      if (!hasPatterns) {
        throw new BadRequestException(
          'REGEX pipeline schema must define at least one pattern',
        );
      }
      for (const [patternName, rawDef] of Object.entries(
        schema.patterns as Record<string, unknown>,
      )) {
        const def = asRecord(rawDef);
        if (def.literal === true) {
          continue;
        }
        const patternValue = def.pattern;
        if (typeof patternValue !== 'string' || patternValue.length === 0) {
          continue;
        }
        const compiled = this.compileRegexForValidation(patternValue);
        if (!compiled.ok) {
          throw new BadRequestException(
            `REGEX pattern '${patternName}' failed to compile: ${compiled.error}`,
          );
        }
      }
      return;
    }

    if (schemaType === 'LLM') {
      if (!schema.system_prompt || typeof schema.system_prompt !== 'string') {
        throw new BadRequestException(
          'LLM (AI) pipeline schema must define a system_prompt string',
        );
      }
      if (schema.provider_runtime !== undefined) {
        throw new BadRequestException(
          'provider_runtime is injected by the server and must not be supplied by clients',
        );
      }
      return;
    }

    // Transformer pipeline types — require a model (except IMAGE_CLASSIFICATION which has a default)
    if (CustomDetectorsService.TRANSFORMER_PIPELINE_TYPES.has(schemaType)) {
      if (
        schemaType !== 'IMAGE_CLASSIFICATION' &&
        (!schema.model || typeof schema.model !== 'string')
      ) {
        throw new BadRequestException(
          `${schemaType} pipeline schema must define a model`,
        );
      }
      return;
    }

    // GLINER2 — default
    const hasEntities =
      schema.entities &&
      typeof schema.entities === 'object' &&
      Object.keys(schema.entities).length > 0;
    const hasClassification =
      schema.classification &&
      typeof schema.classification === 'object' &&
      Object.keys(schema.classification).length > 0;

    if (!hasEntities && !hasClassification) {
      throw new BadRequestException(
        'Pipeline schema must define at least one entity or one classification task',
      );
    }
  }

  /**
   * Resolve the AI provider credential FK for a detector. LLM detectors require
   * a valid `aiProviderConfigId`; all other types must not carry one (returns null).
   */
  private async resolveAiProviderConfigId(
    pipelineSchema: Record<string, unknown>,
    requested: string | null | undefined,
  ): Promise<string | null> {
    const schemaType = (pipelineSchema.type as string | undefined) ?? 'GLINER2';
    if (schemaType !== 'LLM') {
      return null;
    }
    if (!requested || typeof requested !== 'string') {
      throw new BadRequestException(
        'LLM (AI) detectors require aiProviderConfigId referencing a configured AI provider credential',
      );
    }
    // Throws NotFoundException when the credential does not exist.
    await this.aiProviderConfigService.get(requested);
    return requested;
  }

  /**
   * The pipeline schema as it is stored: the secrets of an engine that carries
   * them (a code detector's credentials, a decision detector's API key)
   * encrypted and merged as a patch onto what is already stored (see
   * mergeDetectorSecrets). Other pipeline types pass through untouched.
   *
   * Stored secrets carry over only within one engine: a detector switched from
   * code to decision does not inherit credentials meant for something else.
   *
   * A decision detector's key also stays with the endpoint it was entered for
   * (see decisionEndpointKey): change the provider or the API base and the
   * stored key is dropped unless the same request supplies a new one.
   */
  private withStoredSecrets(
    incoming: Record<string, unknown>,
    existing: Record<string, unknown> | null,
  ): Record<string, unknown> {
    if (!carriesSecrets(incoming)) {
      return incoming;
    }
    const sameEngine =
      carriesSecrets(existing) &&
      String(existing?.type).toUpperCase() ===
        String(incoming.type).toUpperCase();
    const sameEndpoint =
      !isDecisionSchema(incoming) ||
      decisionEndpointKey(existing) === decisionEndpointKey(incoming);
    const stored = sameEngine && sameEndpoint ? existing?.secrets : undefined;
    const secrets = mergeDetectorSecrets(stored, incoming.secrets, (value) =>
      this.crypto.encryptString(value),
    );
    const next: Record<string, unknown> = { ...incoming };
    delete next.secrets;
    if (Object.keys(secrets).length > 0) {
      next.secrets = secrets;
    }
    return next;
  }

  /**
   * Everything a CLI process needs to run a detector, injected at dispatch and
   * never stored: LLM provider credentials, a decision detector's decrypted
   * API key, and for a code detector its decrypted secrets, its database id
   * and its uploaded files (name + content hash, and a download URL when the
   * caller knows the namespaced API base).
   * Public: scans, test scenarios and notebook previews all dispatch through it.
   *
   * `filesBaseUrl` is required for every dispatch that reaches a CLI process
   * (scan, test, preview): without it files_runtime carries no download URL
   * and the CLI downloads nothing, so the rule runs against an empty
   * ctx.files. Callers that stage the bytes themselves (notebook runs on local
   * disk) delete files_runtime after this returns.
   */
  async prepareRuntimePipelineSchema(
    row: {
      id: string;
      pipelineSchema: unknown;
      aiProviderConfigId?: string | null;
    },
    options: { filesBaseUrl?: string | null } = {},
  ): Promise<Record<string, unknown>> {
    const schema = await this.injectLlmProviderRuntime(
      asRecord(row.pipelineSchema),
      row.aiProviderConfigId ?? null,
    );
    if (!carriesSecrets(schema)) {
      return schema;
    }
    const secrets = asRecord(schema.secrets);
    const decrypted: Record<string, string> = {};
    for (const [key, value] of Object.entries(secrets)) {
      if (typeof value !== 'string') continue;
      decrypted[key] = this.crypto.isEncryptedValue(value)
        ? this.crypto.decryptString(value)
        : value;
    }
    if (!isCodeDetectorSchema(schema)) {
      // A decision detector: the key is all the scan needs from here.
      return { ...schema, secrets: decrypted };
    }
    const files = await this.prisma.customDetectorFile.findMany({
      where: { customDetectorId: row.id },
      select: {
        id: true,
        fileName: true,
        contentHash: true,
        fileSizeBytes: true,
      },
      orderBy: { fileName: 'asc' },
    });
    const base = options.filesBaseUrl?.replace(/\/+$/, '');
    return {
      ...schema,
      secrets: decrypted,
      custom_detector_id: row.id,
      files_runtime: files.map((file) => ({
        id: file.id,
        name: file.fileName,
        content_hash: file.contentHash,
        size_bytes: file.fileSizeBytes,
        ...(base
          ? {
              url: `${base}/custom-detectors/${encodeURIComponent(row.id)}/files/${encodeURIComponent(file.id)}/content`,
            }
          : {}),
      })),
    };
  }

  /**
   * For LLM detectors, resolve the configured provider credential (decrypting the
   * API key) and inject a runtime-only `provider_runtime` block into the pipeline
   * schema so the CLI worker can call the provider directly. No-op for other types.
   * Public: the test-scenario path (CustomDetectorTestsService) must inject the
   * same runtime before dispatching `evaluate-file`, or LLM detectors fail.
   */
  async injectLlmProviderRuntime(
    pipelineSchema: Record<string, unknown>,
    aiProviderConfigId: string | null,
  ): Promise<Record<string, unknown>> {
    const schemaType = (pipelineSchema.type as string | undefined) ?? 'GLINER2';
    if (schemaType !== 'LLM') {
      return pipelineSchema;
    }
    if (!aiProviderConfigId) {
      throw new BadRequestException(
        'LLM (AI) detector is missing an AI provider credential and cannot be dispatched',
      );
    }
    const runtime =
      await this.aiProviderConfigService.getRuntimeConfig(aiProviderConfigId);
    return {
      ...pipelineSchema,
      provider_runtime: {
        provider: runtime.provider,
        model: runtime.model,
        api_key: runtime.apiKey || KEYLESS_API_KEY,
        base_url: runtime.baseUrl ?? null,
        context_size: runtime.contextSize ?? null,
        supports_vision: runtime.supportsVision ?? false,
      },
    };
  }

  private toTrainingRunDto(
    run: CustomDetectorTrainingRun,
  ): CustomDetectorTrainingRunDto {
    return {
      id: run.id,
      customDetectorId: run.customDetectorId,
      sourceId: run.sourceId,
      status: run.status,
      strategy: run.strategy,
      startedAt: run.startedAt,
      completedAt: run.completedAt,
      durationMs: run.durationMs,
      trainedExamples: run.trainedExamples,
      positiveExamples: run.positiveExamples,
      negativeExamples: run.negativeExamples,
      metrics: run.metrics as Record<string, unknown> | null,
      modelArtifactPath: run.modelArtifactPath,
      configHash: run.configHash,
      errorMessage: run.errorMessage,
      createdAt: run.createdAt,
      updatedAt: run.updatedAt,
    };
  }

  private toResponse(
    detector: CustomDetector & {
      trainingRuns?: CustomDetectorTrainingRun[];
    },
    usage?: DetectorUsageStats,
  ): CustomDetectorResponseDto {
    const latestRun = detector.trainingRuns?.[0] ?? null;
    // Secret values are write-only: a response carries their names only.
    const { schema: pipelineSchema, secretKeys } = maskDetectorSecrets(
      asRecord((detector as any).pipelineSchema),
    );
    const detectorType =
      typeof pipelineSchema.type === 'string' && pipelineSchema.type
        ? pipelineSchema.type
        : null;
    return {
      id: detector.id,
      key: detector.key,
      name: detector.name,
      description: detector.description,
      pipelineSchema,
      // Lifted out of the pipeline blob so `GET /custom-detectors | jq` is an
      // audit rather than the first of twenty round-trips.
      detectorType,
      severity:
        typeof pipelineSchema.severity === 'string'
          ? pipelineSchema.severity
          : null,
      answerDimension: answerDimensionFor(detectorType),
      ...(carriesSecrets(pipelineSchema) ? { secretKeys } : {}),
      aiProviderConfigId: (detector as any).aiProviderConfigId ?? null,
      columnClassification: isDetectorLevel(detector.columnClassification)
        ? detector.columnClassification
        : null,
      classifiedColumns: detector.classifiedColumns ?? [],
      isActive: detector.isActive,
      version: detector.version,
      lastTrainedAt: detector.lastTrainedAt,
      lastTrainingSummary: detector.lastTrainingSummary as Record<
        string,
        unknown
      > | null,
      latestTrainingRun: latestRun ? this.toTrainingRunDto(latestRun) : null,
      findingsCount: usage?.findingsCount ?? 0,
      sourcesUsingCount: usage?.sourcesUsingCount ?? 0,
      sourcesWithFindingsCount: usage?.sourcesWithFindingsCount ?? 0,
      recentSourceNames: usage?.recentSourceNames ?? [],
      sourcesUsing: usage?.sourcesUsing ?? [],
      createdAt: detector.createdAt,
      updatedAt: detector.updatedAt,
    };
  }

  private async buildUsageStats(
    detectorIds: string[],
  ): Promise<Map<string, DetectorUsageStats>> {
    const map = new Map<string, DetectorUsageStats>();
    if (detectorIds.length === 0) {
      return map;
    }

    const detectorIdSql = detectorIds.map((id) => Prisma.sql`${id}`);

    const sourceUsageRows = await this.prisma.$queryRaw<
      Array<{
        detector_id: string;
        source_count: number;
        source_names: string[] | null;
        source_ids: string[] | null;
      }>
    >(Prisma.sql`
      WITH expanded AS (
        SELECT
          elem.value AS detector_id,
          s.id AS source_id,
          s.name AS source_name,
          s.updated_at AS updated_at
        FROM sources s
        CROSS JOIN LATERAL jsonb_array_elements_text(COALESCE(s.config->'custom_detectors', '[]'::jsonb)) AS elem(value)
        WHERE elem.value IN (${Prisma.join(detectorIdSql)})
      ),
      dedup AS (
        SELECT
          detector_id,
          source_id,
          MAX(source_name) AS source_name,
          MAX(updated_at) AS updated_at
        FROM expanded
        GROUP BY detector_id, source_id
      )
      SELECT
        detector_id,
        COUNT(*)::int AS source_count,
        ARRAY_AGG(source_name ORDER BY updated_at DESC) AS source_names,
        ARRAY_AGG(source_id::text ORDER BY updated_at DESC) AS source_ids
      FROM dedup
      GROUP BY detector_id
    `);

    for (const row of sourceUsageRows) {
      const names = Array.isArray(row.source_names) ? row.source_names : [];
      const ids = Array.isArray(row.source_ids) ? row.source_ids : [];
      const sourcesUsing = names.map((name, i) => ({ id: ids[i] ?? '', name }));
      map.set(row.detector_id, {
        sourcesUsingCount: Number(row.source_count ?? 0),
        sourcesWithFindingsCount: 0,
        findingsCount: 0,
        recentSourceNames: names.slice(0, 5),
        sourcesUsing: sourcesUsing.slice(0, 5),
      });
    }

    // One grouped pass over the detector's findings answers both "how many
    // sources produced findings" and "how many findings" — the latter used to
    // be a separate `_count: { select: { findings: true } }` on every read
    // path, which Prisma compiles into a correlated subquery per detector.
    const findingsUsageRows = await this.prisma.$queryRaw<
      Array<{
        detector_id: string;
        sources_with_findings_count: number;
        findings_count: number;
      }>
    >(Prisma.sql`
      SELECT
        custom_detector_id AS detector_id,
        COUNT(DISTINCT source_id)::int AS sources_with_findings_count,
        COUNT(*)::int AS findings_count
      FROM findings
      WHERE custom_detector_id IN (${Prisma.join(detectorIdSql)})
      GROUP BY custom_detector_id
    `);

    for (const row of findingsUsageRows) {
      const existing = map.get(row.detector_id) ?? {
        sourcesUsingCount: 0,
        sourcesWithFindingsCount: 0,
        findingsCount: 0,
        recentSourceNames: [],
        sourcesUsing: [],
      };
      map.set(row.detector_id, {
        ...existing,
        sourcesWithFindingsCount: Number(row.sources_with_findings_count ?? 0),
        findingsCount: Number(row.findings_count ?? 0),
      });
    }

    return map;
  }

  async list(
    query: ListCustomDetectorsQueryDto,
  ): Promise<CustomDetectorResponseDto[]> {
    const includeInactive = query.includeInactive === true;
    const detectors = await this.prisma.customDetector.findMany({
      where: includeInactive ? undefined : { isActive: true },
      include: {
        trainingRuns: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
      orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
    });

    const usageByDetector = await this.buildUsageStats(
      detectors.map((detector) => detector.id),
    );

    return detectors.map((detector) =>
      this.toResponse(detector, usageByDetector.get(detector.id)),
    );
  }

  async getById(id: string): Promise<CustomDetectorResponseDto> {
    const detector = await this.prisma.customDetector.findUnique({
      where: { id },
      include: {
        trainingRuns: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    if (!detector) {
      throw new NotFoundException(`Custom detector with ID ${id} not found`);
    }

    const usageByDetector = await this.buildUsageStats([id]);
    return this.toResponse(detector, usageByDetector.get(id));
  }

  async create(
    dto: CreateCustomDetectorDto,
  ): Promise<CustomDetectorResponseDto> {
    this.validateDetectorName(dto.name);
    const key = this.normalizeKey(dto.key ?? `cust_${dto.name}`);
    this.validatePipelineSchema(dto.pipelineSchema);
    const columnClassification = dto.columnClassification ?? null;
    const classifiedColumns = columnNames(dto.classifiedColumns ?? []);
    this.assertLevelFits(
      columnClassification,
      classifiedColumns,
      dto.pipelineSchema,
    );
    const aiProviderConfigId = await this.resolveAiProviderConfigId(
      dto.pipelineSchema,
      dto.aiProviderConfigId,
    );
    const pipelineSchema = withNotebookRevision(
      this.withStoredSecrets(dto.pipelineSchema, null),
      null,
    );

    let detector;
    try {
      detector = await this.prisma.customDetector.create({
        data: {
          key,
          name: dto.name,
          description: dto.description,
          pipelineSchema: pipelineSchema as Prisma.InputJsonValue,
          aiProviderConfigId,
          columnClassification,
          classifiedColumns,
          isActive: dto.isActive ?? true,
        } as any,
        include: {
          trainingRuns: { orderBy: { createdAt: 'desc' }, take: 1 },
        },
      });
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException(
          `Custom detector key already exists: ${key}`,
        );
      }
      throw error;
    }

    return this.toResponse(detector);
  }

  async update(
    id: string,
    dto: UpdateCustomDetectorDto,
  ): Promise<CustomDetectorResponseDto> {
    const existing = await this.prisma.customDetector.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException(`Custom detector with ID ${id} not found`);
    }

    if (dto.name !== undefined) {
      this.validateDetectorName(dto.name);
    }
    const nextKey = this.normalizeKey(dto.key ?? existing.key);
    const nextName = dto.name ?? existing.name;
    const nextDescription =
      dto.description !== undefined ? dto.description : existing.description;
    const existingSchema = asRecord((existing as any).pipelineSchema);
    if (dto.pipelineSchema !== undefined) {
      this.validatePipelineSchema(dto.pipelineSchema);
    }
    const nextPipelineSchema =
      dto.pipelineSchema !== undefined
        ? withNotebookRevision(
            this.withStoredSecrets(dto.pipelineSchema, existingSchema),
            existingSchema,
          )
        : (existingSchema as Record<string, unknown>);

    const nextLevel =
      dto.columnClassification !== undefined
        ? dto.columnClassification
        : (existing.columnClassification ?? null);
    const currentColumns = existing.classifiedColumns ?? [];
    const nextColumns = dto.classifiedColumns
      ? columnNames(dto.classifiedColumns)
      : currentColumns;
    this.assertLevelFits(nextLevel, nextColumns, nextPipelineSchema);
    await this.assertMayLoosen(
      {
        level: existing.columnClassification ?? null,
        columns: currentColumns,
        wholeTable: judgesWholeTable(existingSchema ?? {}),
      },
      {
        level: nextLevel,
        columns: nextColumns,
        wholeTable: judgesWholeTable(nextPipelineSchema),
      },
    );
    await assertTagMayChange(
      this.prisma,
      id,
      existingSchema,
      nextPipelineSchema,
    );

    const requestedProviderId =
      dto.aiProviderConfigId !== undefined
        ? dto.aiProviderConfigId
        : ((existing as any).aiProviderConfigId as string | null);
    const aiProviderConfigId = await this.resolveAiProviderConfigId(
      nextPipelineSchema,
      requestedProviderId,
    );

    // Secrets are left out: rotating a credential is not a new detector, and
    // encryption with a fresh IV would otherwise bump the version on every save.
    const nextVersion =
      stableStringify(versionedShape(nextPipelineSchema)) !==
      stableStringify(versionedShape(existingSchema))
        ? existing.version + 1
        : existing.version;

    let detector;
    try {
      detector = await this.prisma.customDetector.update({
        where: { id },
        data: {
          key: nextKey,
          name: nextName,
          description: nextDescription,
          isActive: dto.isActive ?? existing.isActive,
          pipelineSchema: nextPipelineSchema as Prisma.InputJsonValue,
          aiProviderConfigId,
          columnClassification: nextLevel,
          classifiedColumns: nextColumns,
          version: nextVersion,
        } as any,
        include: {
          trainingRuns: { orderBy: { createdAt: 'desc' }, take: 1 },
        },
      });
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException(
          `Custom detector key already exists: ${nextKey}`,
        );
      }
      throw error;
    }

    if (isTag(nextPipelineSchema) && dto.pipelineSchema !== undefined) {
      await recheckTagValues(this.prisma, id, nextPipelineSchema);
    }

    if (nextKey !== existing.key) {
      await this.propagateDetectorKeyRename(id, existing.key, nextKey);
    }

    // An existing detector can already own findings, so the response still
    // needs a real `findingsCount` — resolved from the grouped usage query
    // rather than the correlated `_count` this used to include.
    const usageByDetector = await this.buildUsageStats([id]);
    return this.toResponse(detector, usageByDetector.get(id));
  }

  async delete(id: string): Promise<{ deleted: true }> {
    const existing = await this.prisma.customDetector.findUnique({
      where: { id },
      select: { id: true, key: true, columnClassification: true },
    });
    if (!existing) {
      throw new NotFoundException(`Custom detector with ID ${id} not found`);
    }
    // Without its level, nothing is left to compare the columns of.
    const gone = { columns: [], wholeTable: false };
    await this.assertMayLoosen(
      { ...gone, level: existing.columnClassification ?? null },
      { ...gone, level: null },
    );

    // Remove this detector from every source that references it, in both
    // shapes a source can hold it (ID array and detectors[] key), so a deleted
    // detector never leaves a dangling reference behind to reject later saves.
    await this.removeDetectorFromSources(existing.id, existing.key);

    await this.prisma.customDetector.delete({ where: { id } });
    return { deleted: true };
  }

  /**
   * Strip every reference to one custom detector out of all source configs.
   * Matches on ID *and* key because both have been written into
   * `custom_detectors` over time (the UI writes IDs, agents write keys).
   */
  private async removeDetectorFromSources(
    id: string,
    key: string,
  ): Promise<void> {
    await this.prisma.$executeRaw(Prisma.sql`
      UPDATE sources
      SET config = jsonb_set(
        config,
        '{custom_detectors}',
        COALESCE(
          (
            SELECT jsonb_agg(elem)
            FROM jsonb_array_elements_text(config->'custom_detectors') AS elem
            WHERE elem NOT IN (${id}, ${key})
          ),
          '[]'::jsonb
        )
      )
      WHERE jsonb_typeof(config->'custom_detectors') = 'array'
        AND (
          config->'custom_detectors' @> ${JSON.stringify([id])}::jsonb
          OR config->'custom_detectors' @> ${JSON.stringify([key])}::jsonb
        )
    `);

    await this.prisma.$executeRaw(Prisma.sql`
      UPDATE sources
      SET config = jsonb_set(
        config,
        '{detectors}',
        COALESCE(
          (
            SELECT jsonb_agg(entry)
            FROM jsonb_array_elements(config->'detectors') AS entry
            WHERE NOT (
              upper(COALESCE(entry->>'type', '')) = 'CUSTOM'
              AND COALESCE(
                entry->>'custom_detector_key',
                entry->'config'->>'custom_detector_key'
              ) IN (${id}, ${key})
            )
          ),
          '[]'::jsonb
        )
      )
      WHERE jsonb_typeof(config->'detectors') = 'array'
        AND EXISTS (
          SELECT 1
          FROM jsonb_array_elements(config->'detectors') AS entry
          WHERE upper(COALESCE(entry->>'type', '')) = 'CUSTOM'
            AND COALESCE(
              entry->>'custom_detector_key',
              entry->'config'->>'custom_detector_key'
            ) IN (${id}, ${key})
        )
    `);
  }

  /**
   * Carry a key rename into every place that stores the key rather than the ID:
   * source configs (`detectors[]` entries and key-valued `custom_detectors`
   * entries) and the key columns denormalized onto findings, extractions and
   * feedback. Without this, renaming a detector silently detaches it from its
   * sources and its own history.
   */
  private async propagateDetectorKeyRename(
    id: string,
    previousKey: string,
    nextKey: string,
  ): Promise<void> {
    await this.prisma.$executeRaw(Prisma.sql`
      UPDATE sources
      SET config = jsonb_set(
        config,
        '{detectors}',
        (
          SELECT jsonb_agg(
            CASE
              WHEN upper(COALESCE(entry->>'type', '')) = 'CUSTOM'
                AND entry->>'custom_detector_key' = ${previousKey}
                THEN jsonb_set(entry, '{custom_detector_key}', to_jsonb(${nextKey}::text))
              WHEN upper(COALESCE(entry->>'type', '')) = 'CUSTOM'
                AND entry->'config'->>'custom_detector_key' = ${previousKey}
                THEN jsonb_set(entry, '{config,custom_detector_key}', to_jsonb(${nextKey}::text))
              ELSE entry
            END
          )
          FROM jsonb_array_elements(config->'detectors') AS entry
        )
      )
      WHERE jsonb_typeof(config->'detectors') = 'array'
        AND EXISTS (
          SELECT 1
          FROM jsonb_array_elements(config->'detectors') AS entry
          WHERE upper(COALESCE(entry->>'type', '')) = 'CUSTOM'
            AND COALESCE(
              entry->>'custom_detector_key',
              entry->'config'->>'custom_detector_key'
            ) = ${previousKey}
        )
    `);

    // Key-valued selections become the canonical ID, which no rename can break.
    await this.prisma.$executeRaw(Prisma.sql`
      UPDATE sources
      SET config = jsonb_set(
        config,
        '{custom_detectors}',
        (
          SELECT jsonb_agg(DISTINCT CASE WHEN elem = ${previousKey} THEN ${id} ELSE elem END)
          FROM jsonb_array_elements_text(config->'custom_detectors') AS elem
        )
      )
      WHERE jsonb_typeof(config->'custom_detectors') = 'array'
        AND config->'custom_detectors' @> ${JSON.stringify([previousKey])}::jsonb
    `);

    await this.prisma.finding.updateMany({
      where: { customDetectorId: id, customDetectorKey: previousKey },
      data: { customDetectorKey: nextKey },
    });
    await this.prisma.customDetectorExtraction.updateMany({
      where: { customDetectorId: id, customDetectorKey: previousKey },
      data: { customDetectorKey: nextKey },
    });
    await this.prisma.customDetectorFeedback.updateMany({
      where: { customDetectorId: id, customDetectorKey: previousKey },
      data: { customDetectorKey: nextKey },
    });
  }

  /** Read the raw CUSTOM example templates, or [] if the schema file is absent. */
  private loadCustomExampleRecords(): JsonRecord[] {
    const schemaPath = resolveSchemaFile(
      __dirname,
      'all_detectors_examples.json',
    );
    if (!fs.existsSync(schemaPath)) {
      return [];
    }
    const allExamples = JSON.parse(
      fs.readFileSync(schemaPath, 'utf8'),
    ) as Record<string, unknown>;
    const customExamples = allExamples.CUSTOM;
    return Array.isArray(customExamples)
      ? customExamples.map((raw) => asRecord(raw))
      : [];
  }

  /** The inner pipeline schema ({type, model, ...}) carried by an example record. */
  private examplePipelineSchema(example: JsonRecord): JsonRecord {
    const config = asRecord(example.pipelineSchema ?? example.config);
    // Templates nest the engine config under `pipeline_schema`; older shapes
    // put the type fields directly on the config.
    return asRecord(config.pipeline_schema ?? config);
  }

  /**
   * Worked custom-detector example templates (name, description, full config).
   * Pass `type` (REGEX | GLINER2 | LLM | *_CLASSIFICATION |
   * OBJECT_DETECTION) to return only the examples for that pipeline engine.
   */
  listExamples(type?: string): CustomDetectorExampleDto[] {
    const wanted = type?.trim().toUpperCase();
    return this.loadCustomExampleRecords()
      .filter((example) => {
        if (!wanted) return true;
        const schemaType =
          asString(this.examplePipelineSchema(example).type)?.toUpperCase() ??
          'GLINER2';
        return schemaType === wanted;
      })
      .map((example) => {
        const scenarios = Array.isArray(example.test_scenarios)
          ? (example.test_scenarios as Array<Record<string, unknown>>)
          : undefined;
        const key = asString(asRecord(example.config).custom_detector_key);
        return {
          name: asString(example.name) ?? 'Custom Detector Example',
          description:
            asString(example.description) ?? 'Custom detector example',
          pipelineSchema: asRecord(example.pipelineSchema ?? example.config),
          ...(key ? { key } : {}),
          ...(scenarios ? { testScenarios: scenarios } : {}),
        };
      });
  }

  /** One-line "when to use" guidance per pipeline engine, in author order. */
  private static readonly TYPE_GUIDANCE: ReadonlyArray<[string, string]> = [
    [
      'REGEX',
      'fixed / structured tokens — IDs, keys, account or product codes',
    ],
    [
      'GLINER2',
      'zero-shot entities & categories with no labelled data (no training; dry-run only)',
    ],
    [
      'TEXT_CLASSIFICATION',
      'an off-the-shelf HF text classifier fits — spam, sentiment, toxicity, language, prompt-injection',
    ],
    [
      'IMAGE_CLASSIFICATION',
      'classify whole images — NSFW, scene or object category',
    ],
    [
      'OBJECT_DETECTION',
      'locate objects inside images — weapons, people, logos',
    ],
    [
      'LLM',
      'nuanced judgement no smaller model captures (needs aiProviderConfigId; never provider_runtime)',
    ],
    [
      'DECISION',
      'yes/no, pick-one or scale questions that a decision model (System One / Decisions API) answers with a probability instead of text (needs a provider API key a person enters)',
    ],
  ];

  /**
   * A compact registry of the available detector engines — derived from the
   * example templates so it stays in sync — listing, per type, when to use it
   * and the candidate models / example detectors harvested from the templates.
   * Injected into the detector-author system prompt so every run sees the full
   * menu (not just REGEX/GLINER2) without having to call detector.examples.
   */
  buildTypeRegistry(): string {
    const examples = this.loadCustomExampleRecords();
    const models = new Map<string, Set<string>>();
    const names = new Map<string, Set<string>>();
    for (const example of examples) {
      const schema = this.examplePipelineSchema(example);
      const type = asString(schema.type)?.toUpperCase() ?? 'GLINER2';
      const name = asString(example.name);
      if (name) {
        if (!names.has(type)) names.set(type, new Set());
        names.get(type)!.add(name);
      }
      // model is a HuggingFace id (string) or a {name, path} object (GLINER2).
      const model =
        asString(schema.model) ?? asString(asRecord(schema.model).name);
      if (model) {
        if (!models.has(type)) models.set(type, new Set());
        models.get(type)!.add(model);
      }
    }

    const lines = CustomDetectorsService.TYPE_GUIDANCE.map(([type, when]) => {
      const modelList = Array.from(models.get(type) ?? []).slice(0, 4);
      const detail =
        modelList.length > 0
          ? ` Models: ${modelList.join(', ')}.`
          : (() => {
              const nameList = Array.from(names.get(type) ?? []).slice(0, 3);
              return nameList.length > 0
                ? ` Examples: ${nameList.join('; ')}.`
                : '';
            })();
      return `- ${type} — ${when}.${detail}`;
    });

    return [
      'Available detector engines (pipeline_schema.type) — pick the simplest that fits;',
      'detector.examples returns a full worked schema to copy (optionally filter by type):',
      ...lines,
    ].join('\n');
  }

  /**
   * Resolve a source's `custom_detectors` selection to canonical detector IDs.
   *
   * Selections are self-healing rather than fatal:
   * - entries may be a detector ID *or* a detector key (agents and older
   *   configs write keys); keys are rewritten to the current ID, so renaming a
   *   key never orphans a selection;
   * - deactivated detectors are kept — deactivation pauses a detector, it does
   *   not unconfigure it, and it must not block saving an unrelated field;
   * - entries pointing at a detector that no longer exists are dropped, so a
   *   config left stale by an out-of-band delete repairs itself on next save
   *   instead of rejecting every subsequent update;
   * - TAG detectors are dropped: they are never selectable on a source (the
   *   runner adds every active one to a CUSTOM recipe anyway), so a selection
   *   naming one is stale config from before the detector was converted.
   */
  async resolveDetectorSelections(
    selections: unknown,
  ): Promise<{ ids: string[]; dropped: string[] }> {
    if (!Array.isArray(selections)) {
      return { ids: [], dropped: [] };
    }

    const normalized = Array.from(
      new Set(
        selections
          .map((entry) => (typeof entry === 'string' ? entry.trim() : ''))
          .filter((entry) => entry.length > 0),
      ),
    );

    if (normalized.length === 0) {
      return { ids: [], dropped: [] };
    }

    const allRows = await this.prisma.customDetector.findMany({
      where: {
        OR: [{ id: { in: normalized } }, { key: { in: normalized } }],
      },
      select: { id: true, key: true, pipelineSchema: true },
    });
    const rows = allRows.filter(
      (row) => !CustomDetectorsService.isTagDetector(row),
    );
    const byId = new Map(rows.map((row) => [row.id, row.id]));
    const byKey = new Map(rows.map((row) => [row.key, row.id]));

    const ids: string[] = [];
    const seen = new Set<string>();
    const dropped: string[] = [];
    for (const entry of normalized) {
      const resolved = byId.get(entry) ?? byKey.get(entry);
      if (!resolved) {
        dropped.push(entry);
        continue;
      }
      if (seen.has(resolved)) {
        continue;
      }
      seen.add(resolved);
      ids.push(resolved);
    }

    if (dropped.length > 0) {
      this.logger.warn(
        `Dropping custom detector selections that no longer exist: ${dropped.join(', ')}`,
      );
    }

    return { ids, dropped };
  }

  /**
   * Normalize the custom-detector references inside a source config in place.
   *
   * Two shapes carry them: the `custom_detectors` ID array, and CUSTOM entries
   * in `detectors[]` keyed by `custom_detector_key`. Both are repaired against
   * the current catalog so a deleted or renamed detector can never wedge a
   * source save.
   */
  async sanitizeSourceConfigDetectors(
    config: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    if (!config || typeof config !== 'object') {
      return config;
    }

    if (Array.isArray(config.custom_detectors)) {
      const { ids } = await this.resolveDetectorSelections(
        config.custom_detectors,
      );
      config.custom_detectors = ids;
    }

    if (Array.isArray(config.detectors)) {
      const keys = config.detectors
        .map((entry) => customDetectorKeyOf(entry))
        .filter((key): key is string => Boolean(key));
      if (keys.length > 0) {
        const allRows = await this.prisma.customDetector.findMany({
          where: { OR: [{ key: { in: keys } }, { id: { in: keys } }] },
          select: { id: true, key: true, pipelineSchema: true },
        });
        // A TAG detector is never chosen on a source, so an entry naming one is
        // stale config. Treating it as unknown drops it, and the runner adds
        // every active tag detector to a CUSTOM recipe regardless.
        const rows = allRows.filter(
          (row) => !CustomDetectorsService.isTagDetector(row),
        );
        const keyById = new Map(rows.map((row) => [row.id, row.key]));
        const knownKeys = new Set(rows.map((row) => row.key));
        const kept: unknown[] = [];
        const droppedKeys: string[] = [];
        for (const entry of config.detectors) {
          const key = customDetectorKeyOf(entry);
          if (!key) {
            kept.push(entry);
            continue;
          }
          if (knownKeys.has(key)) {
            kept.push(entry);
            continue;
          }
          // Configs that stored an ID where a key belongs are rewritten
          // rather than dropped.
          const canonicalKey = keyById.get(key);
          if (canonicalKey) {
            kept.push(rewriteCustomDetectorKey(entry, canonicalKey));
            continue;
          }
          droppedKeys.push(key);
        }
        if (droppedKeys.length > 0) {
          this.logger.warn(
            `Dropping CUSTOM detector entries for detectors that no longer exist: ${droppedKeys.join(', ')}`,
          );
        }
        config.detectors = kept;
      }
    }

    return config;
  }

  async buildRuntimeCustomDetectors(
    ids: unknown,
    options: { filesBaseUrl?: string | null } = {},
  ): Promise<
    Array<{
      id: string;
      key: string;
      name: string;
      detector: {
        type: 'CUSTOM';
        enabled: true;
        config: Record<string, unknown>;
      };
    }>
  > {
    if (!Array.isArray(ids)) {
      return [];
    }

    const normalizedIds = Array.from(
      new Set(
        ids
          .map((entry) => (typeof entry === 'string' ? entry.trim() : ''))
          .filter((entry) => entry.length > 0),
      ),
    );
    if (normalizedIds.length === 0) {
      return [];
    }

    const rows = await this.prisma.customDetector.findMany({
      where: {
        id: { in: normalizedIds },
        isActive: true,
      },
    });

    const byId = new Map(rows.map((row) => [row.id, row]));
    const orderedRows = normalizedIds
      .map((id) => byId.get(id))
      .filter((row): row is CustomDetector => Boolean(row));
    const entries = await Promise.all(
      orderedRows.map((row) => this.toRuntimeEntry(row, options)),
    );
    return entries.filter((entry): entry is NonNullable<typeof entry> =>
      Boolean(entry),
    );
  }

  /**
   * Same as buildRuntimeCustomDetectors but accepts string keys instead of IDs.
   * Used when sources store CUSTOM detectors as { type, custom_detector_key } in
   * their detectors array rather than the legacy custom_detectors ID array.
   */
  async buildRuntimeCustomDetectorsByKeys(
    keys: string[],
    options: { filesBaseUrl?: string | null } = {},
  ): Promise<
    Array<{
      id: string;
      key: string;
      name: string;
      detector: {
        type: 'CUSTOM';
        enabled: true;
        config: Record<string, unknown>;
      };
    }>
  > {
    const normalizedKeys = Array.from(
      new Set(keys.map((k) => k.trim()).filter((k) => k.length > 0)),
    );
    if (normalizedKeys.length === 0) {
      return [];
    }

    const rows = await this.prisma.customDetector.findMany({
      where: {
        key: { in: normalizedKeys },
        isActive: true,
      },
    });

    const byKey = new Map(rows.map((row) => [row.key, row]));
    const orderedRows = normalizedKeys
      .map((key) => byKey.get(key))
      .filter((row): row is CustomDetector => Boolean(row));
    const entriesByKey = await Promise.all(
      orderedRows.map((row) => this.toRuntimeEntry(row, options)),
    );
    return entriesByKey.filter((entry): entry is NonNullable<typeof entry> =>
      Boolean(entry),
    );
  }

  /**
   * Every active TAG detector, as recipe entries.
   *
   * Tag detectors are not selectable on a source, so nothing in the stored
   * config can name them. A CUSTOM connector applies one by writing its key in
   * a notebook — `Asset(tags={"<key>": "<value>"})` — and the key has to resolve
   * at scan time or the tag is silently lost. Sending all of them costs
   * nothing: a tag detector loads no model and never runs on content.
   */
  async buildRuntimeTagDetectors(): Promise<
    Array<{
      id: string;
      key: string;
      name: string;
      detector: {
        type: 'CUSTOM';
        enabled: true;
        config: Record<string, unknown>;
      };
    }>
  > {
    const rows = await this.prisma.customDetector.findMany({
      where: { isActive: true },
    });
    const tagRows = rows.filter(
      (row) =>
        asRecord((row as any).pipelineSchema).type ===
        CustomDetectorsService.TAG_PIPELINE_TYPE,
    );
    const entries = await Promise.all(
      tagRows.map((row) => this.toRuntimeEntry(row)),
    );
    return entries.filter((entry): entry is NonNullable<typeof entry> =>
      Boolean(entry),
    );
  }

  /**
   * Switched-off tags as disabled recipe entries. They never run: the CLI reads
   * their keys to tell "is switched off" from "does not exist".
   */
  async switchedOffTags(): Promise<Record<string, unknown>[]> {
    const rows = await this.prisma.customDetector.findMany({
      where: { isActive: false },
      select: { key: true, name: true, pipelineSchema: true },
      orderBy: { key: 'asc' },
    });
    return rows
      .filter((row) => CustomDetectorsService.isTagDetector(row))
      .map(({ key, name }) => ({
        type: 'CUSTOM',
        enabled: false,
        config: {
          custom_detector_key: key,
          name,
          pipeline_schema: {
            type: CustomDetectorsService.TAG_PIPELINE_TYPE,
            label: key,
          },
        },
      }));
  }

  /** Whether a detector row is a TAG placeholder rather than a real engine. */
  static isTagDetector(row: { pipelineSchema?: unknown } | null): boolean {
    if (!row) return false;
    return (
      asRecord((row as any).pipelineSchema).type ===
      CustomDetectorsService.TAG_PIPELINE_TYPE
    );
  }

  /**
   * Build a single recipe entry from a custom detector row, hydrating LLM
   * provider credentials when needed. Returns null when an LLM detector's
   * provider credential cannot be resolved (missing key/model/credential) so a
   * single misconfigured detector is skipped rather than failing the whole run.
   */
  private async toRuntimeEntry(
    row: CustomDetector,
    options: { filesBaseUrl?: string | null } = {},
  ): Promise<{
    id: string;
    key: string;
    name: string;
    detector: {
      type: 'CUSTOM';
      enabled: true;
      config: Record<string, unknown>;
    };
  } | null> {
    let pipelineSchema: Record<string, unknown>;
    try {
      pipelineSchema = await this.prepareRuntimePipelineSchema(
        {
          id: row.id,
          pipelineSchema: (row as any).pipelineSchema,
          aiProviderConfigId: (row as any).aiProviderConfigId ?? null,
        },
        options,
      );
    } catch (error) {
      this.logger.warn(
        `Skipping custom detector "${row.key}" (${row.id}): unable to resolve AI provider credential — ${String(
          error instanceof Error ? error.message : error,
        )}`,
      );
      return null;
    }
    return {
      id: row.id,
      key: row.key,
      name: row.name,
      detector: {
        type: 'CUSTOM' as const,
        enabled: true,
        // Only keys of the CLI's CustomDetectorConfig: it forbids any other,
        // and one extra key fails the detector for the whole scan. A
        // threshold belongs inside pipeline_schema (validation).
        config: {
          custom_detector_key: row.key,
          name: row.name,
          description: row.description,
          languages: ['de', 'en'],
          max_findings: 100,
          pipeline_schema: isTag(pipelineSchema)
            ? runtimeTagSchema(pipelineSchema)
            : pipelineSchema,
        },
      },
    };
  }

  // ── Training examples CRUD ─────────────────────────────────────────────────

  async saveTrainingExamples(
    detectorId: string,
    dto: SaveTrainingExamplesDto,
  ): Promise<{ saved: number }> {
    const detector = await this.prisma.customDetector.findUnique({
      where: { id: detectorId },
      select: { id: true },
    });
    if (!detector) {
      throw new NotFoundException(`Custom detector ${detectorId} not found`);
    }

    if (dto.clearExisting) {
      await this.prisma.customDetectorTrainingExample.deleteMany({
        where: { customDetectorId: detectorId },
      });
    }

    if (dto.examples.length === 0) return { saved: 0 };

    await this.prisma.customDetectorTrainingExample.createMany({
      data: dto.examples.map((ex) => ({
        customDetectorId: detectorId,
        label: ex.label,
        text: ex.text,
        value: ex.value ?? null,
        accepted: ex.accepted,
        source: ex.source ?? null,
      })),
    });

    return { saved: dto.examples.length };
  }

  async listTrainingExamples(
    detectorId: string,
  ): Promise<TrainingExampleDto[]> {
    const detector = await this.prisma.customDetector.findUnique({
      where: { id: detectorId },
      select: { id: true },
    });
    if (!detector) {
      throw new NotFoundException(`Custom detector ${detectorId} not found`);
    }

    return this.prisma.customDetectorTrainingExample.findMany({
      where: { customDetectorId: detectorId },
      orderBy: [{ label: 'asc' }, { createdAt: 'asc' }],
    });
  }

  async getTrainingExamplesStats(
    detectorId: string,
  ): Promise<TrainingExamplesStatsDto> {
    const examples = await this.prisma.customDetectorTrainingExample.findMany({
      where: { customDetectorId: detectorId },
      select: { label: true, accepted: true },
    });

    const byLabel: Record<string, { positive: number; negative: number }> = {};
    for (const ex of examples) {
      if (!byLabel[ex.label]) byLabel[ex.label] = { positive: 0, negative: 0 };
      if (ex.accepted) byLabel[ex.label].positive++;
      else byLabel[ex.label].negative++;
    }

    return { total: examples.length, byLabel };
  }

  async deleteTrainingExample(
    detectorId: string,
    exampleId: string,
  ): Promise<void> {
    const example = await this.prisma.customDetectorTrainingExample.findFirst({
      where: { id: exampleId, customDetectorId: detectorId },
    });
    if (!example) {
      throw new NotFoundException(`Training example ${exampleId} not found`);
    }
    await this.prisma.customDetectorTrainingExample.delete({
      where: { id: exampleId },
    });
  }

  async clearTrainingExamples(
    detectorId: string,
  ): Promise<{ deleted: number }> {
    const result = await this.prisma.customDetectorTrainingExample.deleteMany({
      where: { customDetectorId: detectorId },
    });
    return { deleted: result.count };
  }

  // ── Training ───────────────────────────────────────────────────────────────

  async train(
    id: string,
    dto: TrainCustomDetectorDto,
  ): Promise<CustomDetectorTrainingRunDto> {
    const detector = await this.prisma.customDetector.findUnique({
      where: { id },
    });
    if (!detector)
      throw new NotFoundException(`Custom detector ${id} not found`);

    if (dto.sourceId) {
      const source = await this.prisma.source.findUnique({
        where: { id: dto.sourceId },
        select: { id: true },
      });
      if (!source) {
        throw new BadRequestException(`Source ${dto.sourceId} not found`);
      }
    }

    const examples = await this.prisma.customDetectorTrainingExample.findMany({
      where: { customDetectorId: id },
      orderBy: [{ label: 'asc' }, { createdAt: 'asc' }],
    });

    const startedAt = Date.now();
    const run = await this.prisma.customDetectorTrainingRun.create({
      data: {
        customDetectorId: detector.id,
        sourceId: dto.sourceId ?? null,
        status: CustomDetectorTrainingStatus.RUNNING,
      },
    });

    // Fire training in the background — return RUNNING immediately so the API
    // response is not blocked by a potentially long fine-tuning job.
    void this._runTrainingBackground(detector, run.id, examples, startedAt);

    return this.toTrainingRunDto(run);
  }

  private async _runTrainingBackground(
    detector: CustomDetector,
    runId: string,
    examples: Array<{
      label: string;
      text: string | null;
      value: string | null | undefined;
      accepted: boolean;
      source: string | null | undefined;
    }>,
    startedAt: number,
  ): Promise<void> {
    try {
      const pipelineSchema = asRecord((detector as any).pipelineSchema);
      const configHash = createHash('sha256')
        .update(stableStringify(pipelineSchema))
        .digest('hex');

      const cacheRoot =
        process.env.CLASSIFYRE_MODEL_CACHE_DIR ??
        path.join(os.homedir(), '.cache', 'classifyre');
      const artifactDir = path.join(
        cacheRoot,
        'custom-detectors',
        detector.key,
        configHash,
      );

      const cliResult = await this.invokeCliTrain({
        pipelineSchema,
        examples: examples.map((e) => ({
          label: e.label,
          text: e.text ?? '',
          value: e.value,
          accepted: e.accepted,
          source: e.source,
        })),
        outputDir: artifactDir,
      });

      const strategy = 'GLINER2_PIPELINE';
      const summary = {
        strategy,
        config_hash: configHash,
        entity_count: Object.keys(asRecord(pipelineSchema.entities ?? {}))
          .length,
        classification_task_count: Object.keys(
          asRecord(pipelineSchema.classification ?? {}),
        ).length,
        trained_examples: cliResult.trained_examples,
      };

      await this.prisma.customDetectorTrainingRun.update({
        where: { id: runId },
        data: {
          status: CustomDetectorTrainingStatus.SUCCEEDED,
          strategy,
          completedAt: new Date(),
          durationMs: Date.now() - startedAt,
          trainedExamples: cliResult.trained_examples,
          positiveExamples: cliResult.positive_examples,
          negativeExamples: cliResult.negative_examples,
          metrics: {
            ...summary,
            ...(cliResult.metrics ?? {}),
          },
          configHash,
          modelArtifactPath: cliResult.model_artifact_path,
        },
      });

      // Wire trained model path back into pipeline schema so runner uses it
      const updatedSchema = {
        ...pipelineSchema,
        model: {
          ...asRecord(pipelineSchema.model ?? {}),
          path: cliResult.model_artifact_path,
        },
      };

      await this.prisma.customDetector.update({
        where: { id: detector.id },
        data: {
          lastTrainedAt: new Date(),
          lastTrainingSummary: summary,
          pipelineSchema: updatedSchema,
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Training run ${runId} failed: ${message}`);
      await this.prisma.customDetectorTrainingRun
        .update({
          where: { id: runId },
          data: {
            status: CustomDetectorTrainingStatus.FAILED,
            completedAt: new Date(),
            durationMs: Date.now() - startedAt,
            errorMessage: message,
          },
        })
        .catch((dbErr: unknown) => {
          this.logger.error(
            `Failed to mark training run ${runId} as FAILED: ${String(dbErr)}`,
          );
        });
    }
  }

  private invokeCliTrain(params: {
    pipelineSchema: Record<string, unknown>;
    examples: Array<{
      label: string;
      text: string;
      value?: string | null;
      accepted: boolean;
      source?: string | null;
    }>;
    outputDir: string;
  }): Promise<{
    status: string;
    trained_examples: number;
    positive_examples: number;
    negative_examples: number;
    model_artifact_path: string;
    metrics?: Record<string, unknown>;
  }> {
    const tmpDir = os.tmpdir();
    const uid = randomUUID();
    const schemaPath = path.join(tmpDir, `cdet-schema-${uid}.json`);
    const examplesPath = path.join(tmpDir, `cdet-examples-${uid}.json`);

    fs.writeFileSync(schemaPath, JSON.stringify(params.pipelineSchema));
    fs.writeFileSync(examplesPath, JSON.stringify(params.examples));

    return new Promise((resolve, reject) => {
      // Prefer explicit override, then fall back to the CLI venv python so that
      // the full custom-detector dependency group (gliner2, setfit, etc.) is available.
      const defaultCliPath = path.resolve(__dirname, '../../../cli');
      const cliPath = process.env.CLI_PATH
        ? path.isAbsolute(process.env.CLI_PATH)
          ? process.env.CLI_PATH
          : path.resolve(__dirname, '../..', process.env.CLI_PATH)
        : defaultCliPath;
      const venvPython = path.join(cliPath, '.venv', 'bin', 'python');
      const pythonBin = process.env.CLASSIFYRE_PYTHON_BIN ?? venvPython;
      const child = spawn(
        pythonBin,
        [
          '-m',
          'src.main',
          'train',
          '--pipeline-schema',
          schemaPath,
          '--examples',
          examplesPath,
          '--output-dir',
          params.outputDir,
        ],
        { stdio: ['ignore', 'pipe', 'pipe'], cwd: cliPath },
      );

      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (d: Buffer) => {
        stdout += d.toString();
      });
      child.stderr.on('data', (d: Buffer) => {
        stderr += d.toString();
      });

      const cleanup = () => {
        try {
          fs.unlinkSync(schemaPath);
        } catch {
          /* ignore */
        }
        try {
          fs.unlinkSync(examplesPath);
        } catch {
          /* ignore */
        }
      };

      child.on('close', (code) => {
        cleanup();
        if (code !== 0) {
          reject(new Error(`CLI train exited ${code}: ${stderr.slice(-2000)}`));
          return;
        }
        try {
          resolve(JSON.parse(stdout.trim()));
        } catch {
          reject(
            new Error(
              `CLI train produced invalid JSON output: ${stdout.slice(-500)}`,
            ),
          );
        }
      });

      child.on('error', (err) => {
        cleanup();
        reject(new Error(`Failed to spawn CLI trainer: ${err.message}`));
      });
    });
  }

  async getTrainingHistory(
    id: string,
    take = 20,
  ): Promise<CustomDetectorTrainingRunDto[]> {
    const detector = await this.prisma.customDetector.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!detector)
      throw new NotFoundException(`Custom detector ${id} not found`);

    const runs = await this.prisma.customDetectorTrainingRun.findMany({
      where: { customDetectorId: id },
      orderBy: { createdAt: 'desc' },
      take,
    });
    return runs.map((run) => this.toTrainingRunDto(run));
  }
}
