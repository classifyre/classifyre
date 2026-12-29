import {
  Controller,
  Get,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { PublicRoute } from '../identity/access.decorators';
import { IamBootstrapService } from '../identity/iam-bootstrap.service';
import { NamespaceRegistryService } from '../registry/namespace-registry.service';

@PublicRoute()
@Controller()
@ApiTags('Health')
export class HealthController {
  constructor(
    private readonly iamBootstrap: IamBootstrapService,
    @Optional()
    private readonly registry?: NamespaceRegistryService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Health check',
    description: 'Check if the API is running and healthy',
  })
  @ApiResponse({
    status: 200,
    description: 'API is healthy',
    schema: {
      type: 'object',
      properties: {
        status: { type: 'string', example: 'ok' },
        tenantReady: { type: 'boolean', example: true },
        timestamp: { type: 'string', example: '2026-01-31T10:00:00.000Z' },
        service: { type: 'string', example: 'Classifyre API' },
        version: { type: 'string', example: '1.0.0' },
      },
    },
  })
  getHealth() {
    return {
      status: 'ok',
      tenantReady: this.iamBootstrap.isReady(),
      timestamp: new Date().toISOString(),
      service: 'Classifyre API',
      version: '1.0.0',
    };
  }

  @Get('ping')
  @ApiOperation({
    summary: 'Ping endpoint',
    description: 'Simple liveness ping to check API responsiveness',
  })
  @ApiResponse({
    status: 200,
    description: 'Pong response',
    schema: {
      type: 'string',
      example: 'pong',
    },
  })
  ping(): string {
    return 'pong';
  }

  @Get('health/ready')
  @ApiOperation({
    summary: 'Readiness probe',
    description:
      'Verifies the control database is reachable within a short timeout',
  })
  @ApiResponse({ status: 200, description: 'API is ready to serve traffic' })
  @ApiResponse({
    status: 503,
    description: 'Control database is unreachable',
  })
  async ready() {
    if (this.registry) {
      const ok = await this.registry.pingDatabase(2000);
      if (!ok) {
        throw new ServiceUnavailableException({
          status: 'error',
          database: 'unreachable',
        });
      }
    }
    return {
      status: 'ok',
      database: 'ok',
      timestamp: new Date().toISOString(),
    };
  }
}
