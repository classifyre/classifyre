import { Module, OnApplicationShutdown } from '@nestjs/common';
import { shutdownTracing } from './tracing';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ClsModule } from 'nestjs-cls';
import { CliBackpressureGuard } from './guards/cli-backpressure.guard';
import { PrismaService } from './prisma.service';
import { PrismaCoreModule } from './prisma/prisma-core.module';
import { NamespacePauseModule } from './namespace/namespace-pause.module';
import { MaintenanceModule } from './maintenance/maintenance.module';
import { NamespacePausedGuard } from './namespace/namespace-paused.guard';
import { InternalApiKeyService } from './internal-api-key.service';
import { InternalApiKeyGuard } from './internal-api-key.guard';
import { SourceService } from './source.service';
import { SourceFilesService } from './source-files.service';
import { AssetService } from './asset.service';
import { FindingsService } from './findings.service';
import { FindingBulkOperationService } from './findings-bulk/finding-bulk-operation.service';
import { FindingBulkOperationWorker } from './findings-bulk/finding-bulk-operation.worker';
import { RetireOutOfScopeService } from './findings-bulk/retire-out-of-scope.service';
import { ValidationService } from './validation.service';
import { CustomDetectorsService } from './custom-detectors.service';
import { CustomDetectorExtractionsService } from './custom-detector-extractions.service';
import { CustomDetectorTestsService } from './custom-detector-tests.service';
import { CliRunnerModule } from './cli-runner/cli-runner.module';
import { NotebookModule } from './notebook/notebook.module';
import { DeploymentSettingsModule } from './deployment-settings/deployment-settings.module';
import { DataQueryModule } from './data-query/data-query.module';
import { FindingContentModule } from './finding-content/finding-content.module';
import { GovernanceModule } from './governance/governance.module';
import { SqlConnectionsModule } from './sql-connections/sql-connections.module';
import { AccessRequestsModule } from './access-requests/access-requests.module';
import { DataProductsModule } from './data-products/data-products.module';
import { SqlGatewayModule } from './sql-gateway/sql-gateway.module';
import { WebSocketModule } from './websocket/websocket.module';
import { SchedulerModule } from './scheduler/scheduler.module';
import { MatchingModule } from './matching/matching.module';
import { CorrelationModule } from './correlation/correlation.module';
import { AgentsController } from './agents/agents.controller';
import { AgentsService } from './agents/agents.service';
import { AgentExecutorService } from './agents/agent-executor.service';
import { AgentTriggerConsumer } from './agents/agent-trigger.consumer';
import { AgentsWorker } from './agents/agents.worker';
import { WorkflowAgentService } from './workflows/workflow-agent.service';
import { WorkflowChatService } from './workflows/workflow-chat.service';
import { WorkflowIdentityService } from './workflows/workflow-identity.service';
import { WorkflowResultsModule } from './workflows/workflow-result.store';
import { WorkflowPublisher } from './workflows/workflow-publisher.service';
import { StorageAccessService } from './storage/storage-access.service';
import { StorageController } from './storage/storage.controller';
import { WorkflowEnginesService } from './workflows/workflow-engines.service';
import { WorkflowScanService } from './workflows/workflow-scan.service';
import { WorkflowRunsService } from './workflows/workflow-runs.service';
import {
  WorkflowRunCallbackController,
  WorkflowsController,
} from './workflows/workflows.controller';
import { WorkflowsService } from './workflows/workflows.service';
import { WorkflowsWorker } from './workflows/workflows.worker';
import { ExportModule } from './export/export.module';
import { MaskedConfigCryptoService } from './masked-config-crypto.service';
import { CustomDetectorFilesService } from './custom-detector-files.service';
import { InstanceSettingsService } from './instance-settings.service';
import { AiProviderConfigService } from './ai-provider-config.service';
import { AiClientService } from './ai';
import { McpServerFactoryService } from './mcp-server.factory';
import { McpToolsCatalogService } from './mcp-tools-catalog.service';
import { McpToolExecutorService } from './mcp-tool-executor.service';
import { AssistantService } from './assistant/assistant.service';
import { AssistantChatsService } from './assistant/assistant-chats.service';
import { AssistantMcpService } from './assistant/assistant-mcp.service';
import { CasesService } from './cases.service';
import { CaseworkSummaryService } from './casework-summary.service';
import { InquiriesService } from './inquiries.service';
import { CaseThreadsService } from './case-threads.service';
import { CaseActivityService } from './case-activity.service';
import { CaseBoardService } from './case-board/case-board.service';
import { CaseBoardToolsService } from './case-board/case-board-tools.service';
import { QuickSearchService } from './search/quick-search.service';
import { CaseBoardReadService } from './case-board/case-board-read.service';
import { CaseBoardThumbnailService } from './case-board/case-board-thumbnail.service';
import { InquiryActivityService } from './inquiry-activity.service';
import { CASE_PULL } from './cases/case-pull.port';
import { CASE_CLEANUP } from './cases/case-cleanup.port';
import { CaseCleanupService } from './cases/case-cleanup.service';
import { ScanTagsService } from './tags/scan-tags.service';
import { CaseEscalationService } from './cases/case-escalation.service';
import { CaseFindingFiltersService } from './cases/case-finding-filters.service';
import { CaseCleanupController } from './controllers/case-cleanup.controller';
import { CaseHypothesisRulesController } from './controllers/case-hypothesis-rules.controller';
import { CaseHypothesisRulesService } from './cases/case-hypothesis-rules.service';
import { CASE_BOARD_ARRIVALS } from './cases/case-board-arrivals.port';
import { GraphService } from './graph.service';
import { ExploreController } from './explore/explore.controller';
import { ExploreOverlayService } from './explore/explore-overlay.service';
import { ExploreOverviewService } from './explore/explore-overview.service';
import { ExploreService } from './explore/explore.service';
import { ExploreViewsService } from './explore/explore-views.service';
import { EmbeddingModule } from './embedding/embedding.module';
import { FindingStatsModule } from './stats/finding-stats.module';
import { GlossaryModule } from './glossary/glossary.module';
import { TagsModule } from './tags/tags.module';
import { CaseLeadsController } from './controllers/case-leads.controller';
import { CaseEventsController } from './controllers/case-events.controller';
import { CaseLeadsService } from './case-leads.service';
import { CaseLeadsScheduler } from './cases/case-leads.scheduler';
import { CaseLeadsWorker } from './cases/case-leads.worker';
import { CaseEventsService } from './case-events.service';
import { NamespacesController } from './registry/namespaces.controller';
import { SitemapController } from './sitemap/sitemap.controller';
import { SitemapService } from './sitemap/sitemap.service';
import { NamespaceWorkerManager } from './namespace/namespace-worker-manager';
import { IdentityModule } from './identity/identity.module';
import { AccessGuard } from './identity/access.guard';
import { AuditInterceptor } from './identity/audit.interceptor';

