import { Logger } from '@nestjs/common';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { Client, type PoolClient } from 'pg';
import { createPgPool } from './db/pg-pool';
import {
  REGISTRY_TABLE_DDL,
  publicConnectionString,
  PUBLIC_SEARCH_PATH_OPTION,
} from './registry/namespace-registry.sql';
import { WORKER_QUEUE_STATE_DDL } from './scheduler/worker-queue-state.sql';
import { IAM_TABLES_DDL, OPEN_DATABASE_DDL } from './identity/tenancy.sql';
import { WEBHOOK_TABLES_DDL } from './tenant-integrations/webhooks/webhooks.sql';
import {
  assertDatabaseKind,
  checkDatabaseKind,
  databaseKindDdl,
} from './database-kind';
import { ensureControlDatabase, selectDatabaseForMode } from './database-mode';
import {
  provisionTenantDatabase,
  rememberWorkspace,
  tenantDatabaseUrl,
  updateVectorExtensionIfNeeded,
} from './tenant-databases';

const logger = new Logger('DatabaseMigrations');
const MIGRATION_LOCK_SCOPE = 1_127_074_643;
const MIGRATION_LOCK_ID = 1;

/**
 * Serialize registry DDL and tenant-schema migrations across every API/worker
 * process connected to the database. PostgreSQL advisory locks are
 * session-scoped, so a crashed pod automatically releases ownership.
 */
export async function withDatabaseMigrationLock<T>(
  operation: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const pool = createPgPool('database-migrations', {
    connectionString: publicConnectionString(),
    options: PUBLIC_SEARCH_PATH_OPTION,
    max: 1,
  });
  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    await client.query('SELECT pg_advisory_lock($1::integer, $2::integer)', [
      MIGRATION_LOCK_SCOPE,
      MIGRATION_LOCK_ID,
    ]);
    return await operation(client);
  } finally {
    if (client) {
      await client
        .query('SELECT pg_advisory_unlock($1::integer, $2::integer)', [
          MIGRATION_LOCK_SCOPE,
          MIGRATION_LOCK_ID,
        ])
        .catch(() => undefined);
      client.release();
    }
    await pool.end();
  }
}

/**
 * The tables of the control database, and the check that it is that kind.
 */
async function prepareRegistry(client: PoolClient): Promise<void> {
  await client.query(databaseKindDdl('control'));
  await client.query(REGISTRY_TABLE_DDL);
  await client.query(IAM_TABLES_DDL);
  await client.query(WEBHOOK_TABLES_DDL);
  await client.query(WORKER_QUEUE_STATE_DDL);
  // Installation-wide scan limits lived here for one commit (0f2ac2df)
  // before they moved to each workspace's settings; nothing reads it now.
  await client.query('DROP TABLE IF EXISTS public.deployment_settings');
  await checkDatabaseKind(client);
}

/**
 * The open database's tables, before an operator copies its workspaces into a
 * tenant: an install from before sign-in existed has no tenant columns yet.
 * Refuses any database that is not the open one.
 */
export async function prepareOpenDatabase(
  db: Pick<PoolClient, 'query'>,
): Promise<void> {
  await db.query(databaseKindDdl('open'));
  await assertDatabaseKind(db, 'open');
  await db.query(REGISTRY_TABLE_DDL);
  await db.query(OPEN_DATABASE_DDL);
  await db.query(IAM_TABLES_DDL);
  await db.query(WEBHOOK_TABLES_DDL);
  await db.query(WORKER_QUEUE_STATE_DDL);
}

/** Ensure the global namespace registry exists under the migration lock. */
export async function ensureNamespaceRegistry(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    throw new Error(
      'Classifyre cannot initialize the namespace registry because DATABASE_URL is not set.',
    );
  }
  selectDatabaseForMode();
  await ensureControlDatabase();
  await withDatabaseMigrationLock(prepareRegistry);
}

function firstExistingPath(candidates: Array<string | undefined>): string {
  const existing = candidates.find(
    (candidate): candidate is string =>
      typeof candidate === 'string' &&
      candidate.length > 0 &&
      fs.existsSync(candidate),
  );
  if (existing) return existing;

  throw new Error(
    `Classifyre cannot locate the Prisma schema. Checked: ${candidates
      .filter(Boolean)
      .join(', ')}`,
  );
}

function resolveSchemaPath(): string {
  return firstExistingPath([
    process.env.PRISMA_SCHEMA_PATH,
    path.join(process.cwd(), 'prisma', 'schema.prisma'),
    path.resolve(__dirname, '..', '..', 'prisma', 'schema.prisma'),
    path.resolve(__dirname, 'prisma', 'schema.prisma'),
    '/app/api/prisma/schema.prisma',
  ]);
}

