import { BadRequestException, Injectable } from '@nestjs/common';
import { GlossaryModelService } from '../glossary/glossary-model.service';
import { fromOntology } from '../glossary/glossary-ossie-import';
import { OSSIE_VENDOR } from '../standards/ossie';
import {
  OSSIE_MAX_BYTES,
  OssieFileError,
  readOssieFile,
  type OssieFile,
  type ReadModel,
} from '../standards/ossie-read';
import { planImport, type ImportPlan } from './product-ossie-import';
import { readDraftSemantics, SemanticsError } from './product-semantics';
import type {
  OssieImportDto,
  OssieImportReportDto,
} from './product-semantics.dto';
import { ProductSemanticsService } from './product-semantics.service';

/**
 * Apache Ossie files into the draft of one Data Product
 * (docs/prd/semantic_layer/04 §4). They never add a table, a source or a
 * request to anybody (R8): somebody checks and publishes the draft as always.
 */
@Injectable()
export class ProductImportService {
  constructor(
    private readonly semantics: ProductSemanticsService,
    private readonly glossary: GlossaryModelService,
  ) {}

  async ossie(
    productId: string,
    body: OssieImportDto,
  ): Promise<OssieImportReportDto> {
    // Who may not edit it learns nothing from a file either.
    const now = await this.semantics.forImport(productId);
    const { model, mapping, ontology } = readFiles(body.files);
    const [concepts, objects, terms] = await Promise.all([
      mapping ? this.glossary.conceptKeys() : new Map<string, string>(),
      this.glossary.objects(),
      this.glossary.approvedIds(termKeysOf(model)),
    ]);
    // The file may call an object something else than we do.
    for (const { row, key } of ontology ? fromOntology(ontology).terms : []) {
      const { name } = ontology!.concepts[row - 1];
      if (key && objects.has(key) && !concepts.has(name)) {
        concepts.set(name, key);
      }
    }
    const { semantics, tables, items } = planImport({
      model,
      mapping,
      ports: now.ports,
      draft: now.semantics,
      objects,
      concepts,
      terms,
      choices: body.tables,
      existing: body.existing ?? 'keep',
    });
    assertFits(semantics);
    return {
      applied: body.apply === true,
      tables,
      items,
      draft: body.apply
        ? await this.semantics.saveDraft(productId, {
            draftVersion: body.draftVersion,
            semantics: semantics as unknown as Record<string, unknown>,
          })
        : null,
    };
  }
}

function readFiles(files: OssieImportDto['files']) {
  const read = new Map<OssieFile['kind'], OssieFile>();
  const refuse = (error: OssieFileError, file?: string): never => {
    throw new BadRequestException({
      ...error.body,
      ...(file ? { file } : {}),
    });
  };
  const size = files.reduce(
    (sum, { content }) => sum + Buffer.byteLength(content, 'utf8'),
    0,
  );
  if (size > OSSIE_MAX_BYTES) {
    refuse(
      new OssieFileError(
        'too_large',
        `These files are larger than ${OSSIE_MAX_BYTES / 1024 / 1024} MB together.`,
      ),
    );
  }
  for (const { name, content } of files) {
    try {
      const file = readOssieFile(content);
      if (read.has(file.kind)) {
        throw new OssieFileError(
          'twice',
          'There are two files of the same kind. Import one after the other.',
        );
      }
      read.set(file.kind, file);
    } catch (error) {
      if (!(error instanceof OssieFileError)) throw error;
      refuse(error, name);
    }
  }
  const of = <K extends OssieFile['kind']>(kind: K) =>
    (read.get(kind)?.document ?? null) as
      Extract<OssieFile, { kind: K }>['document'] | null;
  const model = of('semantic_model');
  if (!model) {
    return refuse(
      new OssieFileError(
        'no_model',
        'None of these files describes tables and metrics. Business objects are imported in the glossary.',
      ),
    );
  }
  return { model, mapping: of('mapping'), ontology: of('ontology') };
}

const termKeysOf = ({ datasets, metrics = [] }: ReadModel): string[] =>
  [...datasets.flatMap((dataset) => dataset.metrics ?? []), ...metrics].flatMap(
    ({ nonportable_extensions = [] }) =>
      nonportable_extensions.flatMap(({ vendor_name, data }) =>
        vendor_name === OSSIE_VENDOR && typeof data.term === 'string'
          ? [data.term]
          : [],
      ),
  );

/** More metrics than a product can have are refused before anything is saved. */
function assertFits(semantics: ImportPlan['semantics']): void {
  try {
    readDraftSemantics(semantics);
  } catch (error) {
    if (!(error instanceof SemanticsError)) throw error;
    throw new BadRequestException({
      code: 'too_large',
      message: error.message,
      // Which of the limits it is.
      details: [error.message],
    });
  }
}
