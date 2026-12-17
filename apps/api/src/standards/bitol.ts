import Ajv2019, {
  type ErrorObject,
  type ValidateFunction,
} from 'ajv/dist/2019';
import addFormats from 'ajv-formats';
import odcsSchema from './odcs-v3.2.0.schema.json';
import odpsSchema from './odps-v1.1.0.schema.json';

export const ODPS_VERSION = 'v1.1.0';

const compiled = new Map<object, ValidateFunction>();

/** Compiled on first use: the contract schema is large. */
function validator(schema: object): ValidateFunction {
  let validate = compiled.get(schema);
  if (!validate) {
    const ajv = new Ajv2019({ strict: false, allErrors: true });
    addFormats(ajv);
    validate = ajv.compile(schema);
    compiled.set(schema, validate);
  }
  return validate;
}

function explain(error: ErrorObject): string {
  const at = error.instancePath.slice(1).replace(/\//g, '.') || 'document';
  const params = error.params as Record<string, unknown>;
  const extra =
    params.additionalProperty ?? params.unevaluatedProperty ?? undefined;
  if (typeof extra === 'string') return `${at}: "${extra}" is not allowed`;
  if (Array.isArray(params.allowedValues)) {
    return `${at}: must be one of ${params.allowedValues.join(', ')}`;
  }
  return `${at}: ${error.message ?? 'is not valid'}`;
}

function errorsOf(schema: object, document: unknown): string[] {
  const validate = validator(schema);
  if (validate(document)) return [];
  return [...new Set((validate.errors ?? []).map(explain))];
}

/** What the official ODPS v1.1.0 schema has against a document; [] when valid. */
export const validateOdps = (document: unknown): string[] =>
  errorsOf(odpsSchema, document);

/** What the official ODCS v3.2.0 schema has against a document; [] when valid. */
export const validateOdcs = (document: unknown): string[] =>
  errorsOf(odcsSchema, document);
