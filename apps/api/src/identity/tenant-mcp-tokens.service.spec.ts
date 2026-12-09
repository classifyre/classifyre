import { NotFoundException, UnauthorizedException } from '@nestjs/common';
import {
  bearerToken,
  MCP_TOKEN_PREFIX,
  TenantMcpTokensService,
} from './tenant-mcp-tokens.service';

interface Row {
  id: string;
  tenant_id: string;
  owner_sub: string;
  name: string;
  token_hash: string;
  token_preview: string;
  workspace_ids: string[] | null;
  last_used_at: Date | null;
  revoked_at: Date | null;
  deleted_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

/**
 * Just enough of `iam_mcp_tokens` for the statements the service sends, so
 * the tests check behaviour (tenant boundary, tombstones, hashing) rather
 * than SQL text.
 */
class FakePool {
  rows: Row[] = [];
  statements: string[] = [];

  query(sql: string, params: unknown[] = []) {
    const text = sql.replace(/\s+/g, ' ').trim();
    this.statements.push(text);
    const live = (row: Row) => row.deleted_at === null;
    if (text.startsWith('INSERT INTO iam_mcp_tokens')) {
      const [id, tenant, owner, name, hash, preview, workspaces] = params as [
        string,
        string,
        string,
        string,
        string,
        string,
        string[] | null,
      ];
      const row: Row = {
        id,
        tenant_id: tenant,
        owner_sub: owner,
        name,
        token_hash: hash,
        token_preview: preview,
        workspace_ids: workspaces,
        last_used_at: null,
        revoked_at: null,
        deleted_at: null,
        created_at: new Date(),
        updated_at: new Date(),
      };
      this.rows.push(row);
      return { rows: [{ ...row }] };
    }
    if (text.startsWith('SELECT id, name FROM iam_mcp_tokens')) {
      const [ids, tenant] = params as [string[], string];
      return {
        rows: this.rows
          .filter((row) => ids.includes(row.id) && row.tenant_id === tenant)
          .map(({ id, name }) => ({ id, name })),
      };
    }
    if (text.includes('WHERE tenant_id = $1 AND ($2::text IS NULL')) {
      const [tenant, owner] = params as [string, string | null];
      return {
        rows: this.rows.filter(
          (row) =>
            live(row) &&
            row.tenant_id === tenant &&
            (owner === null || row.owner_sub === owner),
        ),
      };
    }
    if (text.includes('WHERE id::text = $1 AND tenant_id = $2')) {
      const [id, tenant, owner] = params as [string, string, string | null];
      return {
        rows: this.rows.filter(
          (row) =>
            live(row) &&
            row.id === id &&
            row.tenant_id === tenant &&
            (owner === null || row.owner_sub === owner),
        ),
      };
    }
    if (text.includes('WHERE id::text = $1 AND deleted_at IS NULL')) {
      const [id] = params as [string];
      return {
        rows: this.rows.filter((row) => live(row) && row.id === id),
      };
    }
    const row = this.rows.find((r) => r.id === params[0]);
    if (text.startsWith('UPDATE iam_mcp_tokens SET last_used_at')) {
      if (row) row.last_used_at = new Date();
      return { rows: [] };
    }
    if (text.startsWith('UPDATE iam_mcp_tokens SET deleted_at')) {
      if (row) {
        row.deleted_at = new Date();
        row.revoked_at ??= new Date();
        row.token_hash = `deleted:${row.id}`;
      }
      return { rows: [] };
    }
    if (text.startsWith('UPDATE iam_mcp_tokens SET name')) {
      if (row) {
        row.name = params[1] as string;
        row.revoked_at = params[2] as Date | null;
        row.workspace_ids = params[3] as string[] | null;
      }
      return { rows: row ? [{ ...row }] : [] };
    }
    throw new Error(`Unexpected statement: ${text}`);
  }

