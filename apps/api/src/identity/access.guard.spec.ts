import 'reflect-metadata';
import { Controller, Get, Post, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ReadsOnly } from '../reads-only.decorator';
import { InternalOnly } from '../internal-only.decorator';
import {
  AccessArea,
  PublicRoute,
  Requires,
  SignedInOnly,
  VisitorsMayRead,
} from './access.decorators';
import { AccessGuard, CapabilityRequiredException } from './access.guard';
import type { AccessPolicy } from './access-policy';
import type { Actor } from './actor';
import type { ActorContextService } from './actor-context.service';
import type { Capability } from './capabilities';

@AccessArea({ view: 'source.view', change: 'source.manage' })
@Controller('sources')
class SampleController {
  @Get()
  list() {}

  @Post()
  create() {}

  @ReadsOnly()
  @Post('search')
  search() {}

  @Requires('source.run')
  @Post(':id/run')
  run() {}

  @InternalOnly()
  @Post(':id/assets')
  ingest() {}

  @SignedInOnly()
  @Get('sql')
  sql() {}
}

@Controller()
class UndeclaredController {
  @Get('anything')
  anything() {}
}

@AccessArea({ view: 'data_product.view', change: 'data_product.publish' })
@SignedInOnly()
@Controller('closed')
class SignedInController {
  @VisitorsMayRead()
  @Get()
  opened() {}

  @Get('beside')
  beside() {}
}

@PublicRoute()
@Controller()
class OpenController {
  @Get('ping')
  ping() {}
}

