import type { GlossaryProperty } from '@prisma/client';
import type { BusinessObject } from '../glossary/glossary-model.service';
import { OSSIE_BASE, spelledOut } from '../glossary/glossary-ossie';
import {
  OSSIE_VENDOR,
  OSSIE_VERSION,
  ossieName,
  ossieReference,
  withReferences,
  type OssieAiContext,
  type OssieConceptMapping,
  type OssieDataset,
  type OssieDatatype,
  type OssieExtension,
  type OssieField,
  type OssieMapping,
  type OssieMetric,
  type OssieModel,
  type OssieObjectMapping,
  type OssieOntology,
} from '../standards/ossie';
import type { DataProductGuidance } from './data-products-odps';
import { glossaryWords, type Objects } from './product-objects';
import {
  type ProductSemantics,
  type SemanticMetric,
  type SemanticPort,
} from './product-semantics';

/**
 * A Data Product as Apache Ossie documents (docs/prd/semantic_layer/04 §3):
 * its metrics as a semantic model, and which column holds which property as a
 * mapping. A dataset is a published output port, never a table behind it.
 * What the caller may not see is left out and counted, never named (R9).
 * Pure: no database, no person.
 */
export interface OssiePort extends SemanticPort {
  sqlName: [string, string, string];
  description: string;
  guidance: DataProductGuidance;
}

export interface OssieProduct {
  slug: string;
  description: string;
  version: string;
  guidance: DataProductGuidance;
  semantics: ProductSemantics;
  ports: readonly OssiePort[];
  /** Business objects by every key they have had. */
  objects: Objects;
  /** Keys of approved terms, by id. */
  termKeys: ReadonlyMap<string, string>;
  /** Whether this file may name the column. */
  sees: (portId: string, column: string) => boolean;
}

export interface ModelLeftOut {
  tables: number;
  columns: number;
  links: number;
  metrics: number;
}