  end() {
    return Promise.resolve();
  }
}

function service() {
  // The pool is built from this, then replaced: nothing connects.
  process.env.DATABASE_URL ??= 'postgresql://u:p@localhost:5432/classifyre';
  const tokens = new TenantMcpTokensService();
  const pool = new FakePool();
  (tokens as unknown as { pool: FakePool }).pool = pool;
  return { tokens, pool };
}

const ANN = { tenantId: 't-1', ownerSub: 'ann' };

async function made(tokens: TenantMcpTokensService, tenantId = 't-1') {
  return tokens.create({
    tenantId,
    ownerSub: 'ann',
    name: 'Claude Desktop',
    workspaceIds: null,
  });
}

describe('bearerToken', () => {
  it('reads a bearer token, whatever the case of the scheme', () => {
    expect(bearerToken('Bearer abc')).toBe('abc');
    expect(bearerToken('  bearer   abc ')).toBe('abc');
    expect(bearerToken('Basic abc')).toBeNull();
    expect(bearerToken('Bearer')).toBeNull();
    expect(bearerToken(undefined)).toBeNull();
  });
});

describe('TenantMcpTokensService', () => {
  it('creates a cfmcp_ token, keeps only its hash and shows only a preview', async () => {
    const { tokens, pool } = service();
    const { token, plainTextToken } = await made(tokens);

    expect(plainTextToken).toMatch(
      new RegExp(`^${MCP_TOKEN_PREFIX}_${token.id}\\.[0-9a-f]{64}$`),
    );
    const stored = pool.rows[0];
    expect(stored.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(stored)).not.toContain(plainTextToken.split('.')[1]);
    expect(token.tokenPreview).toBe(
      `${MCP_TOKEN_PREFIX}_${token.id.slice(0, 8)}...${plainTextToken.slice(-5)}`,
    );
  });

  it('authorizes the exact token and refuses anything else the same way', async () => {
    const { tokens } = service();
    const { token, plainTextToken } = await made(tokens);

    await expect(
      tokens.authorize(`Bearer ${plainTextToken}`),
    ).resolves.toMatchObject({ id: token.id, ownerSub: 'ann' });

    const forged = plainTextToken.replace(/.$/, (c) => (c === '0' ? '1' : '0'));
    for (const header of [
      undefined,
      'Bearer nonsense',
      `Bearer ${forged}`,
      `Bearer ${MCP_TOKEN_PREFIX}_${crypto.randomUUID()}.${'a'.repeat(64)}`,
      `Basic ${plainTextToken}`,
    ]) {
      await expect(tokens.authorize(header)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    }
  });

  it('does not mark a token used when it is only checked', async () => {
    const { tokens, pool } = service();
    const { token, plainTextToken } = await made(tokens);

    await tokens.authorize(`Bearer ${plainTextToken}`);
    expect(pool.rows[0].last_used_at).toBeNull();

    await tokens.markUsed(token.id);
    expect(pool.rows[0].last_used_at).toBeInstanceOf(Date);
  });

  it('stops a revoked token and starts it again when restored', async () => {
    const { tokens } = service();
    const { token, plainTextToken } = await made(tokens);

    await tokens.update(token.id, ANN, { isActive: false });
    await expect(
      tokens.authorize(`Bearer ${plainTextToken}`),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    await tokens.update(token.id, ANN, { isActive: true });
    await expect(
      tokens.authorize(`Bearer ${plainTextToken}`),
    ).resolves.toMatchObject({ id: token.id });
  });

  it('keeps the workspace choice unless it is changed, and null means all', async () => {
    const { tokens } = service();
    const { token } = await made(tokens);

    const limited = await tokens.update(token.id, ANN, {
      workspaceIds: ['ws-a'],
    });
    expect(limited.workspaceIds).toEqual(['ws-a']);
    const renamed = await tokens.update(token.id, ANN, { name: 'Cursor' });
    expect(renamed).toMatchObject({ name: 'Cursor', workspaceIds: ['ws-a'] });
    const all = await tokens.update(token.id, ANN, { workspaceIds: null });
    expect(all.workspaceIds).toBeNull();
  });

  it('never shows or changes a token across the tenant or owner boundary', async () => {
    const { tokens } = service();
    const { token } = await made(tokens);

    await expect(
      tokens.get(token.id, { tenantId: 't-2' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      tokens.get(token.id, { tenantId: 't-1', ownerSub: 'bo' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      tokens.delete(token.id, { tenantId: 't-2' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(await tokens.list({ tenantId: 't-2' })).toEqual([]);
    expect(await tokens.list({ tenantId: 't-1', ownerSub: 'bo' })).toEqual([]);
    expect(await tokens.list({ tenantId: 't-1' })).toHaveLength(1);
  });

  it('names tokens only within the asking tenant', async () => {
    const { tokens } = service();
    const { token } = await made(tokens, 't-1');

    expect((await tokens.names([token.id], 't-1')).get(token.id)).toBe(
      'Claude Desktop',
    );
    expect((await tokens.names([token.id], 't-2')).size).toBe(0);
  });

  it('deletes a token for good but keeps its name for the activity it left', async () => {
    const { tokens, pool } = service();
    const { token, plainTextToken } = await made(tokens);

    const deleted = await tokens.delete(token.id, ANN);
    expect(deleted.name).toBe('Claude Desktop');

    await expect(
      tokens.authorize(`Bearer ${plainTextToken}`),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(await tokens.list({ tenantId: 't-1' })).toEqual([]);
    await expect(tokens.get(token.id, ANN)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(pool.rows[0].token_hash).toBe(`deleted:${token.id}`);
    expect((await tokens.names([token.id], 't-1')).get(token.id)).toBe(
      'Claude Desktop',
    );
  });
});
