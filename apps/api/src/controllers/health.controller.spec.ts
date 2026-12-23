import { HealthController } from './health.controller';
import type { IamBootstrapService } from '../identity/iam-bootstrap.service';
import type { SourceFileStorageService } from '../source-file-storage.service';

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
      fileUploads: {
        enabled: false,
        mode: 'disabled',
        reason: 's3_not_configured',
      },
      service: 'Classifyre API',
    });

    ready = true;
    expect(controller.getHealth()).toMatchObject({
      status: 'ok',
      tenantReady: true,
    });
    expect(controller.ping()).toBe('pong');
  });

  it('reports fileUploads status from SourceFileStorageService', () => {
    const bootstrap = { isReady: () => true } as unknown as IamBootstrapService;
    const storage = {
      status: { enabled: true, mode: 's3', reason: null },
    } as unknown as SourceFileStorageService;
    const controller = new HealthController(bootstrap, storage);

    expect(controller.getHealth()).toMatchObject({
      status: 'ok',
      fileUploads: { enabled: true, mode: 's3', reason: null },
    });
  });
});
