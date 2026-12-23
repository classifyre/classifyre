import { Controller, Get, Optional } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { PublicRoute } from '../identity/access.decorators';
import { IamBootstrapService } from '../identity/iam-bootstrap.service';
import { SourceFileStorageService } from '../source-file-storage.service';

@PublicRoute()
@Controller()
@ApiTags('Health')
export class HealthController {
  constructor(
    private readonly iamBootstrap: IamBootstrapService,
    @Optional()
    private readonly sourceFileStorage?: SourceFileStorageService,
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
        fileUploads: {
          type: 'object',
          properties: {
            enabled: { type: 'boolean', example: true },
            mode: { type: 'string', enum: ['s3', 'local', 'disabled'] },
            reason: {
              type: 'string',
              nullable: true,
              enum: ['s3_not_configured', 'local_dir_unwritable', null],
            },
          },
        },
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
      fileUploads: this.sourceFileStorage?.status ?? {
        enabled: false,
        mode: 'disabled',
        reason: 's3_not_configured',
      },
      timestamp: new Date().toISOString(),
      service: 'Classifyre API',
      version: '1.0.0',
    };
  }

  @Get('ping')
  @ApiOperation({
    summary: 'Ping endpoint',
    description: 'Simple ping to check API responsiveness',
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
}