// Import organized controllers
import {
  HealthController,
  SourcesController,
  SourceFilesController,
  SearchSourcesController,
  AssetsController,
  SearchAssetsController,
  SourceAssetsController,
  CustomDetectorsController,
  FindingsController,
  InstanceSettingsController,
  McpSettingsController,
  AiProviderConfigController,
  AiController,
  AssistantController,
  AssistantChatsController,
  CustomDetectorExtractionsController,
  CustomDetectorTestsController,
  CasesController,
  CaseBoardController,
  CaseworkController,
  InquiriesController,
  CaseThreadsController,
  CaseTimelineController,
  GraphController,
  WorkerQueuesController,
} from './controllers';

import { I18nService } from './i18n/i18n.service';
import { IncidentRelationsService } from './incidents/incident-relations.service';
import {
  IncidentSignalsConsumer,
  IncidentSignalsWorker,
} from './incidents/incident-signals.consumer';
import { IncidentSubjectsService } from './incidents/incident-subjects.service';
import { IncidentsService } from './incidents/incidents.service';
import { TenantMcpController } from './tenant-integrations/mcp/tenant-mcp.controller';
import { TenantWebhooksModule } from './tenant-integrations/webhooks/tenant-webhooks.module';
import { EventsModule } from './events/events.module';
import { NotificationsModule } from './notifications/notifications.module';
import { WorkspaceMcpConnectionsController } from './tenant-integrations/mcp/workspace-mcp-connections.controller';
import { TenantMcpGatewayService } from './tenant-integrations/mcp/tenant-mcp-gateway.service';

