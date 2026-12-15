import 'reflect-metadata';
import * as fs from 'fs';
import * as path from 'path';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { CAPABILITY_IDS } from '../identity/capabilities';
import { resolveRouteAccess } from '../identity/route-access';
import { MCP_CAPABILITY_GROUPS } from '../mcp-catalog';
import { NotificationEvent } from '../types/notification.types';
import {
  AUDIT_EVENT_RULES,
  DOMAIN_EVENT_CATEGORIES,
  DOMAIN_EVENTS,
  expandSelectors,
  isEventSelector,
  webhookEventsDocument,
  NOTIFICATION_EVENT_TYPES,
  selectorsMatch,
} from './domain-event-catalog';

const SRC = path.resolve(__dirname, '..');

function controllerFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return controllerFiles(full);
    if (!entry.name.endsWith('.ts') || entry.name.endsWith('.spec.ts')) {
      return [];
    }
    return fs.readFileSync(full, 'utf8').includes('@Controller(') ? [full] : [];
  });
}

/** `METHOD /path` of every REST route, with the capability it needs. */
function restRoutes(): Map<string, string | null> {
  const routes = new Map<string, string | null>();
  for (const file of controllerFiles(SRC)) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const exported = require(file) as Record<string, unknown>;
    for (const candidate of Object.values(exported)) {
      if (typeof candidate !== 'function') continue;
      const prefix = Reflect.getMetadata(PATH_METADATA, candidate) as
        | string
        | undefined;
      if (prefix === undefined) continue;
      const proto = (candidate as { prototype: Record<string, unknown> })
        .prototype;
      for (const name of Object.getOwnPropertyNames(proto)) {
        const handler = proto[name];
        if (name === 'constructor' || typeof handler !== 'function') continue;
        const verb = Reflect.getMetadata(METHOD_METADATA, handler) as
          | RequestMethod
          | undefined;
        if (verb === undefined) continue;
        const method = RequestMethod[verb];
        const route = `/${[prefix, Reflect.getMetadata(PATH_METADATA, handler)]
          .filter((part) => part && part !== '/')
          .join('/')}`;
        const access = resolveRouteAccess(
          (key, target) => Reflect.getMetadata(key, target) as never,
          handler,
          candidate,
          method,
        );
        routes.set(
          `${method} ${route}`,
          access?.kind === 'capability' ? access.capability : null,
        );
      }
    }
  }
  return routes;
}

describe('domain event catalogue', () => {
  const types = DOMAIN_EVENTS.map((event) => event.type);

  it('names every event once, as resource.action, in a known category', () => {
    expect(new Set(types).size).toBe(types.length);
    const categories = new Set(DOMAIN_EVENT_CATEGORIES.map((c) => c.id));
    for (const event of DOMAIN_EVENTS) {
      expect(event.type).toMatch(/^[a-z_]+\.[a-z_]+$/);
      expect(categories.has(event.category)).toBe(true);
      expect(CAPABILITY_IDS).toContain(event.viewCapability);
      expect(event.description.length).toBeGreaterThan(10);
    }
  });

  it('gives every category at least one event', () => {
    for (const category of DOMAIN_EVENT_CATEGORIES) {
      expect(expandSelectors([`${category.id}.*`]).length).toBeGreaterThan(0);
    }
  });

  it('maps notifications that exist to events that exist', () => {
    const notificationEvents = new Set<string>(
      Object.values(NotificationEvent),
    );
    for (const [event, type] of Object.entries(NOTIFICATION_EVENT_TYPES)) {
      expect(notificationEvents.has(event)).toBe(true);
      expect(types).toContain(type);
    }
  });

  describe('audit rules', () => {
    const routes = restRoutes();
    const tools = new Set(
      MCP_CAPABILITY_GROUPS.flatMap((group) => group.toolNames),
    );

    it('finds the controllers', () => {
      expect(routes.size).toBeGreaterThan(400);
    });

    it('point at events that exist', () => {
      for (const type of Object.values(AUDIT_EVENT_RULES)) {
        expect(types).toContain(type);
      }
    });

    it.each(Object.keys(AUDIT_EVENT_RULES).filter((op) => op.includes(' ')))(
      '%s is a route the audit trail records',
      (operation) => {
        expect(routes.has(operation)).toBe(true);
        // The interceptor records routes with a capability that is not a read.
        const capability = routes.get(operation);
        expect(capability).toBeTruthy();
        expect(capability!.endsWith('.view')).toBe(false);
      },
    );

    it.each(
      Object.keys(AUDIT_EVENT_RULES).filter(
        (op) => !op.includes(' ') && !op.includes('.'),
      ),
    )('%s is an MCP tool', (tool) => {
      expect(tools.has(tool)).toBe(true);
    });

    it('names service operations that the services record', () => {
      const sources = fs
        .readdirSync(SRC, { recursive: true, encoding: 'utf8' })
        .filter((file) => file.endsWith('.service.ts'))
        .map((file) => fs.readFileSync(path.join(SRC, file), 'utf8'))
        .join('\n');
      const serviceOps = Object.keys(AUDIT_EVENT_RULES).filter(
        (op) => !op.includes(' ') && op.includes('.'),
      );
      for (const op of serviceOps) {
        const [prefix, action] = [
          op.slice(0, op.lastIndexOf('.')),
          op.slice(op.lastIndexOf('.') + 1),
        ];
        // `data-requests.${operation}` is built from the action name.
        const literal =
          sources.includes(`'${op}'`) ||
          (sources.includes(`\`${prefix}.\${`) &&
            sources.includes(`'${action}'`));
        expect({ op, literal }).toEqual({ op, literal: true });
      }
    });
  });

  describe('selectors', () => {
    it('accepts types and categories, nothing else', () => {
      expect(isEventSelector('source.updated')).toBe(true);
      expect(isEventSelector('cases.*')).toBe(true);
      expect(isEventSelector('nothing.*')).toBe(false);
      expect(isEventSelector('source.renamed')).toBe(false);
      expect(isEventSelector('*')).toBe(false);
    });

    it('expands categories to their events', () => {
      expect(expandSelectors(['cases.*'])).toEqual(
        expect.arrayContaining([
          'case.created',
          'case.closed',
          'case.escalated',
        ]),
      );
      expect(expandSelectors(['scan.failed', 'scan.failed'])).toEqual([
        'scan.failed',
      ]);
    });

    it('matches a type by itself or by its category', () => {
      expect(selectorsMatch(['scan.failed'], 'scan.failed')).toBe(true);
      expect(selectorsMatch(['scans.*'], 'scan.completed')).toBe(true);
      expect(selectorsMatch(['sources.*'], 'scan.completed')).toBe(false);
      expect(selectorsMatch(['scans.*'], 'unknown.event')).toBe(false);
    });
  });
});

describe('the docs’ copy of the catalogue', () => {
  it('is what the catalogue says (run `bun run openapi:generate` after changing it)', () => {
    const committed: unknown = JSON.parse(
      fs.readFileSync(
        path.join(
          __dirname,
          '../../../documentation/src/_generated/webhook-events.json',
        ),
        'utf8',
      ),
    );
    expect(committed).toEqual(
      JSON.parse(JSON.stringify(webhookEventsDocument())),
    );
  });
});
