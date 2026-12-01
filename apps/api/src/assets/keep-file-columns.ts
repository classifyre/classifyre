import { Prisma } from '@prisma/client';

/**
 * Metadata keys populated only by Phase 1.6 expansion, Phase 2 content
 * parsing, or Phase 2 augmentation — never by a Phase 1 metadata-only
 * discovery stub. Keeping this explicit allowlist ensures skipped assets retain
 * prior content-derived metadata (for Data Query and quality rules) while
 * non-Phase-2 fields removed by a connector or notebook still disappear.
 */
export const PHASE2_DISCOVERY_PRESERVED_KEYS: readonly string[] = [
  // Content-derived file metadata (apps/cli/src/utils/file_metadata.py)
  'columns',
  'row_count',
  'encoding',
  'page_count',
  'paragraph_count',
  'table_count',
  'image_width',
  'image_height',
  'json_root_type',
  'top_level_keys',
  'array_length',
  'parse_error',
  'exported_as',
  // Phase 1.6 / Phase 2 deferred enrichments
  'augmentation',
  'tags',
  'tables',
  'links_count',
  'author',
];

export interface PreserveDiscoveryMetadataOptions {
  /**
   * Whether the source currently collects sharing permissions. When false,
   * stored `permissions` are NOT preserved across discovery stubs so disabling
   * permission collection clears stale ACLs even on skipped/unchanged assets.
   */
  preservePermissions?: boolean;
}

/**
 * Determine whether stored `permissions` should be preserved during discovery
 * stubs for a given source type and config. Sources with an explicit
 * `include_permissions` toggle preserve stored permissions only while that
 * toggle is enabled.
 */
export function shouldPreserveSourcePermissions(
  sourceType: string,
  config: unknown,
): boolean {
  const cfg =
    config && typeof config === 'object' && !Array.isArray(config)
      ? (config as Record<string, unknown>)
      : null;
  const optional =
    cfg?.optional &&
    typeof cfg.optional === 'object' &&
    !Array.isArray(cfg.optional)
      ? (cfg.optional as Record<string, unknown>)
      : null;

  if (sourceType === 'GOOGLE_WORKSPACE') {
    const scope =
      optional?.scope &&
      typeof optional.scope === 'object' &&
      !Array.isArray(optional.scope)
        ? (optional.scope as Record<string, unknown>)
        : null;
    return Boolean(scope?.include_permissions);
  }

  if (sourceType === 'MICROSOFT_365') {
    const extraction =
      optional?.extraction &&
      typeof optional.extraction === 'object' &&
      !Array.isArray(optional.extraction)
        ? (optional.extraction as Record<string, unknown>)
        : null;
    return Boolean(extraction?.include_permissions);
  }

  return true;
}

/**
 * Preserve Phase-2-only metadata keys across Phase 1 discovery stubs
 * (`skipFindings=true`) so skipped or scan-cached assets do not lose
 * content-derived columns, row counts, page counts, augmentation data, or
 * active permissions. Full Phase 2 scans (`skipFindings=false`) do NOT call
 * this helper so fresh scans can clear removed values cleanly.
 */
export function preserveDiscoveryMetadata(
  incoming: Prisma.InputJsonValue,
  existing: Prisma.JsonValue | undefined,
  options: PreserveDiscoveryMetadataOptions = {},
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
    (typeof next.object_key === 'string' &&
      prior.object_key === next.object_key) ||
    (typeof next.item_path === 'string' &&
      prior.item_path === next.item_path);

  for (const key of PHASE2_DISCOVERY_PRESERVED_KEYS) {
    if (key === 'columns') {
      if (sameFile && !next.columns && Array.isArray(prior.columns)) {
        merged = { ...(merged ?? next), columns: prior.columns };
      }
      continue;
    }
    if (next[key] === undefined && prior[key] !== undefined) {
      merged = { ...(merged ?? next), [key]: prior[key] };
    }
  }

  if (
    options.preservePermissions !== false &&
    next.permissions === undefined &&
    prior.permissions !== undefined
  ) {
    merged = { ...(merged ?? next), permissions: prior.permissions };
  }

  return (merged ?? incoming) as Prisma.InputJsonValue;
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