@Module({
  imports: [
    // The CLS context is entered and populated by the Fastify onRequest hook
    // in main.ts (registerNamespaceHook) via cls.enter()+set — the mounted
    // middleware would run before the namespace is resolved, so we don't use it.
    ClsModule.forRoot({ global: true }),
    PrismaCoreModule,
    IdentityModule,
    // The workspace event log; global, so producers anywhere can record.
    EventsModule,
    // Who hears of what, and their emails; global, like the event log.
    NotificationsModule,
    TenantWebhooksModule,
    NamespacePauseModule,
    WorkflowResultsModule,
    CliRunnerModule,
    NotebookModule,
    DataQueryModule,
    FindingContentModule,
    GovernanceModule,
    SqlConnectionsModule,
    AccessRequestsModule,
    DataProductsModule,
    SqlGatewayModule,
    DeploymentSettingsModule,
    WebSocketModule,
    SchedulerModule,
    MatchingModule,
    CorrelationModule,
    ExportModule,
    EmbeddingModule,
    FindingStatsModule,
    MaintenanceModule,
    GlossaryModule,
    TagsModule,
  ],
  controllers: [
    HealthController,
    SourcesController,
    SourceFilesController,
    SearchSourcesController,
    AssetsController,
    SearchAssetsController,
    SourceAssetsController,
    CustomDetectorsController,
    CustomDetectorExtractionsController,
    CustomDetectorTestsController,
    FindingsController,
    InstanceSettingsController,
    McpSettingsController,
    TenantMcpController,
    WorkspaceMcpConnectionsController,
    AiProviderConfigController,
    AiController,
    AssistantController,
    AssistantChatsController,
    AgentsController,
    WorkflowsController,
    StorageController,
    WorkflowRunCallbackController,
    CasesController,
    CaseBoardController,
    CaseCleanupController,
    CaseHypothesisRulesController,
    CaseworkController,
    InquiriesController,
    CaseTimelineController,
    CaseThreadsController,
    GraphController,
    ExploreController,
    CaseLeadsController,
    CaseEventsController,
    NamespacesController,
    SitemapController,
    WorkerQueuesController,
  ],
  providers: [
    { provide: APP_GUARD, useClass: InternalApiKeyGuard },
    { provide: APP_GUARD, useClass: NamespacePausedGuard },
    // Last: the questions above (internal key, demo, paused) are answered first.
    { provide: APP_GUARD, useClass: AccessGuard },
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
    CliBackpressureGuard,
    InternalApiKeyService,
    PrismaService,
    SourceService,
    SourceFilesService,
    AssetService,
    ScanTagsService,
    ExploreOverviewService,
    ExploreOverlayService,
    FindingsService,
    FindingBulkOperationService,
    FindingBulkOperationWorker,
    RetireOutOfScopeService,
    ValidationService,
    CustomDetectorsService,
    CustomDetectorFilesService,
    CustomDetectorExtractionsService,
    CustomDetectorTestsService,
    MaskedConfigCryptoService,
    InstanceSettingsService,
    I18nService,
    AiProviderConfigService,
    AiClientService,
    McpToolExecutorService,
    McpServerFactoryService,
    McpToolsCatalogService,
    TenantMcpGatewayService,
    AssistantService,
    AssistantChatsService,
    AssistantMcpService,
    AgentTriggerConsumer,
    AgentExecutorService,
    AgentsWorker,
    AgentsService,
    WorkflowChatService,
    WorkflowAgentService,
    WorkflowIdentityService,
    WorkflowPublisher,
    WorkflowEnginesService,
    StorageAccessService,
    WorkflowScanService,
    WorkflowRunsService,
    WorkflowsService,
    WorkflowsWorker,
    CaseActivityService,
    InquiryActivityService,
    IncidentRelationsService,
    IncidentSubjectsService,
    CasesService,
    IncidentsService,
    IncidentSignalsConsumer,
    IncidentSignalsWorker,
    // The one live CasesService behind a token, so the matching worker can pull
    // into a case without injecting it — which would close a Nest dependency
    // cycle, and under this runtime that hangs the boot silently instead of
    // failing. See cases/case-pull.port.ts.
    { provide: CASE_PULL, useExisting: CasesService },
    CaseCleanupService,
    // Same trick for the matching worker's post-scan clean-up.
    { provide: CASE_CLEANUP, useExisting: CaseCleanupService },
    CaseEscalationService,
    CaseHypothesisRulesService,
    { provide: CASE_BOARD_ARRIVALS, useExisting: CaseBoardToolsService },
    CaseFindingFiltersService,
    CaseworkSummaryService,
    InquiriesService,
    CaseThreadsService,
    CaseBoardReadService,
    CaseBoardThumbnailService,
    CaseBoardService,
    CaseBoardToolsService,
    QuickSearchService,
    GraphService,
    ExploreService,
    ExploreViewsService,
    CaseLeadsService,
    // Keeps each case's leads current: asked for by CaseActivityService (so it
    // is provided wherever that is), run by the worker below.
    CaseLeadsScheduler,
    CaseLeadsWorker,
    CaseEventsService,
    NamespaceWorkerManager,
    SitemapService,
  ],
})
export class AppModule implements OnApplicationShutdown {
  async onApplicationShutdown(): Promise<void> {
    await shutdownTracing();
  }
}