function resolvePrismaCliPath(schemaPath: string): string {
  const apiDir = path.dirname(path.dirname(schemaPath));

  let resolvedFromModule: string | undefined;
  try {
    resolvedFromModule = require.resolve('prisma/build/index.js');
  } catch {
    // Fall through to packaged/runtime paths below.
  }

  return firstExistingPath([
    resolvedFromModule,
    path.join(apiDir, 'node_modules', 'prisma', 'build', 'index.js'),
    path.join(process.cwd(), 'node_modules', 'prisma', 'build', 'index.js'),
    '/app/node_modules/prisma/build/index.js',
    '/app/api/node_modules/prisma/build/index.js',
  ]);
}

function localMigrationNames(schemaPath: string): string[] {
  return fs
    .readdirSync(path.join(path.dirname(schemaPath), 'migrations'), {
      withFileTypes: true,
    })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
}

/**
 * Whether `_prisma_migrations` in `schema` already lists every migration this
 * build ships, each finished and not rolled back. Starting `prisma migrate
 * deploy` costs seconds even when it has nothing to apply, and every process
 * does it for every workspace, one after another under the migration lock, so
 * a boot over dozens of workspaces outlasted the startup probe.
 *
 * Only a definite "yes" skips Prisma. An unfinished or rolled-back row (a
 * failed migration Prisma should report), a missing table, or any error
 * (unreachable database, no permission) all leave the work to Prisma, which
 * fails the way it always did.
 */
async function schemaIsCurrent(
  databaseUrl: string,
  schema: string,
  localMigrations: string[],
): Promise<boolean> {
  const client = new Client({ connectionString: databaseUrl });
  try {
    await client.connect();
    const { rows } = await client.query<{
      migration_name: string;
      finished_at: Date | null;
      rolled_back_at: Date | null;
    }>(
      `SELECT migration_name, finished_at, rolled_back_at FROM "${schema.replace(/"/g, '""')}"._prisma_migrations`,
    );
    if (rows.some((row) => !row.finished_at || row.rolled_back_at)) {
      return false;
    }
    const applied = new Set(rows.map((row) => row.migration_name));
    return localMigrations.every((name) => applied.has(name));
  } catch {
    return false;
  } finally {
    await client.end().catch(() => undefined);
  }
}

/**
 * Run `prisma migrate deploy` against a single Postgres schema, unless the
 * schema already has every migration (see `schemaIsCurrent`).
 *
 * When `schema` is provided, the database URL is rewritten with `?schema=<schema>`
 * so Prisma tracks state in an independent `_prisma_migrations` table inside
 * that schema and creates all (unqualified) tables there via `search_path`.
 * When omitted, the URL is used verbatim (whatever schema it already targets,
 * defaulting to `public`). `databaseUrl` is the workspace's database, its
 * tenant's.
 */
