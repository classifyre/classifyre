import { Prisma } from '@prisma/client';

/**
 * A table file's columns and deferred permissions are recorded when a scan
 * processes it; the discovery pass every run starts with sends the file without
 * them, and a file that is skipped by sampling or the scan cache is sent no
 * other way. Preserve stored columns (for the same file key) and stored
 * permissions whenever a discovery stub omits them.
 */
export function preserveDiscoveryMetadata(
  incoming: Prisma.InputJsonValue,
  existing: Prisma.JsonValue | undefined,
): Prisma.InputJsonValue {
  if (
    !incoming ||
    typeof incoming !== 'object' ||
    Array.isArray(incoming) ||
    !existing ||
    typeof existing !== 'object' ||
    Array.isArray(existing)
  ) {
    return incoming;
  }

  const next = incoming as Record<string, unknown>;
  const prior = existing as Record<string, unknown>;
  let merged: Record<string, unknown> | null = null;

  const sameFile =
    typeof next.object_key === 'string' && prior.object_key === next.object_key;
  if (sameFile && !next.columns && Array.isArray(prior.columns)) {
    merged = { ...next, columns: prior.columns };
  }

  if (next.permissions === undefined && prior.permissions !== undefined) {
    merged = { ...(merged ?? next), permissions: prior.permissions };
  }

  return (merged ?? incoming) as Prisma.InputJsonValue;
}

/** Backwards-compatible alias for callers expecting the original name. */
export function keepFileColumns(
  incoming: Prisma.InputJsonValue,
  existing: Prisma.JsonValue | undefined,
): Prisma.InputJsonValue {
  return preserveDiscoveryMetadata(incoming, existing);
}

function canonicalizeJson(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalizeJson);
  }
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(obj).sort()) {
      const val = obj[key];
      if (val !== undefined) {
        sorted[key] = canonicalizeJson(val);
      }
    }
    return sorted;
  }
  return value;
}

/** Structural equality check for persisted JSONB metadata to skip no-op updates. */
export function stableMetadataEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a == null || b == null) return false;
  try {
    return (
      JSON.stringify(canonicalizeJson(a)) ===
      JSON.stringify(canonicalizeJson(b))
    );
  } catch {
    return false;
  }
}
