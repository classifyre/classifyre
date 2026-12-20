import type { JSONSchema7 } from "json-schema";

/** Dotted paths of required fields that are still empty, nested objects included. */
export function collectMissingRequiredFields(
  schema: JSONSchema7,
  values: Record<string, unknown>,
  path = "",
): string[] {
  if (!schema.properties || !schema.required?.length) {
    return [];
  }

  const missing: string[] = [];

  for (const key of schema.required) {
    const nextPath = path ? `${path}.${key}` : key;
    const fieldSchema = schema.properties[key] as JSONSchema7 | undefined;
    const value = values[key];

    if (isEmptyValue(value)) {
      missing.push(nextPath);
      continue;
    }

    if (
      fieldSchema?.type === "object" &&
      value &&
      typeof value === "object" &&
      !Array.isArray(value)
    ) {
      missing.push(
        ...collectMissingRequiredFields(
          fieldSchema,
          value as Record<string, unknown>,
          nextPath,
        ),
      );
    }
  }

  return missing;
}

function isEmptyValue(value: unknown) {
  if (value === null || value === undefined) {
    return true;
  }

  if (typeof value === "string") {
    return value.trim().length === 0;
  }

  if (Array.isArray(value)) {
    return value.length === 0;
  }

  return false;
}
