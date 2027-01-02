import { Module } from '@nestjs/common';
import { DataProductsModule } from '../data-products/data-products.module';
import { DataQueryModule } from '../data-query/data-query.module';
import { GovernanceModule } from '../governance/governance.module';
import { PrismaService } from '../prisma.service';
import { TagAssignmentsService } from './tag-assignments.service';
import { TagFindingsService } from './tag-findings.service';
import { TagsController } from './tags.controller';

/** Tags people can trust (docs/prd/tags). */
@Module({
  imports: [DataQueryModule, GovernanceModule, DataProductsModule],
  controllers: [TagsController],
  providers: [PrismaService, TagAssignmentsService, TagFindingsService],
  exports: [TagAssignmentsService, TagFindingsService],
})
export class TagsModule {}
