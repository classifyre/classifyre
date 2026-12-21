import {
  parseDatasetColumns,
  type DatasetColumn,
} from '../data-query/dataset-floor';
import { bumpSemver } from './data-product-health';

export type VersionBump = 'major' | 'minor' | 'patch';

/**
 * `main` is what `products.<slug>.<port>` gives; `available` can still be read
 * at its own address; `retired` cannot be read.
 */
export type VersionState = 'main' | 'available' | 'retired';

/** An Output Port as it was in a version. */
export interface VersionPort {
  id: string;
  portName: string;
  displayName: string;
  description: string;
  portType: string;
  revision: number;
  /** Null in versions cut before they kept their SQL. */
  sql: string | null;
  columns: DatasetColumn[];
  inputs: string[];
}

const text = (value: unknown): string =>
  typeof value === 'string' ? value : '';

/** The ports of a version's snapshot; what is not a port is left out. */
export function parseVersionPorts(snapshot: unknown): VersionPort[] {
  const list = (snapshot as { outputPorts?: unknown } | null)?.outputPorts;
  if (!Array.isArray(list)) return [];
  return list.flatMap((raw): VersionPort[] => {
    const port = (raw ?? {}) as Record<string, unknown>;
    if (!text(port.id) || !text(port.portName)) return [];
    return [
      {
        id: text(port.id),
        portName: text(port.portName),
        displayName: text(port.displayName) || text(port.portName),
        description: text(port.description),
        portType: text(port.portType) || 'live_sql',
        revision: typeof port.revision === 'number' ? port.revision : 1,
        sql: text(port.sql).trim() || null,
        columns: parseDatasetColumns(port.columns),
        inputs: Array.isArray(port.inputs)
          ? port.inputs.filter((id): id is string => typeof id === 'string')
          : [],
      },
    ];
  });
}

const parts = (version: string) =>
  version.split('.').map((part) => Number.parseInt(part, 10) || 0);

export function compareVersions(a: string, b: string): number {
  const [left, right] = [parts(a), parts(b)];
  for (let i = 0; i < 3; i += 1) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff) return diff;
  }
  return 0;
}

/**
 * The number after the highest there is: the main version may be an older one
 * that was brought back.
 */
export function nextVersion(
  versions: readonly string[],
  bump: VersionBump,
): string {
  const highest = [...versions].sort(compareVersions).at(-1);
  return highest ? bumpSemver(highest, bump) : '1.0.0';
}

/** Where a version that is not the main one is read: `orders_v1_0_0`. */
export function versionPortName(portName: string, version: string): string {
  return `${portName}_v${parts(version).join('_')}`;
}

export function versionState(
  version: { version: string; status: string },
  currentVersion: string,
): VersionState {
  if (version.version === currentVersion) return 'main';
  return version.status === 'served' ? 'available' : 'retired';
}

const bare = (sql: string | null | undefined) =>
  (sql ?? '').trim().replace(/;\s*$/, '').trim();

/** The same query, whatever the blank space and final `;` around it. */
export function sameSql(
  a: string | null | undefined,
  b: string | null | undefined,
): boolean {
  return bare(a) === bare(b);
}