function contextFor(
  controller: new () => object,
  handler: string,
  method: string,
  headers: Record<string, unknown> = {},
) {
  const request: Record<string, unknown> = { method, headers };
  const context = {
    getType: () => 'http',
    getHandler: () =>
      (controller.prototype as Record<string, unknown>)[handler],
    getClass: () => controller,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  return { context, request };
}

describe('AccessGuard', () => {
  let checked: Capability[];
  let allow: boolean;
  let current: Actor | undefined;

  const policy: AccessPolicy = {
    check: (_actor, capability) => {
      checked.push(capability);
      return { allow };
    },
    capabilities: () => new Set(),
  };
  const actors = {
    set: (actor: Actor) => {
      current = actor;
    },
    workspaceId: () => 'ws-1',
  } as unknown as ActorContextService;
  const internalKey = {
    isInternalRequest: (headers?: Record<string, unknown>) =>
      headers?.['x-internal'] === 'yes',
  };
  const person: Actor = {
    id: 'user:u1',
    ref: 'user:u1',
    displayName: 'Jordan Reyes',
    kind: 'person',
    via: 'oidc',
  };
  const identity = {
    config: { appOrigin: null },
    authenticate: () =>
      Promise.resolve({ actor: person, via: 'bearer', grants: [] }),
    tenantCapabilities: () => new Set(),
  };
  const guard = new AccessGuard(
    new Reflector(),
    actors,
    internalKey as never,
    policy,
    identity as never,
  );

  beforeEach(() => {
    checked = [];
    allow = true;
    current = undefined;
  });

  it.each([
    ['list', 'GET', 'source.view'],
    ['create', 'POST', 'source.manage'],
    ['search', 'POST', 'source.view'],
    ['run', 'POST', 'source.run'],
  ])(
    'asks the policy for the capability of %s',
    async (handler, method, capability) => {
      const { context } = contextFor(SampleController, handler, method);
      await expect(guard.canActivate(context)).resolves.toBe(true);
      expect(checked).toEqual([capability]);
    },
  );

  it('refuses with the missing capability when the policy denies', async () => {
    allow = false;
    const { context } = contextFor(SampleController, 'create', 'POST');
    await expect(guard.canActivate(context)).rejects.toThrow(
      CapabilityRequiredException,
    );
  });

  it('leaves internal routes to the internal key guard', async () => {
    allow = false;
    const { context } = contextFor(SampleController, 'ingest', 'POST');
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(checked).toEqual([]);
  });

  it('lets public routes through without a check', async () => {
    allow = false;
    const { context } = contextFor(OpenController, 'ping', 'GET');
    await expect(guard.canActivate(context)).resolves.toBe(true);
  });

  it('refuses a route that declares nothing', async () => {
    const { context } = contextFor(UndeclaredController, 'anything', 'GET');
    await expect(guard.canActivate(context)).rejects.toThrow(
      CapabilityRequiredException,
    );
  });

  it('takes the actor from the token, never from X-Actor-Name', async () => {
    const { context, request } = contextFor(SampleController, 'list', 'GET', {
      'x-actor-name': 'Someone Else',
    });
    await guard.canActivate(context);
    expect(current).toBe(person);
    expect(request.classifyreActor).toBe(person);
  });

  it('marks internal-key callers as the system actor', async () => {
    const { context } = contextFor(SampleController, 'list', 'GET', {
      'x-internal': 'yes',
    });
    await guard.canActivate(context);
    expect(current).toMatchObject({ kind: 'system', via: 'internal-key' });
  });
});

describe('AccessGuard on signed-in writes', () => {
  const APP = 'https://classifyre.example';
  const actor: Actor = {
    id: 'user:u1',
    ref: 'user:u1',
    displayName: 'Ada Kowalczyk',
    kind: 'person',
    via: 'oidc',
  };
  let via: 'bearer' | 'cookie';
  let allow: boolean;

  const identity = {
    config: { appOrigin: APP },
    authenticate: () => Promise.resolve({ actor, via, grants: [] }),
    tenantCapabilities: () => new Set(),
  };
  const guard = new AccessGuard(
    new Reflector(),
    {
      set: () => undefined,
      workspaceId: () => 'ws-1',
    } as unknown as ActorContextService,
    { isInternalRequest: () => false } as never,
    { check: () => ({ allow }), capabilities: () => new Set() },
    identity as never,
  );

  beforeEach(() => {
    via = 'cookie';
    allow = true;
  });

  it('refuses a cookie write from another origin (CSRF)', async () => {
    const { context } = contextFor(SampleController, 'create', 'POST', {
      origin: 'https://evil.example',
    });
    await expect(guard.canActivate(context)).rejects.toMatchObject({
      response: { code: 'CROSS_ORIGIN' },
    });
  });

  it('accepts a cookie write from the app, a cookie read from anywhere, and a bearer write', async () => {
    const same = contextFor(SampleController, 'create', 'POST', {
      origin: APP,
    });
    await expect(guard.canActivate(same.context)).resolves.toBe(true);
    const read = contextFor(SampleController, 'list', 'GET', {
      origin: 'https://evil.example',
    });
    await expect(guard.canActivate(read.context)).resolves.toBe(true);
    via = 'bearer';
    const bearer = contextFor(SampleController, 'create', 'POST');
    await expect(guard.canActivate(bearer.context)).resolves.toBe(true);
  });

  it('records the signed-in person as author, whatever the body claims', async () => {
    const { context, request } = contextFor(
      SampleController,
      'create',
      'POST',
      {
        origin: APP,
      },
    );
    request.body = { title: 'x', createdBy: 'Someone Else', author: 'user:u2' };
    await guard.canActivate(context);
    expect(request.body).toEqual({
      title: 'x',
      createdBy: 'user:u1',
      author: 'user:u1',
    });
  });

  it('asks a visitor to sign in instead of refusing them a capability', async () => {
    allow = false;
    const visitorIdentity = {
      ...identity,
      authenticate: () =>
        Promise.resolve({
          actor: { ...actor, ref: undefined, kind: 'visitor' },
          via: 'cookie',
          grants: [],
          visitor: true,
        }),
    };
    const visitorGuard = new AccessGuard(
      new Reflector(),
      {
        set: () => undefined,
        workspaceId: () => 'ws-1',
      } as unknown as ActorContextService,
      { isInternalRequest: () => false } as never,
      { check: () => ({ allow }), capabilities: () => new Set() },
      visitorIdentity as never,
    );
    const { context } = contextFor(SampleController, 'create', 'POST');
    await expect(visitorGuard.canActivate(context)).rejects.toMatchObject({
      response: { statusCode: 401, code: 'SIGN_IN_REQUIRED' },
    });
  });

  it('asks a visitor to sign in on signed-in-only routes, even where they may read', async () => {
    allow = true;
    const visitorGuard = new AccessGuard(
      new Reflector(),
      {
        set: () => undefined,
        workspaceId: () => 'ws-1',
      } as unknown as ActorContextService,
      { isInternalRequest: () => false } as never,
      { check: () => ({ allow }), capabilities: () => new Set() },
      {
        ...identity,
        authenticate: () =>
          Promise.resolve({
            actor: { ...actor, ref: undefined, kind: 'visitor' },
            via: 'cookie',
            grants: [],
            visitor: true,
          }),
      } as never,
    );
    const { context } = contextFor(SampleController, 'sql', 'GET');
    await expect(visitorGuard.canActivate(context)).rejects.toMatchObject({
      response: { statusCode: 401, code: 'SIGN_IN_REQUIRED' },
    });
    // A signed-in person passes on the same route.
    const signedIn = contextFor(SampleController, 'sql', 'GET');
    await expect(guard.canActivate(signedIn.context)).resolves.toBe(true);
  });

  it('lets a visitor read the one route opened in a signed-in-only controller, with its capability', async () => {
    allow = true;
    const visitorGuard = new AccessGuard(
      new Reflector(),
      {
        set: () => undefined,
        workspaceId: () => 'ws-1',
      } as unknown as ActorContextService,
      { isInternalRequest: () => false } as never,
      { check: () => ({ allow }), capabilities: () => new Set() },
      {
        ...identity,
        authenticate: () =>
          Promise.resolve({
            actor: { ...actor, ref: undefined, kind: 'visitor' },
            via: 'cookie',
            grants: [],
            visitor: true,
          }),
      } as never,
    );
    const opened = contextFor(SignedInController, 'opened', 'GET');
    await expect(visitorGuard.canActivate(opened.context)).resolves.toBe(true);
    const beside = contextFor(SignedInController, 'beside', 'GET');
    await expect(
      visitorGuard.canActivate(beside.context),
    ).rejects.toMatchObject({
      response: { statusCode: 401, code: 'SIGN_IN_REQUIRED' },
    });
    // A workspace that is not public gives a visitor no capability.
    allow = false;
    await expect(
      visitorGuard.canActivate(opened.context),
    ).rejects.toMatchObject({
      response: { statusCode: 401, code: 'SIGN_IN_REQUIRED' },
    });
  });

  it('checks the route capability in the workspace', async () => {
    allow = false;
    const { context } = contextFor(SampleController, 'create', 'POST', {
      origin: APP,
    });
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      CapabilityRequiredException,
    );
  });
});
