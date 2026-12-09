import { Global, Module } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { DomainEventConsumerRegistry } from './domain-event-consumer';
import { DomainEventsService } from './domain-events.service';
import { DomainEventsWorker } from './domain-events.worker';

/**
 * The workspace event log (docs/prd/G3 F1). Global: producers all over the
 * API record into it, consumers (tenant webhooks; custom agents later)
 * register with {@link DomainEventConsumerRegistry}.
 */
@Global()
@Module({
  providers: [
    PrismaService,
    DomainEventConsumerRegistry,
    DomainEventsService,
    DomainEventsWorker,
  ],
  exports: [
    DomainEventConsumerRegistry,
    DomainEventsService,
    DomainEventsWorker,
  ],
})
export class EventsModule {}
