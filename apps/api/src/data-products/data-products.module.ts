import { Module } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { DataQueryModule } from '../data-query/data-query.module';
import { GlossaryModule } from '../glossary/glossary.module';
import { GovernanceModule } from '../governance/governance.module';
import { DataProductsController } from './data-products.controller';
import { DataProductDomainsService } from './data-product-domains.service';
import { DataProductConsentsService } from './data-product-consents.service';
import { InputSuggestionsService } from './input-suggestions.service';
import { AiClientService } from '../ai';
import { AiProviderConfigService } from '../ai-provider-config.service';
import { EmbeddingModule } from '../embedding/embedding.module';
import { MaskedConfigCryptoService } from '../masked-config-crypto.service';
import { DataProductsService } from './data-products.service';
import { DataProductsWorker } from './data-products.worker';
import {
  HeldObjectsController,
  ProductSemanticsController,
} from './product-semantics.controller';
import { ProductSemanticsService } from './product-semantics.service';
import { ProductExportService } from './product-export.service';
import { OssieApiController } from './ossie-api.controller';
import { OssieApiService } from './ossie-api.service';
import { ProductImportService } from './product-import.service';
import { WorkflowPortsService } from './workflow-ports.service';

@Module({
  imports: [DataQueryModule, GovernanceModule, GlossaryModule, EmbeddingModule],
  controllers: [
    HeldObjectsController,
    DataProductsController,
    ProductSemanticsController,
    OssieApiController,
  ],
  providers: [
    PrismaService,
    DataProductConsentsService,
    DataProductDomainsService,
    DataProductsService,
    DataProductsWorker,
    WorkflowPortsService,
    InputSuggestionsService,
    ProductSemanticsService,
    ProductExportService,
    ProductImportService,
    OssieApiService,
    // Leaf services, re-provided as EmbeddingModule does: importing AppModule
    // here would be a cycle.
    AiClientService,
    AiProviderConfigService,
    MaskedConfigCryptoService,
  ],
  exports: [
    DataProductsService,
    DataProductsWorker,
    InputSuggestionsService,
    ProductSemanticsService,
    ProductExportService,
  ],
})
export class DataProductsModule {}
