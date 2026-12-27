import type { BusinessObject } from '../glossary/glossary-model.service';
import { keyBase } from '../glossary/glossary-norm';
import type {
  ProductSemantics,
  SemanticPort,
  SemanticProblem,
} from './product-semantics';

/**
 * "This table holds customers": the bridge between the glossary and an output
 * port (docs/prd/semantic_layer/03 §5). Pure: no database, no person.
 */
export type Objects = ReadonlyMap<string, BusinessObject>;

export interface HoldsSuggestion {
  table: string;
  termKey: string;
  term: string;
  /** Property id → column. */
  properties: Record<string, string>;
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

const columnOf = (port: SemanticPort, name: string) =>
  port.columns.find((column) => same(column.name, name));

/** What is wrong with what the tables are said to hold. */
export function holdsProblems(
  semantics: ProductSemantics,
  ports: readonly SemanticPort[],
  objects: Objects,
): SemanticProblem[] {
  return ports.flatMap((port): SemanticProblem[] => {
    const holds = semantics.tables[port.id]?.holds;
    if (!holds) return [];
    const object = objects.get(holds.termKey);
    if (!object) {
      return [
        {
          code: 'object_unknown',
          portId: port.id,
          detail: holds.termKey,
          message: `${port.displayName} is said to hold "${holds.termKey}", which is no approved business object.`,
        },
      ];
    }
    return object.properties.flatMap((property): SemanticProblem[] => {
      const column = holds.properties[property.id];
      if (!column) {
        return property.identifies
          ? [
              {
                code: 'object_column_missing',
                portId: port.id,
                detail: property.label,
                message: `${port.displayName} holds ${object.term.term}: say which column is "${property.label}", which tells one from another.`,
              },
            ]
          : [];
      }
      return columnOf(port, column)
        ? []
        : [
            {
              code: 'object_column_gone',
              portId: port.id,
              column,
              detail: property.label,
              message: `"${property.label}" of ${port.displayName} is said to be in ${column}, which is not there.`,
            },
          ];
    });
  });
}

/** Column → what the glossary says about it, for a table that holds an object. */
export function glossaryWords(
  holds: { termKey: string; properties: Record<string, string> } | null,
  objects: Objects,
): Map<string, { label: string; description: string | null }> {
  const out = new Map<string, { label: string; description: string | null }>();
  const object = holds && objects.get(holds.termKey);
  if (!object) return out;
  for (const property of object.properties) {
    const column = holds.properties[property.id];
    if (!column) continue;
    out.set(column.toLowerCase(), {
      label: property.label,
      description: property.description ?? property.value?.definition ?? null,
    });
  }
  return out;
}

const snake = (name: string) => keyBase(name).replace(/[-.]/g, '_');

/** `customers` and Customer, `kunden` and Kunde: a plural or the same. */
function namesTable(port: SemanticPort, object: BusinessObject): boolean {
  const tables = [port.portName, port.displayName].map(snake);
  return [object.term.key, object.term.term, ...object.term.aliases]
    .map(snake)
    .some((word) =>
      tables.some(
        (table) =>
          table === word ||
          (table.startsWith(word) && table.length - word.length <= 2) ||
          // Company → companies
          (word.endsWith('y') && table === `${word.slice(0, -1)}ies`),
      ),
    );
}

/**
 * Which object a table holds, from the terms its columns were given and from
 * equal names (03 §5). Suggested only when everything that identifies the
 * object is there and is the key of the table: an order line also has a
 * customer number, and is no customer.
 */
export function suggestHolds(
  ports: readonly SemanticPort[],
  keys: ReadonlyMap<string, readonly string[]>,
  /** Port → column (lower case) → term id. */
  terms: ReadonlyMap<string, ReadonlyMap<string, string>>,
  objects: Objects,
): HoldsSuggestion[] {
  const all = [...new Set(objects.values())].filter(
    ({ term }) => term.status === 'APPROVED',
  );
  const objectById = new Map(all.map((object) => [object.term.id, object]));
  const held = ports.flatMap((port): HoldsSuggestion[] => {
    const key = keys.get(port.id) ?? [];
    const termOf = terms.get(port.id) ?? new Map<string, string>();
    const candidates = all.flatMap((object) => {
      const named = namesTable(port, object);
      const own = snake(object.term.key);
      const properties: Record<string, string> = {};
      let byTerm = 0;
      const used = new Set<string>();
      for (const property of object.properties) {
        const target = property.valueTermId
          ? objectById.get(property.valueTermId)
          : undefined;
        const identities = target?.properties.filter((p) => p.identifies) ?? [];
        const wanted = new Set(
          [
            property.valueTermId,
            ...identities.map((p) => p.valueTermId),
          ].filter(Boolean),
        );
        const names = new Set([
          property.name,
          snake(property.label),
          `${own}_${property.name}`,
          ...identities.map((p) => `${snake(target!.term.key)}_${p.name}`),
        ]);
        const scored = port.columns
          .filter((column) => !used.has(column.name))
          .map((column) => ({
            name: column.name,
            score:
              (wanted.has(termOf.get(column.name.toLowerCase()) ?? null)
                ? 4
                : 0) +
              (names.has(snake(column.name)) ? 2 : 0) +
              (property.identifies && key.some((k) => same(k, column.name))
                ? 1
                : 0),
          }))
          // The key alone says nothing about which object it is the key of.
          .filter(({ score }) => score > 1)
          .sort((a, b) => b.score - a.score);
        const [best, next] = scored;
        if (!best || next?.score === best.score) continue;
        used.add(best.name);
        properties[property.id] = best.name;
        if (best.score >= 4) byTerm += 1;
      }
      const identifying = object.properties.filter((p) => p.identifies);
      const [only] = identifying;
      if (
        named &&
        key.length === 1 &&
        identifying.length === 1 &&
        !properties[only.id] &&
        !used.has(key[0])
      ) {
        properties[only.id] = key[0];
      }
      const found = identifying.map((p) => properties[p.id]);
      const fits =
        identifying.length > 0 &&
        found.every(Boolean) &&
        (key.length
          ? found.length === key.length &&
            found.every((column) => key.some((k) => same(k, column)))
          : named) &&
        (named || byTerm > 0);
      return fits
        ? [
            {
              object,
              properties,
              score:
                (named ? 100 : 0) +
                byTerm * 10 +
                Object.keys(properties).length,
            },
          ]
        : [];
    });
    candidates.sort((a, b) => b.score - a.score);
    const [best, next] = candidates;
    if (!best || next?.score === best.score) return [];
    return [
      {
        table: port.id,
        termKey: best.object.term.key,
        term: best.object.term.term,
        properties: best.properties,
      },
    ];
  });
  return held.map((one) => ({
    ...one,
    properties: {
      ...namedLikeTheirKey(one, held, ports, objects),
      ...one.properties,
    },
  }));
}

/**
 * `customer_id` in the order lines is the customer, once `customer_id` of
 * customers is known to be what identifies one.
 */
function namedLikeTheirKey(
  one: HoldsSuggestion,
  held: readonly HoldsSuggestion[],
  ports: readonly SemanticPort[],
  objects: Objects,
): Record<string, string> {
  const port = ports.find(({ id }) => id === one.table)!;
  const taken = Object.values(one.properties);
  const open = (objects.get(one.termKey)?.properties ?? []).filter(
    (property) =>
      property.value?.modelKind === 'OBJECT' && !one.properties[property.id],
  );
  return Object.fromEntries(
    open.flatMap((property) => {
      // Ordered by and delivered to: two customers, and one column says not which.
      if (
        open.filter((p) => p.valueTermId === property.valueTermId).length > 1
      ) {
        return [];
      }
      const targets = held.filter(
        ({ table, termKey }) =>
          table !== one.table &&
          objects.get(termKey)?.term.id === property.valueTermId,
      );
      const names = new Set(
        targets.flatMap((target) => {
          const identities = objects
            .get(target.termKey)!
            .properties.filter((p) => p.identifies);
          return identities.length === 1
            ? [target.properties[identities[0].id]]
            : [];
        }),
      );
      const [name] = names;
      const column = names.size === 1 ? columnOf(port, name) : undefined;
      return column && !taken.includes(column.name)
        ? [[property.id, column.name]]
        : [];
    }),
  );
}

/**
 * The links that follow from what tables hold: "an order line is ordered by a
 * customer" is a column here and the key of customers there.
 */
export function linksFromHolds(
  holds: readonly Pick<HoldsSuggestion, 'table' | 'termKey' | 'properties'>[],
  objects: Objects,
): { from: string; to: string; fromColumns: string[]; toColumns: string[] }[] {
  const holderOf = new Map(
    holds.map((held) => [objects.get(held.termKey)?.term.id, held]),
  );
  return holds.flatMap((held) =>
    (objects.get(held.termKey)?.properties ?? []).flatMap((property) => {
      const column = held.properties[property.id];
      const target =
        property.value?.modelKind === 'OBJECT'
          ? holderOf.get(property.value.id)
          : undefined;
      const identities = (
        target ? (objects.get(target.termKey)?.properties ?? []) : []
      ).filter((p) => p.identifies);
      const there =
        identities.length === 1 && target?.properties[identities[0].id];
      return column && target && there && target.table !== held.table
        ? [
            {
              from: held.table,
              to: target.table,
              fromColumns: [column],
              toColumns: [there],
            },
          ]
        : [];
    }),
  );
}