/** A column type as DuckDB describes it. Not known: no datatype at all. */
export function ossieDatatype(type: string): OssieDatatype | null {
  const name = type.trim().toUpperCase();
  if (!name) return null;
  if (name.endsWith(']')) return 'Opaque';
  if (/^U?(TINY|SMALL|BIG|HUGE)?INT(EGER)?$/.test(name)) return 'Integer';
  if (/^(DECIMAL|NUMERIC)(\(|$)/.test(name)) return 'Decimal';
  if (/^(FLOAT|REAL|DOUBLE)$/.test(name)) return 'Float';
  if (/^BOOL(EAN)?$/.test(name)) return 'Boolean';
  if (name === 'DATE') return 'Date';
  if (name === 'TIME') return 'Time';
  if (/^TIMESTAMP(TZ| WITH TIME ZONE)$/.test(name)) return 'DateTimeTz';
  if (/^(TIMESTAMP(_\w+)?|DATETIME)$/.test(name)) return 'DateTime';
  if (/^(VARCHAR|TEXT|STRING|CHAR|BPCHAR)(\(|$)/.test(name)) return 'String';
  return 'Opaque';
}

const byName = (port: OssiePort, name: string) =>
  port.columns.find((column) => column.name === name) ??
  port.columns.find(
    (column) => column.name.toLowerCase() === name.toLowerCase(),
  );

/** What a metric comes to; a formula's is for its reader to find out. */
function metricDatatype(
  metric: SemanticMetric,
  port: OssiePort | undefined,
): OssieDatatype | null {
  if (metric.calculation.kind === 'formula') return null;
  const { aggregation, column } = metric.calculation;
  if (aggregation === 'count_rows' || aggregation === 'count_distinct') {
    return 'Integer';
  }
  const type =
    port && column ? ossieDatatype(byName(port, column)?.type ?? '') : null;
  return aggregation === 'avg' && type === 'Integer' ? 'Float' : type;
}

/** What only we know, and what other tools said in a file that came in. */
const extension = (
  data: Record<string, unknown>,
  others: readonly OssieExtension[] = [],
) => {
  const own = Object.fromEntries(
    Object.entries(data).filter(
      ([, value]) => value !== null && value !== undefined,
    ),
  );
  const all: OssieExtension[] = [
    ...(Object.keys(own).length
      ? [{ vendor_name: OSSIE_VENDOR, data: own }]
      : []),
    ...others,
  ];
  return all.length ? { nonportable_extensions: all } : {};
};

function aiContext(
  guidance: DataProductGuidance,
  synonyms: string[] = [],
): { ai_context?: OssieAiContext } {
  const instructions = [
    ...(guidance.instructions ? [guidance.instructions] : []),
    ...(guidance.constraints ?? []),
  ].join('\n');
  return instructions || synonyms.length
    ? {
        ai_context: {
          ...(instructions ? { instructions } : {}),
          ...(synonyms.length ? { synonyms } : {}),
        },
      }
    : {};
}

/** Whether there is anything to say beyond the tables themselves. */
export const hasSemantics = (semantics: ProductSemantics): boolean =>
  semantics.metrics.length > 0 ||
  semantics.links.length > 0 ||
  Object.values(semantics.tables).some(
    (table) => table.key.length > 0 || table.holds !== null,
  );

export function buildOssieModel(product: OssieProduct): {
  /** Null when the caller sees none of the tables. */
  document: OssieModel | null;
  leftOut: ModelLeftOut;
} {
  const { semantics, sees } = product;
  const leftOut: ModelLeftOut = { tables: 0, columns: 0, links: 0, metrics: 0 };
  // Nobody can tell what another tool's words name: with a column hidden,
  // they are left out.
  const seesAll = product.ports.every((port) =>
    port.columns.every(({ name }) => sees(port.id, name)),
  );
  const others = (one: { extensions?: OssieExtension[] } | undefined) =>
    seesAll ? one?.extensions : undefined;
  const nameOf = new Map<string, string>();
  const datasets: OssieDataset[] = [];
  const homes = new Map<string, OssieDataset>();

  for (const port of product.ports) {
    const visible = port.columns.filter(({ name }) => sees(port.id, name));
    if (!visible.length) {
      leftOut.tables += 1;
      continue;
    }
    leftOut.columns += port.columns.length - visible.length;
    const table = semantics.tables[port.id];
    const key = (table?.key ?? []).map((name) => byName(port, name)?.name);
    const words = glossaryWords(table?.holds ?? null, product.objects);
    const dataset: OssieDataset = {
      name: port.portName,
      source: { kind: 'table', identifier: [...port.sqlName] },
      ...(key.length && key.every((name) => name && sees(port.id, name))
        ? { primary_key: key as string[] }
        : {}),
      ...(port.description ? { description: port.description } : {}),
      ...aiContext(
        port.guidance,
        spelledOut(port.displayName) === spelledOut(port.portName)
          ? []
          : [port.displayName],
      ),
      fields: visible.map(({ name, type }): OssieField => {
        const said = {
          ...words.get(name.toLowerCase()),
          ...table?.columns[name],
        };
        const datatype = ossieDatatype(type);
        return {
          name,
          expression: { sql: ossieName(name) },
          ...(datatype ? { datatype } : {}),
          ...(table?.timeColumn?.toLowerCase() === name.toLowerCase()
            ? { dimension: { is_time: true } }
            : {}),
          ...(said.label ? { display_name: said.label } : {}),
          ...(said.description ? { description: said.description } : {}),
          ...extension(
            { group_by: said.groupBy === false ? false : null },
            others(table?.columns[name]),
          ),
        };
      }),
      ...extension({}, others(table)),
    };
    nameOf.set(port.id, port.portName);
    datasets.push(dataset);
    homes.set(port.id, dataset);
  }

  const portOf = new Map(product.ports.map((port) => [port.id, port]));
  const combined: OssieMetric[] = [];
  for (const metric of semantics.metrics) {
    const sql =
      metric.sql ??
      (metric.calculation.kind === 'formula' ? metric.calculation.sql : null);
    const home = metric.table ? homes.get(metric.table) : null;
    if (
      !sql ||
      home === undefined ||
      !metric.uses.every((use) => sees(use.port, use.column))
    ) {
      leftOut.metrics += 1;
      continue;
    }
    const datatype = metricDatatype(
      metric,
      metric.table ? portOf.get(metric.table) : undefined,
    );
    const document: OssieMetric = {
      name: metric.name,
      ...(metric.label ? { display_name: metric.label } : {}),
      ...(metric.description ? { description: metric.description } : {}),
      expression: { sql: withReferences(sql) },
      ...(datatype ? { datatype } : {}),
      ...(metric.betterWhen === 'neither'
        ? {}
        : {
            extended_metadata: {
              desired_direction:
                metric.betterWhen === 'higher'
                  ? ('higher_is_better' as const)
                  : ('lower_is_better' as const),
            },
          }),
      ...extension(
        {
          unit: metric.unit,
          format: metric.format === 'number' ? null : metric.format,
          decimals: metric.decimals || null,
          term: metric.termId ? product.termKeys.get(metric.termId) : null,
        },
        others(metric),
      ),
    };
    if (home) (home.metrics ??= []).push(document);
    else combined.push(document);
  }

  const used = new Set<string>();
  const relationships = semantics.links.flatMap((link) => {
    const from = nameOf.get(link.from);
    const to = nameOf.get(link.to);
    if (
      !from ||
      !to ||
      !link.fromColumns.every((name) => sees(link.from, name)) ||
      !link.toColumns.every((name) => sees(link.to, name))
    ) {
      leftOut.links += 1;
      return [];
    }
    const base = link.name || `${from}_to_${to}`;
    let name = base;
    for (let n = 2; used.has(name); n += 1) name = `${base}_${n}`;
    used.add(name);
    const spelled = (id: string, columns: string[]) =>
      columns.map((column) => byName(portOf.get(id)!, column)?.name ?? column);
    return [
      {
        name,
        from,
        to,
        from_columns: spelled(link.from, link.fromColumns),
        to_columns: spelled(link.to, link.toColumns),
        cardinality:
          link.cardinality === 'one_to_one'
            ? ('OneToOne' as const)
            : ('ManyToOne' as const),
        ...extension({}, others(link)),
      },
    ];
  });

  return {
    document: datasets.length
      ? {
          version: OSSIE_VERSION,
          name: product.slug,
          ...(product.description ? { description: product.description } : {}),
          ...aiContext(product.guidance),
          datasets,
          ...(relationships.length ? { relationships } : {}),
          ...(combined.length ? { metrics: combined } : {}),
          ...extension(
            { product_version: product.version || null },
            others(semantics),
          ),
        }
      : null,
    leftOut,
  };
}

// ── business objects ─────────────────────────────────────────────────────

type Held = BusinessObject['properties'][number];

/** Property id → column, of a table the caller may see enough of. */
interface HeldTable {
  port: OssiePort;
  object: BusinessObject;
  columns: ReadonlyMap<string, string>;
}

/** The objects this product may say its tables hold. */
export function heldTables(product: OssieProduct): HeldTable[] {
  return product.ports.flatMap((port): HeldTable[] => {
    const holds = product.semantics.tables[port.id]?.holds;
    const object = holds ? product.objects.get(holds.termKey) : undefined;
    if (!holds || !object) return [];
    const columns = new Map(
      object.properties.flatMap((property): [string, string][] => {
        const column = byName(port, holds.properties[property.id] ?? '')?.name;
        return column && product.sees(port.id, column)
          ? [[property.id, column]]
          : [];
      }),
    );
    return columns.size ? [{ port, object, columns }] : [];
  });
}

/**
 * The properties the ontology of this product is about: those a column the
 * caller sees holds, and what tells an object it points at from another. One
 * whose column is hidden is not there: it would say what the column is.
 */
export function meantProperties(
  held: readonly HeldTable[],
  objects: Objects,
): (property: GlossaryProperty) => boolean {
  const meant = new Set(held.flatMap(({ columns }) => [...columns.keys()]));
  const itself = new Set(held.map(({ object }) => object.term.id));
  const byId = new Map(
    [...objects.values()].map((object) => [object.term.id, object]),
  );
  for (const { object, columns } of held) {
    for (const { id, value } of object.properties) {
      if (!columns.has(id) || !value || itself.has(value.id)) continue;
      for (const property of byId.get(value.id)?.properties ?? []) {
        if (property.identifies) meant.add(property.id);
      }
    }
  }
  return ({ id }) => meant.has(id);
}

export function buildOssieMapping(input: {
  slug: string;
  held: readonly HeldTable[];
  objects: Objects;
  ontology: OssieOntology;
  conceptOf: ReadonlyMap<string, string>;
  ontologyFile: string;
  modelFile: string;
}): {
  document: OssieMapping | null;
  /** Tables and properties that could not be told apart for this caller. */
  leftOut: { objects: number; properties: number };
} {
  const leftOut = { objects: 0, properties: 0 };
  const written = new Map(
    input.ontology.concepts.map((concept) => [concept.name, concept]),
  );
  const byId = new Map(
    [...input.objects.values()].map((object) => [object.term.id, object]),
  );
  /** The one plain property that tells an object from another, if one does. */
  const keyOf = (object: BusinessObject | undefined): Held | null => {
    const keys = object?.properties.filter((p) => p.identifies) ?? [];
    return keys.length === 1 && keys[0].value?.modelKind !== 'OBJECT'
      ? keys[0]
      : null;
  };
  /** In the ontology of this file, on the object that has it or above it. */
  const isWritten = ({ objectTermId, name }: Held): boolean =>
    written
      .get(input.conceptOf.get(objectTermId) ?? '')
      ?.relationships?.some((own) => own.name === name) === true;
  const mappings = new Map<string, OssieConceptMapping>();

  for (const { port, object, columns } of input.held) {
    const concept = input.conceptOf.get(object.term.id);
    const identities = object.properties.filter((p) => p.identifies);
    if (
      !concept ||
      !written.has(concept) ||
      !identities.length ||
      !identities.every(
        (p) =>
          columns.has(p.id) && isWritten(p) && p.value?.modelKind !== 'OBJECT',
      )
    ) {
      leftOut.objects += 1;
      continue;
    }
    const expression = (id: string) =>
      `${ossieReference(port.portName)}.${ossieReference(columns.get(id)!)}`;
    const itself: OssieObjectMapping = {
      referent_mappings: identities.map(({ id, name }) => ({
        relationship: name,
        expression: expression(id),
      })),
    };
    const children = object.properties.flatMap((property) => {
      if (property.identifies || !columns.has(property.id)) return [];
      const target = isWritten(property)
        ? objectMapping(property, expression(property.id))
        : null;
      if (!target) {
        leftOut.properties += 1;
        return [];
      }
      return [{ relationship: property.name, object_mapping: target }];
    });
    const mapping = mappings.get(concept) ?? { concept, object_mappings: [] };
    mapping.object_mappings.push(itself);
    if (children.length) {
      (mapping.link_mappings ??= []).push({
        object_mapping: structuredClone(itself),
        children,
      });
    }
    mappings.set(concept, mapping);
  }

  function objectMapping(
    property: Held,
    expression: string,
  ): OssieObjectMapping | null {
    if (property.baseType) {
      return { concept: OSSIE_BASE[property.baseType], expression };
    }
    const concept = property.value
      ? input.conceptOf.get(property.value.id)
      : null;
    if (!concept || !written.has(concept)) return null;
    if (property.value!.modelKind === 'VALUE') return { concept, expression };
    const key = keyOf(byId.get(property.value!.id));
    return key && isWritten(key)
      ? {
          concept,
          referent_mappings: [{ relationship: key.name, expression }],
        }
      : null;
  }

  const order = input.ontology.concepts.map(({ name }) => name);
  return {
    document: mappings.size
      ? {
          version: OSSIE_VERSION,
          name: `${input.slug}_mapping`,
          ontology_ref: { name: input.ontology.name, iri: input.ontologyFile },
          semantic_model_ref: { name: input.slug, iri: input.modelFile },
          concept_mappings: [...mappings.values()].sort(
            (a, b) => order.indexOf(a.concept) - order.indexOf(b.concept),
          ),
        }
      : null,
    leftOut,
  };
}
