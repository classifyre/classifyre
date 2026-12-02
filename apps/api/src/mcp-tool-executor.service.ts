import { Injectable, NotFoundException } from '@nestjs/common';
import { CliRunnerService } from './cli-runner/cli-runner.service';
import { CustomDetectorsService } from './custom-detectors.service';
import type { CreateCustomDetectorDto } from './dto/create-custom-detector.dto';
import { CustomDetectorTestsService } from './custom-detector-tests.service';
import { SchedulerService } from './scheduler/scheduler.service';
import {
  createScheduledSource,
  DEFAULT_SCHEDULE_TIMEZONE,
  requireEnabledCron,
  type ScheduleInput,
} from './scheduler/schedule-input';
import { SourceService } from './source.service';
import { ValidationService } from './validation.service';

type JsonRecord = Record<string, unknown>;

export type CreateSourceArgs = ScheduleInput & {
  type: string;
  name?: string;
  config: JsonRecord;
};

export type UpdateSourceArgs = ScheduleInput & {
  id: string;
  type?: string;
  name?: string;
  config?: JsonRecord;
};

export type CreateCustomDetectorArgs = CreateCustomDetectorDto;

export type TrainCustomDetectorArgs = {
  id: string;
  sourceId?: string;
};

@Injectable()
export class McpToolExecutorService {
  constructor(
    private readonly sourceService: SourceService,
    private readonly validationService: ValidationService,
    private readonly customDetectorsService: CustomDetectorsService,
    private readonly customDetectorTests: CustomDetectorTestsService,
    private readonly cliRunnerService: CliRunnerService,
    private readonly schedulerService: SchedulerService,
  ) {}

  async createSource(args: CreateSourceArgs) {
    const normalizedConfig = await this.prepareSourceConfig(
      args.type,
      args.config,
    );
    return createScheduledSource(
      {
        createSource: () =>
          this.sourceService.createFromConfig({
            type: args.type,
            name: args.name,
            config: normalizedConfig,
          }),
        deleteSource: (id) => this.sourceService.deleteSource({ id }),
        fetchSource: (id) => this.requireSource(id),
        upsertSchedule: (id, cron, tz) =>
          this.schedulerService.upsertSchedule(id, cron, tz),
      },
      args,
    );
  }

  async updateSource(args: UpdateSourceArgs) {
    const source = await this.requireSource(args.id);
    let normalizedConfig: JsonRecord | undefined;

    if (args.config) {
      normalizedConfig = await this.prepareSourceConfig(
        args.type ?? String(source.type),
        args.config,
      );
    }

    const enabledCron =
      args.scheduleEnabled === true
        ? requireEnabledCron(args.scheduleCron)
        : undefined;

    const updated = await this.sourceService.updateFromConfig(args.id, {
      type: args.type,
      name: args.name,
      config: normalizedConfig,
    });

    if (args.scheduleEnabled !== undefined) {
      if (enabledCron) {
        await this.schedulerService.upsertSchedule(
          args.id,
          enabledCron,
          args.scheduleTimezone ?? DEFAULT_SCHEDULE_TIMEZONE,
        );
      } else if (args.scheduleEnabled === false) {
        await this.schedulerService.removeSchedule(args.id);
      }

      return this.requireSource(args.id);
    }

    return updated;
  }

  async testSourceConnection(id: string) {
    return this.cliRunnerService.testConnection(id);
  }

  async createCustomDetector(args: CreateCustomDetectorArgs) {
    return this.customDetectorsService.create(args);
  }

  async trainCustomDetector(args: TrainCustomDetectorArgs) {
    return this.customDetectorsService.train(args.id, {
      sourceId: args.sourceId,
    });
  }

  async listDetectorTestScenarios(detectorId: string) {
    return this.customDetectorTests.listScenarios(detectorId);
  }

  async createDetectorTestScenario(args: {
    detectorId: string;
    name: string;
    description?: string;
    inputText?: string;
    inputAsset?: Record<string, unknown>;
    expectedOutcome: Record<string, unknown>;
  }) {
    return this.customDetectorTests.createScenario(args.detectorId, args);
  }

  async runDetectorTests(args: {
    detectorId: string;
    triggeredBy?: string;
    scenarioIds?: string[];
  }) {
    return this.customDetectorTests.runScenarios(
      args.detectorId,
      (args.triggeredBy as any) || 'ASSISTANT',
      args.scenarioIds,
    );
  }

  async deleteDetectorTestScenario(detectorId: string, scenarioId: string) {
    await this.customDetectorTests.deleteScenario(detectorId, scenarioId);
    return { deleted: true, scenarioId };
  }

  private async prepareSourceConfig(
    type: string,
    config: JsonRecord,
  ): Promise<JsonRecord> {
    const normalized = this.validationService.validate(type, config);
    const normalizedRecord =
      normalized && typeof normalized === 'object' ? normalized : {};
    await this.customDetectorsService.sanitizeSourceConfigDetectors(
      normalizedRecord,
    );

    return normalizedRecord;
  }

  private async requireSource(id: string) {
    const source = await this.sourceService.source({ id });
    if (!source) {
      throw new NotFoundException(`Source with ID ${id} not found`);
    }

    return source;
  }
}
