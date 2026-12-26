import { AssetType } from '@prisma/client';
import {
  STORAGE_SOURCE_TYPES,
  type StorageSourceType,
} from '@workspace/schemas/storage-sources';
import { isIP } from 'net';
import { assertTargetUrl, classifyAddress } from '../utils/network-guard';
import type { DatabricksConfig } from './databricks-tables';
import type { PostgresConfig } from './postgres-tables';

/** What is kept: each has a folder of its own, in a bucket or on this server. */
export type StorageArea = 'uploads' | 'workflows';

/** What a source of one type is divided into, one of which is chosen. */
export type StorageContainer = 'bucket' | 'database' | 'catalog';

/** An S3 source as it is kept (all_input_sources.json). */
export interface S3Config {
  required?: { bucket?: string };
  masked?: {
    aws_access_key_id?: string;
    aws_secret_access_key?: string;
    aws_session_token?: string;
  };
  optional?: {
    connection?: {
      region_name?: string;
      endpoint_url?: string;
      verify_ssl?: boolean;
    };
  };
}

export interface StorageKind {
  container: StorageContainer;
  areas: readonly StorageArea[];
  /** What the source itself reads, to begin with; '' when it names none. */
  suggested(config: unknown): string;
  /** Names it takes. The API has no global ValidationPipe. */
  name: RegExp;
  nameRule: string;
  /**
   * Why a source cannot keep anything, whichever container, or null. Works on
   * the stored configuration: whether keys are there, not what they are.
   */
  refusal(config: unknown): string | null;
}

export const endpointOf = (config: unknown): string | null =>
  (config as S3Config | null)?.optional?.connection?.endpoint_url?.trim() ||
  null;

function s3Refusal(value: unknown): string | null {
  const { masked, optional } = (value ?? {}) as S3Config;
  if (!masked?.aws_access_key_id || !masked.aws_secret_access_key) {
    return 'It has no access keys of its own. Add an access key and a secret key to the source.';
  }
  if (masked.aws_session_token) {
    return 'Its keys are temporary, so files would stop opening when they end.';
  }
  if (optional?.connection?.verify_ssl === false) {
    return 'Its certificate checks are switched off.';
  }
  const endpoint = endpointOf(value);
  return endpoint ? addressRefusal(endpoint) : null;
}

function addressRefusal(url: string): string | null {
  try {
    assertTargetUrl(url, 'private-allowed', 'Its address');
    return null;
  } catch (error) {
    return (error as Error).message;
  }
}

function postgresRefusal(value: unknown): string | null {
  const { required, masked } = (value ?? {}) as PostgresConfig;
  if (!required?.host || !masked?.username || !masked.password) {
    return 'It has no host, user name or password.';
  }
  return isIP(required.host) && classifyAddress(required.host) === 'blocked'
    ? `${required.host} cannot be the address of a database.`
    : null;
}

function databricksRefusal(value: unknown): string | null {
  const { required, masked } = (value ?? {}) as DatabricksConfig;
  if (!required?.workspace_url || !required.warehouse_id) {
    return 'It has no workspace address or SQL warehouse.';
  }
  if (!masked?.token && !masked?.client_secret) {
    return 'It has no token or client secret.';
  }
  return required.workspace_url.startsWith('https://')
    ? addressRefusal(required.workspace_url)
    : 'Its workspace address does not start with https://.';
}

/**
 * The sources Classifyre can keep files or results in, and nothing else can
 * (docs/prd/WF-workflows.md §5a). Tables take results only: an uploaded file
 * is not a table.
 */
const KINDS: Record<StorageSourceType, StorageKind> = {
  [AssetType.S3_COMPATIBLE_STORAGE]: {
    container: 'bucket',
    areas: ['uploads', 'workflows'],
    suggested: (config) =>
      (config as S3Config | null)?.required?.bucket?.trim() ?? '',
    name: /^(?!.*\.\.)[A-Za-z0-9][A-Za-z0-9._-]{1,254}$/,
    nameRule:
      'A bucket name has at least two characters: letters, digits, dots, hyphens and underscores only.',
    refusal: s3Refusal,
  },
  [AssetType.POSTGRESQL]: {
    container: 'database',
    areas: ['workflows'],
    suggested: (config) =>
      (config as PostgresConfig | null)?.optional?.scope?.database?.trim() ??
      '',
    name: /^[^\s"'\\/][^"'\\/\n\r\t\0]{0,62}$/,
    nameRule:
      'A database name has at most 63 characters, without quotes and slashes.',
    refusal: postgresRefusal,
  },
  [AssetType.DATABRICKS]: {
    container: 'catalog',
    areas: ['workflows'],
    suggested: (config) =>
      (
        config as DatabricksConfig | null
      )?.optional?.scope?.include_catalogs?.[0]?.trim() ?? '',
    name: /^[^\s`/.][^`/.\n\r\t\0]{0,254}$/,
    nameRule: 'A catalog name has no dots, slashes, backticks or line breaks.',
    refusal: databricksRefusal,
  },
};

export const STORAGE_KINDS: Partial<Record<AssetType, StorageKind>> = KINDS;

export const STORAGE_TYPES: AssetType[] = [...STORAGE_SOURCE_TYPES];

/** Why a source cannot keep files or results as it is set up now, or null. */
export const storageRefusal = (type: AssetType, config: unknown) =>
  STORAGE_KINDS[type]
    ? STORAGE_KINDS[type].refusal(config)
    : 'Files can only be kept in an S3, PostgreSQL or Databricks source.';
