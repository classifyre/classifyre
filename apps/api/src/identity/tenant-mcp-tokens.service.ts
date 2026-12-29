import * as crypto from 'node:crypto';
import {
  Injectable,
  NotFoundException,
  OnApplicationShutdown,
  UnauthorizedException,
} from '@nestjs/common';
import { createPgPool } from '../db/pg-pool';
import {
  PUBLIC_SEARCH_PATH_OPTION,
  publicConnectionString,
} from '../registry/namespace-registry.sql';
import { resolveApplicationSecretKey } from '../secret-key.util';

/** Tenant MCP tokens look like `cfmcp_<uuid>.<64 hex>`. */
export const MCP_TOKEN_PREFIX = 'cfmcp';

const TOKEN_PATTERN = new RegExp(
  `^${MCP_TOKEN_PREFIX}_([0-9a-fA-F-]{36})\\.([A-Za-z0-9_-]{32,})$`,
);

/** A stored tenant MCP token; the secret itself is never kept. */
export interface TenantMcpToken {
  id: string;
  tenantId: string;
  ownerSub: string;
  name: string;
  tokenPreview: string;
  /** Null: every workspace its person can see, later ones included. */
  workspaceIds: string[] | null;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Whose tokens a call may see or change: one person's, or the whole tenant's. */
export interface TenantTokenScope {
  tenantId: string;
  /** Unset: every token of the tenant (people holding tenant.access.manage). */
  ownerSub?: string;
}

interface TokenRow {
  id: string;
  tenant_id: string;
  owner_sub: string;
  name: string;
  token_hash: string;
  token_preview: string;
  workspace_ids: string[] | null;
  last_used_at: Date | null;
  revoked_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

const COLUMNS =
  'id, tenant_id, owner_sub, name, token_hash, token_preview, workspace_ids, last_used_at, revoked_at, created_at, updated_at';

function toToken(row: TokenRow): TenantMcpToken {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    ownerSub: row.owner_sub,
    name: row.name,
    tokenPreview: row.token_preview,
    workspaceIds: row.workspace_ids,
    lastUsedAt: row.last_used_at,
    revokedAt: row.revoked_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** The bearer token of an `Authorization` header, or null. */
export function bearerToken(header: unknown): string | null {
  if (typeof header !== 'string') return null;
  const [scheme, token] = header.trim().split(/\s+/, 2);
  return scheme?.toLowerCase() === 'bearer' && token ? token : null;
}

/**
 * Tenant MCP tokens in `public.iam_mcp_tokens` (identity/tenancy.sql.ts): one
 * token per person and client for every workspace of their tenant. Who may
 * manage which token is decided by the caller; this only stores and checks.
 */
@Injectable()
export class TenantMcpTokensService implements OnApplicationShutdown {
  private readonly key = resolveApplicationSecretKey();
  private readonly pool = createPgPool('tenant-mcp-tokens', {
    connectionString: publicConnectionString(),
    options: PUBLIC_SEARCH_PATH_OPTION,
    max: 2,
  });

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }

  async list(scope: TenantTokenScope): Promise<TenantMcpToken[]> {
    const { rows } = await this.pool.query<TokenRow>(
      `SELECT ${COLUMNS} FROM iam_mcp_tokens
        WHERE tenant_id = $1 AND ($2::text IS NULL OR owner_sub = $2)
          AND deleted_at IS NULL
        ORDER BY revoked_at IS NOT NULL, updated_at DESC`,
      [scope.tenantId, scope.ownerSub ?? null],
    );
    return rows.map(toToken);
  }

  /**
   * Names of one tenant's tokens by id, for actor references
   * (`user:<sub>@mcp:<id>`); deleted tokens keep theirs. Another tenant's
   * token is never named.
   */
  async names(ids: string[], tenantId: string): Promise<Map<string, string>> {
    if (ids.length === 0) return new Map();
    const { rows } = await this.pool.query<{ id: string; name: string }>(
      `SELECT id, name FROM iam_mcp_tokens
        WHERE id::text = ANY($1::text[]) AND tenant_id = $2`,
      [ids, tenantId],
    );
    return new Map(rows.map((row) => [row.id, row.name]));
  }

  /** Makes a token; the plain token is returned here once and never again. */
  async create(input: {
    tenantId: string;
    ownerSub: string;
    name: string;
    workspaceIds: string[] | null;
  }): Promise<{ token: TenantMcpToken; plainTextToken: string }> {
    const id = crypto.randomUUID();
    const secret = crypto.randomBytes(32).toString('hex');
    const raw = `${MCP_TOKEN_PREFIX}_${id}.${secret}`;
    const { rows } = await this.pool.query<TokenRow>(
      `INSERT INTO iam_mcp_tokens (id, tenant_id, owner_sub, name, token_hash, token_preview, workspace_ids)
       VALUES ($1, $2, $3, $4, $5, $6, $7::uuid[])
       RETURNING ${COLUMNS}`,
      [
        id,
        input.tenantId,
        input.ownerSub,
        input.name,
        this.hash(raw),
        `${MCP_TOKEN_PREFIX}_${id.slice(0, 8)}...${secret.slice(-5)}`,
        input.workspaceIds,
      ],
    );
    return { token: toToken(rows[0]), plainTextToken: raw };
  }

  async get(id: string, scope: TenantTokenScope): Promise<TenantMcpToken> {
    const { rows } = await this.pool.query<TokenRow>(
      `SELECT ${COLUMNS} FROM iam_mcp_tokens
        WHERE id::text = $1 AND tenant_id = $2 AND ($3::text IS NULL OR owner_sub = $3)
          AND deleted_at IS NULL`,
      [id, scope.tenantId, scope.ownerSub ?? null],
    );
    if (!rows[0]) throw new NotFoundException(`MCP token ${id} not found`);
    return toToken(rows[0]);
  }

  async update(
    id: string,
    scope: TenantTokenScope,
    change: {
      name?: string;
      isActive?: boolean;
      workspaceIds?: string[] | null;
    },
  ): Promise<TenantMcpToken> {
    const current = await this.get(id, scope);
    const revokedAt =
      change.isActive === undefined
        ? current.revokedAt
        : change.isActive
          ? null
          : (current.revokedAt ?? new Date());
    const { rows } = await this.pool.query<TokenRow>(
      `UPDATE iam_mcp_tokens
          SET name = $2, revoked_at = $3, workspace_ids = $4::uuid[], updated_at = now()
        WHERE id = $1
        RETURNING ${COLUMNS}`,
      [
        current.id,
        change.name ?? current.name,
        revokedAt,
        change.workspaceIds === undefined
          ? current.workspaceIds
          : change.workspaceIds,
      ],
    );
    return toToken(rows[0]);
  }

  /**
   * Deletes a token: it stops working at once and disappears from every
   * list, but its row stays as a tombstone without a hash, so the activity
   * it left still names it.
   */
  async delete(id: string, scope: TenantTokenScope): Promise<TenantMcpToken> {
    const current = await this.get(id, scope);
    await this.pool.query(
      `UPDATE iam_mcp_tokens
          SET deleted_at = now(), revoked_at = COALESCE(revoked_at, now()),
              token_hash = 'deleted:' || id::text, updated_at = now()
        WHERE id = $1`,
      [current.id],
    );
    return current;
  }

  /**
   * The token an `Authorization: Bearer` header carries, when it is a known,
   * unrevoked tenant token. Anything else is refused the same way, so a
   * caller learns nothing about which part was wrong. Marking it used is
   * {@link markUsed}, once its person is known to still have access.
   */
  async authorize(header: unknown): Promise<TenantMcpToken> {
    const raw = bearerToken(header)?.trim();
    const match = raw ? TOKEN_PATTERN.exec(raw) : null;
    if (!raw || !match) {
      throw new UnauthorizedException('Invalid MCP bearer token');
    }
    const { rows } = await this.pool.query<TokenRow>(
      `SELECT ${COLUMNS} FROM iam_mcp_tokens
        WHERE id::text = $1 AND deleted_at IS NULL`,
      [match[1].toLowerCase()],
    );
    const row = rows[0];
    if (!row || row.revoked_at) {
      throw new UnauthorizedException('Invalid MCP bearer token');
    }
    const actual = Buffer.from(this.hash(raw), 'hex');
    const expected = Buffer.from(row.token_hash, 'hex');
    if (
      actual.length !== expected.length ||
      !crypto.timingSafeEqual(actual, expected)
    ) {
      throw new UnauthorizedException('Invalid MCP bearer token');
    }
    return toToken(row);
  }

  /** Records that a token was just used for a request that went through. */
  async markUsed(id: string): Promise<void> {
    await this.pool.query(
      `UPDATE iam_mcp_tokens SET last_used_at = now() WHERE id = $1`,
      [id],
    );
  }

  private hash(raw: string): string {
    return crypto.createHmac('sha256', this.key).update(raw).digest('hex');
  }
}
