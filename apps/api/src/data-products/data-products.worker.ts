import { Injectable, Logger } from '@nestjs/common';
import { PgBossService } from '../scheduler/pg-boss.service';
import { DataProductsService } from './data-products.service';

export const DATA_PRODUCTS_TICK_QUEUE = 'data-products-sunset-tick';
const TICK_CRON = '7 * * * *';

/**
 * End dates of Data Products, for one namespace (design 2026-12-19): every
 * hour, products past their end date retire, and readers and teams hear a
 * week before something ends. External ports are checked against the
 * catalog and lineage graph too, and what is unhealthy is looked at again.
 */
@Injectable()
export class DataProductsWorker {
  private readonly logger = new Logger(DataProductsWorker.name);

  constructor(
    private readonly pgBoss: PgBossService,
    private readonly products: DataProductsService,
  ) {}

  async registerForNamespace(): Promise<void> {
    const boss = await this.pgBoss.getBossAsync();
    await boss.createQueue(DATA_PRODUCTS_TICK_QUEUE);
    await this.pgBoss.work(
      DATA_PRODUCTS_TICK_QUEUE,
      { localConcurrency: 1 },
      () => this.tick(),
    );
    await boss.schedule(DATA_PRODUCTS_TICK_QUEUE, TICK_CRON, {}, { tz: 'UTC' });
  }

  async tick(now: Date = new Date()): Promise<void> {
    // Lineage written by another source's scan or by hand: once an hour.
    await this.products.refreshExternalPorts().catch((error: unknown) => {
      this.logger.warn(`External Data Products: ${String(error)}`);
    });
    await this.products.fillWaitingPorts().catch((error: unknown) => {
      this.logger.warn(`Data Products of workflows: ${String(error)}`);
    });
    await this.products.recheckUnhealthy().catch((error: unknown) => {
      this.logger.warn(`Health of Data Products: ${String(error)}`);
    });
    const done = await this.products.sunsetTick(now).catch((error: unknown) => {
      this.logger.warn(`Data Product end dates: ${String(error)}`);
      return null;
    });
    if (done && (done.retired || done.reminded || done.consentsReminded)) {
      this.logger.log(
        `Data Product end dates: ${done.retired} retired, ${done.reminded} reminded, ${done.consentsReminded} approvals ending`,
      );
    }
  }
}
