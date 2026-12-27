import { explainSchemaError } from './bitol';
import { ossieModelErrors } from './ossie';
import { isObject } from './ossie-read';

/** One finding about a document, as upstream's REST API words it. */
export interface OssieDiagnostic {
  /** JSON Pointer to it, when it is in one place. */
  path?: string;
  code: string;
  message: string;
}

const AT_MOST = 200;

/**
 * What is wrong with a semantic model by the core specification: its schema,
 * and what a schema cannot say (names used twice, links and keys that lead
 * nowhere). SQL is not read here; the answer says so.
 */
export function checkOssieModel(document: Record<string, unknown>): {
  errors: OssieDiagnostic[];
  warnings: OssieDiagnostic[];
} {
  const errors: OssieDiagnostic[] = [];
  const seen = new Set<string>();
  for (const error of ossieModelErrors(document)) {
    const message = explainSchemaError(error).slice(0, 500);
    if (seen.has(message) || errors.length >= AT_MOST) continue;
    seen.add(message);
    errors.push({ path: error.instancePath, code: 'schema', message });
  }
  // The rest needs a document of the right shape.
  if (!errors.length) errors.push(...references(document).slice(0, AT_MOST));
  return { errors, warnings: notChecked(document).slice(0, AT_MOST) };
}

type Named = Record<string, unknown> & { name: string };
const listOf = (value: unknown) => (Array.isArray(value) ? value : []);
const namedIn = (value: unknown) => listOf(value) as Named[];
const pointer = (...parts: (string | number)[]) =>
  parts
    .map((part) => `/${String(part).replace(/~/g, '~0').replace(/\//g, '~1')}`)
    .join('');

function references(document: Record<string, unknown>): OssieDiagnostic[] {
  const out: OssieDiagnostic[] = [];
  const unique = (what: string, list: Named[], at: string) => {
    const names = new Set<string>();
    list.forEach(({ name }, index) => {
      if (names.has(name)) {
        out.push({
          path: `${at}/${index}/name`,
          code: 'duplicate_name',
          message: `Two ${what} are called "${name}".`,
        });
      }
      names.add(name);
    });
    return names;
  };
  const datasets = namedIn(document.datasets);
  unique('datasets', datasets, '/datasets');
  unique('metrics', namedIn(document.metrics), '/metrics');
  const fieldsOf = new Map<string, Set<string>>();
  /** Keys and links name fields in any case (spec.md, Name Resolution). */
  const columns = (list: unknown, dataset: string, at: string) => {
    const fields = fieldsOf.get(dataset);
    listOf(list).forEach((name, index) => {
      if (fields && !fields.has(String(name).toLowerCase())) {
        out.push({
          path: pointer(...at.split('/').slice(1), index),
          code: 'unknown_field',
          message: `"${dataset}" has no field "${String(name)}".`,
        });
      }
    });
  };
  datasets.forEach((dataset, index) => {
    const at = `/datasets/${index}`;
    const fields = namedIn(dataset.fields);
    const names = unique('fields', fields, `${at}/fields`);
    unique('metrics', namedIn(dataset.metrics), `${at}/metrics`);
    namedIn(dataset.metrics).forEach(({ name }, metric) => {
      if (!names.has(name)) return;
      out.push({
        path: `${at}/metrics/${metric}/name`,
        code: 'duplicate_name',
        message: `"${name}" is a field and a metric of "${dataset.name}".`,
      });
    });
    fieldsOf.set(
      dataset.name,
      new Set(fields.map(({ name }) => name.toLowerCase())),
    );
    columns(dataset.primary_key, dataset.name, `${at}/primary_key`);
    listOf(dataset.unique_keys).forEach((key, which) =>
      columns(key, dataset.name, `${at}/unique_keys/${which}`),
    );
  });
  const links = namedIn(document.relationships);
  unique('relationships', links, '/relationships');
  links.forEach((link, index) => {
    const at = `/relationships/${index}`;
    for (const side of ['from', 'to'] as const) {
      const dataset = String(link[side]);
      if (fieldsOf.has(dataset)) {
        columns(link[`${side}_columns`], dataset, `${at}/${side}_columns`);
      } else {
        out.push({
          path: `${at}/${side}`,
          code: 'unknown_dataset',
          message: `There is no dataset "${dataset}".`,
        });
      }
    }
    if (listOf(link.from_columns).length !== listOf(link.to_columns).length) {
      out.push({
        path: at,
        code: 'column_count',
        message: `"${link.name}" links a different number of columns on each side.`,
      });
    }
  });
  return out;
}

/** What a valid answer says nothing about. */
function notChecked(document: Record<string, unknown>): OssieDiagnostic[] {
  const out: OssieDiagnostic[] = [];
  let sql = false;
  const expression = (value: unknown, at: string) => {
    if (!isObject(value)) return;
    if (typeof value.sql === 'string') sql = true;
    else {
      out.push({
        path: at,
        code: 'no_portable_expression',
        message: 'Only tools that know one of its dialects can use it.',
      });
    }
    listOf(value.nonportable_dialects).forEach((entry, index) => {
      const dialect = isObject(entry) ? String(entry.dialect) : 'a dialect';
      out.push({
        path: `${at}/nonportable_dialects/${index}`,
        code: 'not_checked',
        message: `Expressions in ${dialect.slice(0, 80)} are not checked.`,
      });
    });
  };
  const extensions = (one: Record<string, unknown>, at: string) =>
    listOf(one.nonportable_extensions).forEach((_, index) =>
      out.push({
        path: `${at}/nonportable_extensions/${index}`,
        code: 'not_checked',
        message: 'What a vendor adds is not checked.',
      }),
    );
  const each = (list: unknown, at: string, calculated: boolean) =>
    listOf(list).forEach((one, index) => {
      if (!isObject(one)) return;
      if (calculated) expression(one.expression, `${at}/${index}/expression`);
      extensions(one, `${at}/${index}`);
    });
  extensions(document, '');
  each(document.datasets, '/datasets', false);
  listOf(document.datasets).forEach((dataset, index) => {
    if (!isObject(dataset)) return;
    each(dataset.fields, `/datasets/${index}/fields`, true);
    each(dataset.metrics, `/datasets/${index}/metrics`, true);
  });
  each(document.relationships, '/relationships', false);
  each(document.metrics, '/metrics', true);
  return sql
    ? [
        {
          code: 'not_checked',
          message:
            'SQL expressions are not read here. Classifyre checks them when metrics are imported into a Data Product.',
        },
        ...out,
      ]
    : out;
}
