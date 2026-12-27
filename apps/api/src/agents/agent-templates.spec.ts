import {
  AGENT_ACTION_GROUPS,
  AGENT_TEMPLATES,
  resolveAllowedToolNames,
  sanitizeToolGroups,
} from './agent-templates';
import { AGENT_HARD_BLOCKED_TOOLS } from './agents.constants';

describe('agent-templates', () => {
  describe('sanitizeToolGroups', () => {
    it('keeps valid group:read and group:write tokens and drops invalid or unknown ones', () => {
      expect(
        sanitizeToolGroups([
          'access_requests:write',
          'assets_governance:read',
          'assets_governance:read', // duplicate
          'unknown_group:read',
          'access_requests:admin',
          'invalid',
          'sources_scans:write',
        ]),
      ).toEqual([
        'access_requests:write',
        'assets_governance:read',
        'sources_scans:write',
      ]);
    });

    it('drops :write on read-only groups', () => {
      const readOnlyGroup = AGENT_ACTION_GROUPS.find(
        (g) => g.writeTools.length === 0,
      );
      if (readOnlyGroup) {
        expect(sanitizeToolGroups([`${readOnlyGroup.id}:write`])).toEqual([]);
      }
    });
  });

  describe('resolveAllowedToolNames', () => {
    it('returns only read tools for :read and both read+write tools for :write', () => {
      const readOnly = resolveAllowedToolNames(['access_requests:read'], []);
      expect(readOnly.has('list_access_requests')).toBe(true);
      expect(readOnly.has('approve_access_request')).toBe(false);

      const readWrite = resolveAllowedToolNames(['access_requests:write'], []);
      expect(readWrite.has('list_access_requests')).toBe(true);
      expect(readWrite.has('approve_access_request')).toBe(true);
      expect(readWrite.has('deny_access_request')).toBe(true);
    });

    it('merges extraToolNames with group tools', () => {
      const merged = resolveAllowedToolNames(
        ['access_requests:read'],
        ['get_source'],
      );
      expect(merged.has('list_access_requests')).toBe(true);
      expect(merged.has('get_source')).toBe(true);
      expect(merged.has('approve_access_request')).toBe(false);
    });

    it('never exposes hard-blocked tools even if passed in extraToolNames', () => {
      const blocked = [...AGENT_HARD_BLOCKED_TOOLS];
      expect(blocked.length).toBeGreaterThan(0);
      const allowed = resolveAllowedToolNames(
        ['access_requests:write'],
        [...blocked, 'get_source'],
      );
      for (const tool of blocked) {
        expect(allowed.has(tool)).toBe(false);
      }
      expect(allowed.has('get_source')).toBe(true);
    });

    it('lets the metric suggester propose metrics and change nothing else', () => {
      const template = AGENT_TEMPLATES.find(
        (one) => one.id === 'metric-suggester',
      )!;
      const tools = resolveAllowedToolNames(template.defaultToolGroups, []);
      const writes = new Set(AGENT_ACTION_GROUPS.flatMap((g) => g.writeTools));
      expect([...tools].filter((name) => writes.has(name))).toEqual([
        'propose_metrics',
      ]);
      expect([...tools]).toEqual(
        expect.arrayContaining(['list_metrics', 'query_metrics']),
      );
    });

    it('ensures every starter template references valid action groups', () => {
      expect(AGENT_TEMPLATES.length).toBeGreaterThanOrEqual(5);
      for (const tpl of AGENT_TEMPLATES) {
        expect(sanitizeToolGroups(tpl.defaultToolGroups)).toEqual(
          tpl.defaultToolGroups,
        );
      }
    });
  });
});
