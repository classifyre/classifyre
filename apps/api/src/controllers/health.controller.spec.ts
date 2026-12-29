import { ServiceUnavailableException } from '@nestjs/common';
import { HealthController } from './health.controller';
import type { IamBootstrapService } from '../identity/iam-bootstrap.service';
import type { NamespaceRegistryService } from '../registry/namespace-registry.service';

describe('HealthController', () => {
  it('reports tenantReady from IamBootstrapService', () => {
    let ready = false;
    const bootstrap = {
      isReady: () => ready,
    } as unknown as IamBootstrapService;
    const controller = new HealthController(bootstrap);

    expect(controller.getHealth()).toMatchObject({
      status: 'ok',
      tenantReady: false,
      service: 'Classifyre API',
    });

    ready = true;
    expect(controller.getHealth()).toMatchObject({
      status: 'ok',
      tenantReady: true,
    });
    expect(controller.ping()).toBe('pong');
  });

  it('checks control database connectivity on /health/ready', async () => {
    const bootstrap = {
      isReady: () => true,
    } as unknown as IamBootstrapService;
    const healthyRegistry = {
      pingDatabase: () => Promise.resolve(true),
    } as unknown as NamespaceRegistryService;
    const healthyController = new HealthController(bootstrap, healthyRegistry);
    await expect(healthyController.ready()).resolves.toMatchObject({
      status: 'ok',
      database: 'ok',
    });

    const brokenRegistry = {
      pingDatabase: () => Promise.resolve(false),
    } as unknown as NamespaceRegistryService;
    const brokenController = new HealthController(bootstrap, brokenRegistry);
    await expect(brokenController.ready()).rejects.toThrow(
      ServiceUnavailableException,
    );
  });
});
