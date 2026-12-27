import { DataProductsController } from './data-products.controller';
import type { DataProductsService } from './data-products.service';
import type { Principal } from '../identity/identity.service';

describe('DataProductsController', () => {
  const principal = {
    kind: 'person',
    ref: 'user:alice',
  } as unknown as Principal;

  function setup() {
    const service = {
      currentPrincipal: jest.fn(() => principal),
      list: jest.fn().mockResolvedValue([]),
      options: jest.fn().mockResolvedValue({ canPublish: true }),
      usesOf: jest.fn().mockResolvedValue([]),
      getByOutputPortAssetId: jest
        .fn()
        .mockResolvedValue({ product: { id: 'dp-1' }, portId: 'port-1' }),
      previewPort: jest.fn().mockResolvedValue({ canPublish: true }),
      importOdps: jest.fn().mockResolvedValue({ dryRun: true, applied: false }),
      create: jest.fn().mockResolvedValue({ id: 'dp-1' }),
      get: jest.fn().mockResolvedValue({ id: 'dp-1' }),
      update: jest.fn().mockResolvedValue({ id: 'dp-1' }),
      createDomain: jest
        .fn()
        .mockResolvedValue({ id: 'dom-1', key: 'sales', term: 'Sales' }),
      addOutputPort: jest.fn().mockResolvedValue({ id: 'dp-1' }),
      updateOutputPort: jest.fn().mockResolvedValue({ id: 'dp-1' }),
      removeOutputPort: jest.fn().mockResolvedValue({ id: 'dp-1' }),
      publishVersion: jest.fn().mockResolvedValue({ id: 'dp-1' }),
      nextVersion: jest.fn().mockResolvedValue({ version: '1.1.0' }),
      makeMainVersion: jest.fn().mockResolvedValue({ id: 'dp-1' }),
      serveVersion: jest.fn().mockResolvedValue({ id: 'dp-1' }),
      retireVersion: jest.fn().mockResolvedValue({ id: 'dp-1' }),
      transitionLifecycle: jest.fn().mockResolvedValue({ id: 'dp-1' }),
      addGrant: jest.fn().mockResolvedValue([]),
      removeGrant: jest.fn().mockResolvedValue([]),
      requestAccess: jest.fn().mockResolvedValue({ id: 'req-1' }),
      decideAccessRequest: jest.fn().mockResolvedValue({ id: 'dp-1' }),
      blockInput: jest.fn().mockResolvedValue([]),
      unblockInput: jest.fn().mockResolvedValue([]),
    };
    const files = {
      odps: jest.fn().mockResolvedValue({ yaml: 'apiVersion: v1.0.0' }),
    };
    const controller = new DataProductsController(
      service as unknown as DataProductsService,
      {} as never,
      files as never,
    );
    return { controller, service, files };
  }

  it('delegates storefront, lookup, preview, and ODPS endpoints', async () => {
    const { controller, service, files } = setup();

    await controller.list(
      'sales',
      'certified',
      'healthy',
      'active',
      'term-1',
      'rev',
      'true',
    );
    expect(service.list).toHaveBeenCalledWith({
      domain: 'sales',
      badge: 'certified',
      health: 'healthy',
      lifecycle: 'active',
      glossaryTermId: 'term-1',
      q: 'rev',
      mine: true,
    });

    await controller.options();
    expect(service.options).toHaveBeenCalledTimes(1);

    await controller.uses('asset', 'asset-1');
    expect(service.usesOf).toHaveBeenCalledWith('asset', 'asset-1');

    const byAsset = await controller.byPortAsset('asset-port-1');
    expect(service.getByOutputPortAssetId).toHaveBeenCalledWith('asset-port-1');
    expect(byAsset).toEqual({ id: 'dp-1' });

    await controller.previewPort({ sqlDefinition: 'SELECT 1' });
    expect(service.previewPort).toHaveBeenCalledWith({
      sqlDefinition: 'SELECT 1',
    });

    await controller.importOdps({
      yaml: 'apiVersion: v1.0.0',
      owningGroupId: 'grp-1',
      dryRun: true,
    });
    expect(service.importOdps).toHaveBeenCalledWith(principal, {
      yaml: 'apiVersion: v1.0.0',
      owningGroupId: 'grp-1',
      dryRun: true,
    });

    await controller.exportOdps('dp-1');
    expect(files.odps).toHaveBeenCalledWith('dp-1');
  });

  it('delegates CRUD, output ports, versions, lifecycle, grants, requests, and blocks', async () => {
    const { controller, service } = setup();

    await controller.create({
      name: 'Commercial',
      domainIds: ['dom-1'],
      owningGroupId: 'grp-1',
    });
    expect(service.create).toHaveBeenCalledWith(principal, {
      name: 'Commercial',
      domainIds: ['dom-1'],
      owningGroupId: 'grp-1',
    });

    await controller.get('dp-1');
    expect(service.get).toHaveBeenCalledWith('dp-1');

    await controller.update('dp-1', { description: 'Updated' });
    expect(service.update).toHaveBeenCalledWith('dp-1', {
      description: 'Updated',
    });

    await controller.createDomain({ name: 'Sales' });
    expect(service.createDomain).toHaveBeenCalledWith('Sales');

    await controller.addOutputPort('dp-1', {
      portName: 'orders',
      sqlDefinition: 'SELECT 1',
    });
    expect(service.addOutputPort).toHaveBeenCalledWith(principal, 'dp-1', {
      portName: 'orders',
      sqlDefinition: 'SELECT 1',
    });

    await controller.updateOutputPort('dp-1', 'port-1', {
      displayName: 'Orders v2',
    });
    expect(service.updateOutputPort).toHaveBeenCalledWith('dp-1', 'port-1', {
      displayName: 'Orders v2',
    });

    await controller.removeOutputPort('dp-1', 'port-1', {
      metrics: 'drop_broken',
    });
    expect(service.removeOutputPort).toHaveBeenCalledWith(
      'dp-1',
      'port-1',
      'drop_broken',
    );

    await controller.publishVersion('dp-1', { bump: 'minor' });
    expect(service.publishVersion).toHaveBeenCalledWith(principal, 'dp-1', {
      bump: 'minor',
    });

    await controller.nextVersion('dp-1');
    expect(service.nextVersion).toHaveBeenCalledWith('dp-1');
    await controller.makeMainVersion('dp-1', 'v-1', { previous: 'keep' });
    expect(service.makeMainVersion).toHaveBeenCalledWith(
      principal,
      'dp-1',
      'v-1',
      { previous: 'keep' },
    );
    await controller.serveVersion('dp-1', 'v-1');
    expect(service.serveVersion).toHaveBeenCalledWith(principal, 'dp-1', 'v-1');
    await controller.retireVersion('dp-1', 'v-1');
    expect(service.retireVersion).toHaveBeenCalledWith('dp-1', 'v-1');

    await controller.transitionLifecycle('dp-1', { badge: 'certified' });
    expect(service.transitionLifecycle).toHaveBeenCalledWith('dp-1', {
      badge: 'certified',
    });

    await controller.addGrant('dp-1', { groupId: 'grp-2' });
    expect(service.addGrant).toHaveBeenCalledWith(principal, 'dp-1', {
      groupId: 'grp-2',
    });

    await controller.removeGrant('dp-1', 'grant-1');
    expect(service.removeGrant).toHaveBeenCalledWith(
      principal,
      'dp-1',
      'grant-1',
    );

    await controller.requestAccess('dp-1', {
      groupId: 'grp-2',
      reason: 'Analytics',
    });
    expect(service.requestAccess).toHaveBeenCalledWith('dp-1', {
      groupId: 'grp-2',
      reason: 'Analytics',
    });

    await controller.decideAccessRequest('dp-1', 'req-1', {
      decision: 'approve',
    });
    expect(service.decideAccessRequest).toHaveBeenCalledWith(
      principal,
      'dp-1',
      'req-1',
      { decision: 'approve' },
    );

    await controller.blockInput('dp-1', {
      scopeType: 'asset',
      scopeId: 'asset-1',
      reason: 'PII incident',
    });
    expect(service.blockInput).toHaveBeenCalledWith('dp-1', {
      scopeType: 'asset',
      scopeId: 'asset-1',
      reason: 'PII incident',
    });

    await controller.unblockInput('dp-1', 'ip-1');
    expect(service.unblockInput).toHaveBeenCalledWith('dp-1', 'ip-1');
  });
});