export async function deployForSchema(
  schema?: string,
  databaseUrl: string | undefined = process.env.DATABASE_URL,
): Promise<void> {
  if (!databaseUrl) {
    throw new Error(
      'Classifyre cannot apply database migrations because DATABASE_URL is not set.',
    );
  }

  const schemaPath = resolveSchemaPath();
  const prismaCliPath = resolvePrismaCliPath(schemaPath);
  const apiDir = path.dirname(path.dirname(schemaPath));

  if (
    schema &&
    (await schemaIsCurrent(
      databaseUrl,
      schema,
      localMigrationNames(schemaPath),
    ))
  ) {
    logger.log(
      `Database migrations are up to date for schema '${schema}' (nothing pending)`,
    );
    return;
  }

  if (schema) {
    const url = new URL(databaseUrl);
    url.searchParams.set('schema', schema);
    databaseUrl = url.toString();
  }

  logger.log(
    `Applying pending database migrations for schema '${schema ?? 'public'}'`,
  );

  await new Promise<void>((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [prismaCliPath, 'migrate', 'deploy', '--schema', schemaPath],
      {
        cwd: apiDir,
        env: {
          ...process.env,
          DATABASE_URL: databaseUrl,
          PRISMA_CLI_TELEMETRY_INFORMATION: 'disabled',
          CHECKPOINT_DISABLE: '1',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );

    let stdout = '';
    let stderr = '';

    child.stdout?.on('data', (data: Buffer) => {
      const text = data.toString();
      stdout += text;
      process.stdout.write(text);
    });
    child.stderr?.on('data', (data: Buffer) => {
      const text = data.toString();
      stderr += text;
      process.stderr.write(text);
    });
    child.on('error', (error) => {
      reject(
        new Error(
          `Classifyre could not start the automatic database migration process: ${error.message}`,
        ),
      );
    });
    child.on('exit', (code) => {
      if (code === 0) {
        logger.log(
          `Database migrations are up to date for schema '${schema ?? 'public'}'`,
        );
        resolve();
        return;
      }

      const detail = (stderr || stdout).trim();
      reject(
        new Error(
          'Classifyre could not apply required database migrations automatically. ' +
            'Verify that DATABASE_URL points to the intended database and that its user can create tables, indexes, and the pgvector extension. ' +
            `Prisma migrate deploy exited with code ${code ?? 'unknown'}${detail ? `: ${detail}` : '.'}`,
        ),
      );
    });
  });
}

interface WorkspaceToMigrate {
  id: string;
  schemaName: string;
  tenantId: string;
  provisioning: boolean;
}

async function migrateWorkspaces(
  client: PoolClient,
  workspaces: WorkspaceToMigrate[],
  databaseUrl?: string,
): Promise<void> {
  for (const workspace of workspaces) {
    await deployForSchema(workspace.schemaName, databaseUrl);
    if (workspace.provisioning) {
      await client.query(
        "UPDATE namespaces SET status = 'active', updated_at = now() WHERE id = $1 AND status = 'provisioning'",
        [workspace.id],
      );
    }
  }
}

/**
 * With sign-in: each tenant's database, then its workspaces, a few tenants at
 * a time. A tenant that fails is recorded and answers 503 on its own; the
 * others are upgraded and served (docs/prd/TEN §4.6).
 */
async function migrateTenants(
  client: PoolClient,
  workspaces: WorkspaceToMigrate[],
): Promise<void> {
  const byTenant = new Map<string, WorkspaceToMigrate[]>();
  for (const workspace of workspaces) {
    rememberWorkspace(workspace.schemaName, workspace.tenantId);
    byTenant.set(workspace.tenantId, [
      ...(byTenant.get(workspace.tenantId) ?? []),
      workspace,
    ]);
  }
  const queue = [...byTenant.entries()];
  const concurrency = Math.max(
    1,
    Number.parseInt(process.env.TENANT_MIGRATION_CONCURRENCY ?? '', 10) || 4,
  );
  let failed = 0;
  const runOne = async ([tenantId, items]: [string, WorkspaceToMigrate[]]) => {
    try {
      await provisionTenantDatabase(client, tenantId);
      await migrateWorkspaces(client, items, tenantDatabaseUrl(tenantId));
      await client.query(
        'UPDATE iam_tenants SET migrated_at = now(), migration_error = NULL WHERE id = $1',
        [tenantId],
      );
    } catch (error) {
      failed += 1;
      const message = error instanceof Error ? error.message : String(error);
      logger.error(`Tenant ${tenantId} could not be upgraded: ${message}`);
      await client.query(
        'UPDATE iam_tenants SET migration_error = $2 WHERE id = $1',
        [tenantId, message.slice(0, 4000)],
      );
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        await runOne(next);
      }
    }),
  );
  logger.log(
    `Upgraded ${byTenant.size - failed} of ${byTenant.size} tenant database(s)`,
  );
}

/**
 * Pre-boot migration orchestrator for the multi-tenant model.
 *
 * 1. Bootstraps the `public.namespaces` registry table (idempotent DDL) on
 *    the control database.
 * 2. Reads every registered namespace and runs `migrate deploy` into its
 *    `ns_<uuid>` schema, per tenant database.
 *
 * A fresh install has zero namespaces, so no tenant schema is migrated until
 * the first namespace is created (there is intentionally no default namespace).
 */
export async function applyAllPendingMigrations(): Promise<void> {
  if (process.env.CLASSIFYRE_AUTO_MIGRATE === 'false') {
    logger.warn(
      'Automatic database migrations are disabled by CLASSIFYRE_AUTO_MIGRATE=false',
    );
    return;
  }

  if (!process.env.DATABASE_URL) {
    throw new Error(
      'Classifyre cannot apply database migrations because DATABASE_URL is not set.',
    );
  }

  selectDatabaseForMode();
  await ensureControlDatabase();
  await withDatabaseMigrationLock(async (client) => {
    await prepareRegistry(client);
    await updateVectorExtensionIfNeeded(client, 'control database');
    // Namespace deletion is a soft-delete (status = 'deleted'): the tenant
    // schema and its data are retained, so there is nothing to drop on boot.
    const { rows } = await client.query<{
      id: string;
      schema_name: string;
      status: string;
      tenant_id: string;
    }>(
      "SELECT id, schema_name, status, tenant_id FROM namespaces WHERE status IN ('active', 'provisioning') ORDER BY created_at ASC",
    );
    const workspaces = rows.map((r) => ({
      id: r.id,
      schemaName: r.schema_name,
      tenantId: r.tenant_id,
      provisioning: r.status === 'provisioning',
    }));

    logger.log(
      `Namespace registry ready; migrating ${workspaces.length} namespace schema(s)`,
    );
    await migrateTenants(client, workspaces);
  });
}
