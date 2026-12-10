import { Injectable, Logger } from '@nestjs/common';
import type { Job } from 'pg-boss';
import { PgBossService } from '../scheduler/pg-boss.service';
import { AGENTS_EXECUTE_QUEUE } from './agents.constants';
import type { AgentExecuteJobPayload } from './agent-trigger.consumer';
import { AgentExecutorService } from './agent-executor.service';

/**
 * Per-namespace worker consuming AGENTS_EXECUTE_QUEUE jobs enqueued by
 * AgentTriggerConsumer when workspace domain events match active agents.
 */
@Injectable()
export class AgentsWorker {
  private readonly logger = new Logger(AgentsWorker.name);

  constructor(
    private readonly pgBoss: PgBossService,
    private readonly executor: AgentExecutorService,
  ) {}

  async registerForNamespace(): Promise<void> {
    const boss = await this.pgBoss.getBossAsync();
    await boss.createQueue(AGENTS_EXECUTE_QUEUE);
    await this.pgBoss.work(
      AGENTS_EXECUTE_QUEUE,
      { localConcurrency: 2 },
      (jobs) => this.handle(jobs as Job[]),
    );
    this.logger.log(`Registered worker for queue ${AGENTS_EXECUTE_QUEUE}`);
  }

  private async handle(jobs: Job[]): Promise<void> {
    for (const job of jobs) {
      const payload = job.data as AgentExecuteJobPayload | undefined;
      if (!payload?.agentId || !payload?.event) continue;
      await this.executor.execute(payload.agentId, payload.event);
    }
  }
}
