import { Module } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { DataQueryModule } from '../data-query/data-query.module';
import { GovernanceModule } from '../governance/governance.module';
import { DataProductsController } from './data-products.controller';
import { DataProductConsentsService } from './data-product-consents.service';
import { DataProductsService } from './data-products.service';

@Module({
  imports: [DataQueryModule, GovernanceModule],
  controllers: [DataProductsController],
  providers: [PrismaService, DataProductConsentsService, DataProductsService],
  exports: [DataProductsService],
})
export class DataProductsModule {}
