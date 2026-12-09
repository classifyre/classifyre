import type { Capability } from '../../identity/capabilities';
import {
  chooseWorkspace,
  listableTools,
  refusalIn,
  withWorkspaceArgument,
  type CatalogTool,
  type McpWorkspace,
} from './tenant-mcp-routing';

function workspace(
  slug: string,
  capabilities: Capability[],
  paused = false,
): McpWorkspace {
  return {
    id: `id-${slug}`,
    slug,
    name: slug.toUpperCase(),
    schemaName: `ns_${slug}`,
    paused,
    capabilities: new Set(capabilities),
  };
}

const tool = (name: string, readOnly: boolean): CatalogTool => ({
  name,
  inputSchema: { type: 'object', properties: { id: { type: 'string' } } },
  annotations: { readOnlyHint: readOnly },
});

const searchSources = tool('search_sources', true);
const createSource = tool('create_source', false);

describe('tenant MCP routing', () => {
  const finance = workspace('finance', ['workspace.view', 'source.view']);
  const hr = workspace('hr', [
    'workspace.view',
    'source.view',
    'source.manage',
  ]);

  describe('chooseWorkspace', () => {
    it('uses the only workspace when none is named', () => {
      expect(chooseWorkspace([finance], undefined)).toEqual({
        workspace: finance,
      });
    });

    it('asks which one when several are available and none is named', () => {
      const result = chooseWorkspace([finance, hr], undefined);
      expect('error' in result && result.error).toMatch(
        /Several workspaces.*finance.*hr.*Ask the user/s,
      );
    });

    it('finds a workspace by slug, id or name', () => {
      for (const name of ['hr', 'id-hr', 'HR', ' Hr ']) {
        expect(chooseWorkspace([finance, hr], name)).toEqual({
          workspace: hr,
        });
      }
    });

    it('refuses a name shared by several workspaces instead of picking one', () => {
      const people = { ...hr, name: 'People' };
      const payroll = {
        ...hr,
        id: 'id-payroll',
        slug: 'payroll',
        name: 'People',
      };
      const result = chooseWorkspace([finance, people, payroll], 'people');
      expect('error' in result && result.error).toMatch(
        /Several workspaces are called "people": hr \(People\), payroll \(People\)/,
      );
      expect(chooseWorkspace([finance, people, payroll], 'payroll')).toEqual({
        workspace: payroll,
      });
    });

    it('refuses a workspace the token does not reach', () => {
      const result = chooseWorkspace([finance], 'hr');
      expect('error' in result && result.error).toMatch(
        /"hr" is not available.*finance/,
      );
    });

    it('says so when the token reaches no workspace', () => {
      const result = chooseWorkspace([], undefined);
      expect('error' in result && result.error).toMatch(/reaches no workspace/);
    });
  });

  describe('listableTools', () => {
    it('lists a tool the person may call in any one workspace', () => {
      expect(
        listableTools([searchSources, createSource], [finance, hr]).map(
          (t) => t.name,
        ),
      ).toEqual(['search_sources', 'create_source']);
    });

    it('leaves out change tools for someone who only reads', () => {
      expect(
        listableTools([searchSources, createSource], [finance]).map(
          (t) => t.name,
        ),
      ).toEqual(['search_sources']);
    });

    it('fails closed for tools without a capability', () => {
      expect(listableTools([tool('mystery', true)], [hr])).toEqual([]);
    });
  });

  describe('refusalIn', () => {
    it('allows what the workspace grants', () => {
      expect(refusalIn(createSource, hr)).toBeNull();
    });

    it('names the missing permission and the workspace', () => {
      expect(refusalIn(createSource, finance)).toBe(
        'Not allowed: create_source needs the source.manage permission, which you do not have in workspace finance.',
      );
    });

    it('keeps a paused workspace readable but not changeable', () => {
      const paused = workspace('hr', [...hr.capabilities], true);
      expect(refusalIn(searchSources, paused)).toBeNull();
      expect(refusalIn(createSource, paused)).toMatch(/paused/);
    });
  });

  describe('withWorkspaceArgument', () => {
    it('adds an optional workspace argument', () => {
      const routed = withWorkspaceArgument(createSource);
      expect(routed.inputSchema.properties).toEqual({
        workspace: expect.objectContaining({ type: 'string' }),
        id: { type: 'string' },
      });
      expect(routed.inputSchema.required ?? []).not.toContain('workspace');
    });

    it('refuses a tool that already takes a workspace argument', () => {
      expect(() =>
        withWorkspaceArgument({
          name: 'clash',
          inputSchema: { type: 'object', properties: { workspace: {} } },
        }),
      ).toThrow(/already has a "workspace" argument/);
    });
  });
});
