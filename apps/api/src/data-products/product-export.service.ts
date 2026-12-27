import { Injectable } from '@nestjs/common';
import { GlossaryModelService } from '../glossary/glossary-model.service';
import { GovernanceService } from '../governance/governance.service';
import { portableYaml } from '../standards/bitol';
import { notIn011, serializeOssie, toOssie011 } from '../standards/ossie';
import { zipFiles } from '../standards/zip';
import type { OdpsExportDto } from './data-products.dto';
import { DataProductsService, isLive } from './data-products.service';
import {
  buildOssieMapping,
  buildOssieModel,
  hasSemantics,
  heldTables,
  meantProperties,
  type OssieProduct,
} from './product-ossie';
import type {
  OssieExportDto,
  OssieExportQueryDto,
  OssieFileDto,
} from './product-semantics.dto';
import { ProductSemanticsService } from './product-semantics.service';

/**
 * A Data Product as files (docs/prd/semantic_layer/04 §3): the ODPS document,
 * the ODCS contract of every port, and the Ossie documents of its metrics and
 * business objects. A file names no column its reader may not see.
 */
@Injectable()
export class ProductExportService {
  constructor(
    private readonly products: DataProductsService,
    private readonly semantics: ProductSemanticsService,
    private readonly glossary: GlossaryModelService,
    private readonly governance: GovernanceService,
  ) {}

  async ossie(
    productId: string,
    { version, format }: OssieExportQueryDto = {},
  ): Promise<OssieExportDto> {
    const { product } = await this.semantics.forExport(productId, version);
    return this.ossieFiles(product, format === '0.1');
  }

  async odps(productId: string): Promise<OdpsExportDto> {
    const { product, seesAll } = await this.semantics.forExport(productId);
    const { files } = await this.ossieFiles(product);
    return this.odpsFor(
      productId,
      files,
      await this.hiddenColumns(productId, product, seesAll),
    );
  }

  /** The product, the contract of every published port and its metrics. */
  async bundle(
    productId: string,
  ): Promise<{ fileName: string; content: Buffer }> {
    const [{ product, seesAll }, { slug, outputPorts }] = await Promise.all([
      this.semantics.forExport(productId),
      this.products.get(productId),
    ]);
    const [ossie, hidden] = await Promise.all([
      this.ossieFiles(product),
      this.hiddenColumns(productId, product, seesAll),
    ]);
    const { yaml } = await this.odpsFor(productId, ossie.files, hidden);
    const files = [{ name: 'product.odps.yaml', content: yaml }];
    const host = process.env.SQL_GATEWAY_PUBLIC_HOST?.trim();
    for (const port of outputPorts.filter(isLive)) {
      const { contract } = await this.governance.exportContract(
        port.backingAssetId,
        host
          ? {
              host,
              port: Number(process.env.SQL_GATEWAY_PUBLIC_PORT) || 5432,
              database: this.products.workspaceSlug() ?? '',
              schema: `products.${slug}`,
            }
          : undefined,
        hidden.get(port.id),
      );
      files.push({
        name: `contracts/${port.portName}.odcs.yaml`,
        content: portableYaml(contract, 0),
      });
    }
    files.push(
      ...ossie.files.map(({ path, yaml: content }) => ({
        name: path,
        content,
      })),
    );
    return { fileName: `${slug}.zip`, content: zipFiles(files) };
  }

  private odpsFor(
    productId: string,
    files: readonly OssieFileDto[],
    hidden: ReadonlyMap<string, readonly string[]>,
  ) {
    return this.products.exportOdps(productId, undefined, {
      semanticModel: files.find(({ kind }) => kind === 'semantic_model')?.path,
      hidden,
    });
  }

  /**
   * Columns this person may not be told about, by port. Without access to a
   * port that is what is hidden from most people, or kept for some groups:
   * the rest is on the page of the product as well.
   */
  private async hiddenColumns(
    productId: string,
    product: OssieProduct,
    seesAll: boolean,
  ): Promise<Map<string, string[]>> {
    if (seesAll) return new Map();
    const { outputPorts } = await this.products.get(productId);
    const assetOf = new Map(
      outputPorts.map((port) => [port.id, port.backingAssetId]),
    );
    return new Map(
      await Promise.all(
        product.ports.map(async (port): Promise<[string, string[]]> => {
          const unseen = port.columns
            .map(({ name }) => name)
            .filter((name) => !product.sees(port.id, name));
          const assetId = assetOf.get(port.id);
          if (unseen.length < port.columns.length || !assetId) {
            return [port.id, unseen];
          }
          return [port.id, await this.governance.restrictedColumns(assetId)];
        }),
      ),
    );
  }

  private async ossieFiles(
    product: OssieProduct,
    old = false,
  ): Promise<OssieExportDto> {
    const { version, slug, semantics, objects } = product;
    const out: OssieExportDto = {
      version,
      files: [],
      leftOut: {
        tables: 0,
        columns: 0,
        links: 0,
        metrics: 0,
        objects: 0,
        properties: 0,
        dialects: 0,
      },
    };
    if (!hasSemantics(semantics)) return out;
    const model = buildOssieModel(product);
    Object.assign(out.leftOut, model.leftOut);
    if (!model.document) return out;
    if (old) out.leftOut.dialects = notIn011(model.document).size;
    const modelPath = `semantics/${slug}.semantic_model.yaml`;
    out.files.push({
      kind: 'semantic_model',
      path: modelPath,
      yaml: serializeOssie(
        'semantic_model',
        old ? toOssie011(model.document) : model.document,
      ),
    });
    const held = heldTables(product);
    if (old || !held.length) return out;

    const ontology = await this.glossary.ontologyOf(
      [...new Set(held.map(({ object }) => object.term.id))],
      meantProperties(held, objects),
      slug,
    );
    out.leftOut.objects = ontology.leftOut.objects;
    out.leftOut.properties = ontology.leftOut.properties;
    if (!ontology.document) return out;
    const ontologyPath = `ontology/${ontology.document.name}.ontology.yaml`;
    out.files.push({
      kind: 'ontology',
      path: ontologyPath,
      yaml: serializeOssie('ontology', ontology.document),
    });
    const mapping = buildOssieMapping({
      slug,
      held,
      objects,
      ontology: ontology.document,
      conceptOf: ontology.conceptOf,
      ontologyFile: `../${ontologyPath}`,
      modelFile: `../${modelPath}`,
    });
    // Whatever the ontology has no words for is missing here as well, so the
    // two are not added up.
    out.leftOut.objects = Math.max(
      out.leftOut.objects,
      mapping.leftOut.objects,
    );
    out.leftOut.properties = Math.max(
      out.leftOut.properties,
      mapping.leftOut.properties,
    );
    if (mapping.document) {
      out.files.push({
        kind: 'mapping',
        path: `mappings/${slug}.mapping.yaml`,
        yaml: serializeOssie('mapping', mapping.document),
      });
    }
    return out;
  }
}
