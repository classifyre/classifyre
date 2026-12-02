import { BadRequestException } from '@nestjs/common';
import { McpToolExecutorService } from './mcp-tool-executor.service';

describe('McpToolExecutorService', () => {
  const createExecutor = () => {
    const sourceService = {
      createFromConfig: jest.fn(),
      updateFromConfig: jest.fn(),
      deleteSource: jest.fn(),
      source: jest.fn(),
    };
    const validationService = {
      validate: jest.fn(
        (_type: string, config: Record<string, unknown>) => config,
      ),
    };
    const customDetectorsService = {
      sanitizeSourceConfigDetectors: jest.fn().mockResolvedValue(undefined),
      create: jest.fn(),
      train: jest.fn(),
    };
    const customDetectorTests = {
      listScenarios: jest.fn(),
      createScenario: jest.fn(),
      runScenarios: jest.fn(),
      deleteScenario: jest.fn(),
    };
    const cliRunnerService = {
      testConnection: jest.fn(),
    };
    const schedulerService = {
      upsertSchedule: jest.fn().mockResolvedValue(undefined),
      removeSchedule: jest.fn().mockResolvedValue(undefined),
    };

    const executor = new McpToolExecutorService(
      sourceService as any,
      validationService as any,
      customDetectorsService as any,
      customDetectorTests as any,
      cliRunnerService as any,
      schedulerService as any,
    );

    return { executor, sourceService, schedulerService };
  };

  describe('createSource', () => {
    it('defaults to an enabled randomized nightly schedule when schedule fields are omitted', async () => {
      const { executor, sourceService, schedulerService } = createExecutor();
      const created = {
        id: 'mcp-src-1',
        name: 'MCP Source',
        type: 'CONFLUENCE',
      };
      const refreshed = {
        ...created,
        scheduleEnabled: true,
        scheduleCron: '14 0 * * *',
        scheduleTimezone: 'UTC',
      };
      sourceService.createFromConfig.mockResolvedValue(created);
      sourceService.source.mockResolvedValue(refreshed);

      const result = await executor.createSource({
        type: 'CONFLUENCE',
        name: 'MCP Source',
        config: {},
      });

      expect(schedulerService.upsertSchedule).toHaveBeenCalledWith(
        'mcp-src-1',
        expect.stringMatching(/^([0-9]|[1-5][0-9]) [01] \* \* \*$/),
        'UTC',
      );
      expect(result).toEqual(refreshed);
    });

    it('keeps the schedule disabled when scheduleEnabled is false', async () => {
      const { executor, sourceService, schedulerService } = createExecutor();
      const created = {
        id: 'mcp-src-2',
        name: 'Manual Source',
        type: 'CONFLUENCE',
        scheduleEnabled: false,
      };
      sourceService.createFromConfig.mockResolvedValue(created);
      sourceService.source.mockResolvedValue(created);

      const result = await executor.createSource({
        type: 'CONFLUENCE',
        name: 'Manual Source',
        config: {},
        scheduleEnabled: false,
      });

      expect(schedulerService.upsertSchedule).not.toHaveBeenCalled();
      expect(result).toEqual(created);
    });

    it('rejects a malformed cron expression before creating the source', async () => {
      const { executor, sourceService, schedulerService } = createExecutor();

      await expect(
        executor.createSource({
          type: 'CONFLUENCE',
          name: 'Bad Cron',
          config: {},
          scheduleEnabled: true,
          scheduleCron: 'invalid-cron',
        }),
      ).rejects.toThrow(BadRequestException);

      expect(sourceService.createFromConfig).not.toHaveBeenCalled();
      expect(schedulerService.upsertSchedule).not.toHaveBeenCalled();
    });

    it('rolls back the newly created source if scheduling fails', async () => {
      const { executor, sourceService, schedulerService } = createExecutor();
      sourceService.createFromConfig.mockResolvedValue({
        id: 'mcp-orphan',
        name: 'Orphan',
        type: 'CONFLUENCE',
      });
      schedulerService.upsertSchedule.mockRejectedValue(
        new Error('scheduler down'),
      );

      await expect(
        executor.createSource({
          type: 'CONFLUENCE',
          name: 'Orphan',
          config: {},
        }),
      ).rejects.toThrow('scheduler down');

      expect(sourceService.deleteSource).toHaveBeenCalledWith({
        id: 'mcp-orphan',
      });
    });
  });

  describe('updateSource', () => {
    it('throws BadRequestException when scheduleEnabled is true without scheduleCron', async () => {
      const { executor, sourceService, schedulerService } = createExecutor();
      sourceService.source.mockResolvedValue({
        id: 'mcp-src-1',
        name: 'Existing',
        type: 'CONFLUENCE',
      });

      await expect(
        executor.updateSource({
          id: 'mcp-src-1',
          scheduleEnabled: true,
        }),
      ).rejects.toThrow(BadRequestException);

      expect(sourceService.updateFromConfig).not.toHaveBeenCalled();
      expect(schedulerService.upsertSchedule).not.toHaveBeenCalled();
    });
  });
});
