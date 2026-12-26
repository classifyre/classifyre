import { Global, Module } from '@nestjs/common';
import { PrismaClientManager } from './prisma-client-manager';
import { NamespaceRegistryService } from '../registry/namespace-registry.service';
import { NamespacePurgeService } from '../registry/namespace-purge.service';
import { WorkspaceFilesService } from '../registry/workspace-files.service';
import { MaskedConfigCryptoService } from '../masked-config-crypto.service';
import { PrismaService } from '../prisma.service';
import { SourceFileStorageService } from '../source-file-storage.service';
import { StorageService } from '../storage/storage.service';

/**
 * Makes the shared {@link PrismaClientManager} available in every module.
 *
 * `PrismaService` is (still) provided locally by ~9 feature modules; each of
 * those instances is a thin CLS-resolving Proxy that delegates to this single
 * global manager, so the per-schema client cache is shared process-wide.
 */
@Global()
@Module({
  providers: [
    WorkspaceFilesService,
    PrismaClientManager,
    NamespaceRegistryService,
    NamespacePurgeService,
    PrismaService,
    MaskedConfigCryptoService,
    StorageService,
    SourceFileStorageService,
  ],
  exports: [
    WorkspaceFilesService,
    PrismaClientManager,
    NamespaceRegistryService,
    NamespacePurgeService,
    StorageService,
    SourceFileStorageService,
  ],
})
export class PrismaCoreModule {}
