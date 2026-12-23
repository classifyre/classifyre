import type { OpenAPIObject } from '@nestjs/swagger';

/**
 * Drops a query parameter that has the same name as a path parameter of the
 * same operation. The handler takes the path value over it, so it does nothing,
 * and in the generated client it would turn into a second `sourceId2` argument.
 * `@nestjs/swagger` 11 merged the two by name; 12 lists both.
 */
export function dropShadowedQueryParams(
  document: OpenAPIObject,
): OpenAPIObject {
  for (const pathItem of Object.values(document.paths)) {
    for (const operation of Object.values(pathItem)) {
      const parameters = (operation as { parameters?: unknown }).parameters;
      if (!Array.isArray(parameters)) continue;
      const params = parameters as { name?: string; in?: string }[];
      const inPath = new Set(
        params.filter((p) => p.in === 'path').map((p) => p.name),
      );
      (operation as { parameters: unknown }).parameters = params.filter(
        (p) => !(p.in === 'query' && inPath.has(p.name)),
      );
    }
  }
  return document;
}
