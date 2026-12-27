import { createHash } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { ActorContextService } from '../identity/actor-context.service';
import { dataProductResource } from '../identity/audit-resources';
import { AuditTrailService } from '../identity/audit-trail.service';
import { OSSIE_VERSION, type OssieModel } from '../standards/ossie';
import { checkOssieModel } from '../standards/ossie-check';
import {
  assertCountable,
  isObject,
  OSSIE_MAX_BYTES,
  OssieFileError,
} from '../standards/ossie-read';
import type { OssieModelListDto, OssieValidationDto } from './ossie-api.dto';
import {
  buildOssieModel,
  type ModelLeftOut,
  type OssieProduct,
} from './product-ossie';
import { ProductSemanticsService } from './product-semantics.service';

const PAGE = 100;
const PAGE_AT_MOST = 1000;

interface Served {
  id: string;
  document: OssieModel;
  leftOut: ModelLeftOut;
  entityVersion: string;
}

/**
 * Published metrics for programs that speak Ossie's REST API
 * (docs/prd/semantic_layer/04 §6). A model is a Data Product with metrics, as
 * the caller may see it: the same document as the exported file.
 */
@Injectable()
export class OssieApiService {
  constructor(
    private readonly semantics: ProductSemanticsService,
    private readonly audit: AuditTrailService,
    private readonly actors: ActorContextService,
  ) {}

  async list(query: {
    page_size?: string;
    page_token?: string;
    name_contains?: string;
  }): Promise<OssieModelListDto> {
    const size = pageSize(query.page_size);
    const after = lastName(query.page_token);
    const models = (await this.semantics.allForExport())
      .flatMap(({ id, product }) => served(id, product) ?? [])
      .filter(
        ({ document: { name } }) =>
          name > after && name.includes(query.name_contains ?? ''),
      )
      .sort((a, b) => (a.document.name < b.document.name ? -1 : 1));
    const page = models.slice(0, size);
    this.wasRead('ossie.list', null);
    return {
      models: page.map(({ document, leftOut, entityVersion }) => ({
        name: document.name,
        ...(document.description ? { description: document.description } : {}),
        version: OSSIE_VERSION,
        entity_version: entityVersion,
        left_out: leftOut,
      })),
      next_page_token:
        models.length > size
          ? Buffer.from(page[size - 1].document.name).toString('base64url')
          : null,
    };
  }

  async model(
    name: string,
    /** False for somebody who has this version already, or takes no document. */
    { isRead }: { isRead: (entityVersion: string) => boolean },
  ): Promise<Served> {
    if (!/^[A-Za-z0-9_-]+$/.test(name)) {
      throw new BadRequestException(
        'A model is named with letters, digits, _ and - only.',
      );
    }
    // Asked for as one of those with metrics, so that neither an id nor a
    // product without any is answered.
    const [found] = await this.semantics.allForExport(name);
    const model = found && served(found.id, found.product);
    if (!model) {
      throw new NotFoundException(`There is no model called "${name}".`);
    }
    if (isRead(model.entityVersion)) this.wasRead('ossie.read', model);
    return model;
  }

  /** A program takes the metrics along, so it is on record (04 §6). */
  private wasRead(operation: string, model: Served | null): void {
    void this.audit.record({
      actor: this.actors.current(),
      channel: 'rest',
      capability: 'data_product.view',
      operation,
      entityType: 'ossie-model',
      entityId: model?.id ?? null,
      entityName: model?.document.name ?? null,
      resources: model ? [dataProductResource(model.id)] : [],
      fields: [],
      status: 200,
    });
  }

  /** What is wrong with a sent document; nothing is stored. */
  validate(body: unknown): OssieValidationDto {
    const document = parsed(body);
    // A version without quotes, such as 0.1, arrives as a number.
    const version =
      typeof document.version === 'number'
        ? String(document.version)
        : document.version;
    if (typeof version === 'string' && version !== OSSIE_VERSION) {
      throw new UnsupportedMediaTypeException(
        `This document is Ossie ${version.slice(0, 40)}. Only ${OSSIE_VERSION} is read here.`,
      );
    }
    try {
      assertCountable(document);
    } catch (error) {
      if (!(error instanceof OssieFileError)) throw error;
      throw new PayloadTooLargeException(error.message);
    }
    const { errors, warnings } = checkOssieModel(document);
    return { valid: errors.length === 0, errors, warnings };
  }
}

function served(id: string, product: OssieProduct): Served | null {
  const { document, leftOut } = buildOssieModel(product);
  // Somebody who sees no metric of it is not told that there are any.
  if (!document || leftOut.metrics === product.semantics.metrics.length) {
    return null;
  }
  const content = createHash('sha256')
    .update(JSON.stringify(document))
    .digest('base64url')
    .slice(0, 16);
  return {
    id,
    document,
    leftOut,
    // Not the version alone: masks and the glossary change what is served.
    entityVersion: `${product.version}-${content}`,
  };
}

function pageSize(asked: string | undefined): number {
  if (asked === undefined) return PAGE;
  const size = Number(asked);
  if (!Number.isInteger(size) || size < 1 || size > PAGE_AT_MOST) {
    throw new BadRequestException(
      `page_size is a whole number from 1 to ${PAGE_AT_MOST}.`,
    );
  }
  return size;
}

function lastName(token: string | undefined): string {
  if (!token) return '';
  const name = Buffer.from(token, 'base64url').toString();
  if (!/^[A-Za-z0-9_-]+$/.test(name)) {
    throw new BadRequestException('This page_token is not one of ours.');
  }
  return name;
}

function parsed(body: unknown): Record<string, unknown> {
  let document = body;
  if (typeof body === 'string') {
    if (Buffer.byteLength(body, 'utf8') > OSSIE_MAX_BYTES) {
      throw new PayloadTooLargeException(
        `A document has at most ${OSSIE_MAX_BYTES / 1024 / 1024} MB.`,
      );
    }
    try {
      document = JSON.parse(body) as unknown;
    } catch {
      document = null;
    }
  }
  if (!isObject(document)) {
    throw new BadRequestException('Send the document as one JSON object.');
  }
  return document;
}
