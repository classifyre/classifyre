import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { PgBossService } from '../scheduler/pg-boss.service';
import { WorkflowRunsService } from './workflow-runs.service';

export const WORKFLOWS_TICK_QUEUE = 'workflows-tick';

/**
 * Every minute: due schedules, and runs nobody watches any more. Only in
 * workspaces that have a workflow: an installation can hold many that have
 * none, and each tick takes a database connection.
 */
@Injectable()
export class WorkflowsWorker {
  private readonly logger = new Logger(WorkflowsWorker.name);

  constructor(
    private readonly pgBoss: PgBossService,
    private readonly runs: WorkflowRunsService,
    private readonly prisma: PrismaService,
  ) {}

  async registerForNamespace(): Promise<void> {
    const boss = await this.pgBoss.getBossAsync();
    await boss.createQueue(WORKFLOWS_TICK_QUEUE);
    await this.pgBoss.work(WORKFLOWS_TICK_QUEUE, { localConcurrency: 1 }, () =>
      this.tick(),
    );
    if (await this.hasWorkflows()) await this.startTicking();
    else await boss.unschedule(WORKFLOWS_TICK_QUEUE);
  }

  /** Called when a workflow is made; the schedule is kept in the database. */
  async startTicking(): Promise<void> {
    const boss = await this.pgBoss.getBossAsync();
    await boss.createQueue(WORKFLOWS_TICK_QUEUE);
    await boss.schedule(WORKFLOWS_TICK_QUEUE, '* * * * *', {}, { tz: 'UTC' });
  }

  private async tick(): Promise<void> {
    try {
      await this.runs.tick();
    } catch (error) {
      this.logger.warn(`Workflows: ${String(error)}`);
    }
  }

  private async hasWorkflows(): Promise<boolean> {
    return (
      (await this.prisma.workflow.findFirst({ select: { id: true } })) !== null
    );
  }
}
