import type { DetectorColumnClassification } from "./generated/src/models/DetectorColumnClassification";
import { Configuration } from "./generated/src/runtime";
import { resilientFetch } from "./http";
import {
  SearchFindingsFiltersInputDtoSeverityEnum,
  SearchFindingsFiltersInputDtoStatusEnum,
  SearchFindingsFiltersInputDtoDetectorTypeEnum,
} from "./generated/src/models";
import type { TrainingExampleDto, TrainingExampleItem } from "./types";
export type { TrainingExampleDto, TrainingExampleItem } from "./types";
import type {
  AiMessageDto,
  AiCompleteRequestDto,
  AiCompleteResponseDto,
  AgentCapacityReportDto,
  AssistantCapabilityReportDto,
  CapabilityProbeResultDto,
  FindingResponseDto as GeneratedFindingResponseDto,
  SearchAssetsChartsRequestDto as GeneratedSearchAssetsChartsRequestDto,
  SearchAssetsChartsResponseDto as GeneratedSearchAssetsChartsResponseDto,
  SearchAssetsPageDto as GeneratedSearchAssetsPageDto,
  SearchAssetsRequestDto as GeneratedSearchAssetsRequestDto,
  SearchAssetsResponseDto as GeneratedSearchAssetsResponseDto,
  SearchFindingsChartsRequestDto as GeneratedSearchFindingsChartsRequestDto,
  SearchFindingsChartsResponseDto as GeneratedSearchFindingsChartsResponseDto,
  SearchSourcesRequestDto as GeneratedSearchSourcesRequestDto,
  SearchSourcesResponseDto as GeneratedSearchSourcesResponseDto,
  RunnersChartsTimelineBucketDto,
} from "./generated/src/models";

export type AiCapabilityProgressEvent =
  | {
      type: "started";
      configId: string;
      configName: string;
      provider: string;
      model: string;
      totalProbes: number;
    }
  | {
      type: "probe_started";
      index: number;
      totalProbes: number;
      probe: Pick<
        CapabilityProbeResultDto,
        "id" | "tier" | "title" | "whatItProves"
      >;
    }
  | {
      type: "probe_completed";
      index: number;
      totalProbes: number;
      probe: CapabilityProbeResultDto;
    }
  | { type: "capacity_started" }
  | { type: "capacity_completed"; agents: AgentCapacityReportDto[] }
  | { type: "complete"; report: AssistantCapabilityReportDto }
  | { type: "error"; message: string };

// Import APIs individually to avoid naming conflicts
export { SourcesApi } from "./generated/src/apis/SourcesApi";
export { AssetsApi } from "./generated/src/apis/AssetsApi";
export { HealthApi } from "./generated/src/apis/HealthApi";
export { RunnersApi } from "./generated/src/apis/RunnersApi";
export { FindingsApi } from "./generated/src/apis/FindingsApi";
export { CustomDetectorsApi } from "./generated/src/apis/CustomDetectorsApi";
export { NotificationsApi } from "./generated/src/apis/NotificationsApi";
export { InstanceSettingsApi } from "./generated/src/apis/InstanceSettingsApi";
export { SettingsApi } from "./generated/src/apis/SettingsApi";
export { AIProviderConfigsApi } from "./generated/src/apis/AIProviderConfigsApi";
export { CasesApi } from "./generated/src/apis/CasesApi";
export { CaseBoardApi } from "./generated/src/apis/CaseBoardApi";
export { InquiriesApi } from "./generated/src/apis/InquiriesApi";
export { GraphApi } from "./generated/src/apis/GraphApi";
export { ThreadsApi } from "./generated/src/apis/ThreadsApi";
export { AutopilotApi } from "./generated/src/apis/AutopilotApi";
export { CorrelationApi } from "./generated/src/apis/CorrelationApi";
export { CorrelationReviewApi } from "./generated/src/apis/CorrelationReviewApi";
export { EmbeddingsApi } from "./generated/src/apis/EmbeddingsApi";
export { GlossaryApi } from "./generated/src/apis/GlossaryApi";
export { NotebooksApi } from "./generated/src/apis/NotebooksApi";
export { DataQueryApi } from "./generated/src/apis/DataQueryApi";
export { GovernanceApi } from "./generated/src/apis/GovernanceApi";
export { SQLConnectionsApi } from "./generated/src/apis/SQLConnectionsApi";
export { AccessRequestsApi } from "./generated/src/apis/AccessRequestsApi";
export { SharedDatasetsApi } from "./generated/src/apis/SharedDatasetsApi";
export { DataRequestsApi } from "./generated/src/apis/DataRequestsApi";
export type {
  AddDataRequestCommentDto,
  AddDataRequestCommentReplyDto,
  AddDataRequestCommentResponseDto,
  CaseDataRequestSummaryDto,
  CaseworkCaseKindBreakdownDto,
  ClaimDataRequestDto,
  CreateDataRequestDto,
  DataRequestActorRefDto,
  DataRequestCheckResultDto,
  DataRequestCheckTableDto,
  DataRequestCommentThreadDto,
  DataRequestDeliveryDto,
  DataRequestDescribeResultDto,
  DataRequestDetailDto,
  DataRequestGroupRefDto,
  DataRequestListItemDto,
  DataRequestListResponseDto,
  DataRequestLiveDatasetDto,
  DataRequestOptionsDto,
  DataRequestPermissionsDto,
  DataRequestPinAnchorDto,
  DataRequestPinDto,
  DeclineDataRequestDto,
  DeliverDataRequestDto,
  RequestChangesDto,
  RerouteDataRequestDto,
  ResolveDataRequestCommentDto,
  ResolveDataRequestCommentResponseDto,
  UpdateDataRequestSpecDto,
  UpdateDataRequestSqlDto,
} from "./generated/src/models";
export { AIApi } from "./generated/src/apis/AIApi";
export { WorkerQueuesApi } from "./generated/src/apis/WorkerQueuesApi";
export { IdentityApi } from "./generated/src/apis/IdentityApi";
export { AccessApi } from "./generated/src/apis/AccessApi";
export { PlatformApi } from "./generated/src/apis/PlatformApi";
export { MCPApi } from "./generated/src/apis/MCPApi";
export { WebhooksApi } from "./generated/src/apis/WebhooksApi";
// Notebook DTOs must be listed by name: this file re-exports selectively,
// so a generated model that is not named here is not importable from the
// package root however cleanly codegen produced it.
// Fingerprints review queue. Same rule as the notebook block below: named
// explicitly, because this file re-exports selectively.
export type {
  ReviewPortfolioResponseDto,
  ReviewPatternDto,
  ReviewSourceGraphDto,
  ReviewSourceNodeDto,
  ReviewSourceEdgeDto,
  ReviewClustersResponseDto,
  ReviewClusterRowDto,
  ReviewSampleResponseDto,
  ReviewSamplePairDto,
  ReviewPairResponseDto,
  ReviewPairAssetDto,
  ReviewPairRefDto,
  ReviewFieldRowDto,
  ReviewSharedValueDto,
  PatternActionDtoLineageEnum,
  ReviewWaterfallDto,
  ReviewWaterfallRowDto,
  ReviewEgoGraphDto,
  ReviewEgoNodeDto,
  ReviewEgoEdgeDto,
  ReviewLineageEvidenceDto,
  RecordVerdictDto,
  RecordVerdictResponseDto,
  UndoBatchDto,
  UndoBatchResponseDto,
  UndoLogEntryDto,
  UndoLogResponseDto,
  PatternActionDto,
  PatternPreviewResponseDto,
  PatternApplyResponseDto,
  PatternExclusionCandidateDto,
  PatternExclusionCandidatesResponseDto,
  PatternLabelExclusionCandidateDto,
  SplitPairResponseDto,
  RebuildIndexResponseDto,
  ReviewDecisionRowDto,
  ReviewDecisionsResponseDto,
  DecisionsToCaseDto,
  DecisionsToCaseResponseDto,
  DecisionsToInquiryDto,
  DecisionsToInquiryResponseDto,
  RejectCauseDto,
  RejectCauseLabelDto,
  ReopenDecisionsDto,
  ReopenDecisionsResponseDto,
} from "./generated/src/models";

export type {
  NotebookDto,
  NotebookCellDto,
  UpdateNotebookDto,
  UpdateNotebookResponseDto,
  CreateNotebookExecutionDto,
  CreateDetectorNotebookExecutionDto,
  NotebookExecutionDto,
  NotebookScaffoldDto,
  NotebookTemplateDto,
  CustomDetectorFileDto,
} from "./generated/src/models";
export type {
  EmbeddingReindexResponseDto,
  UpsertGlossaryTermDto,
  GlossaryTermDto,
  GlossaryListedTermDto,
  GlossaryTermUsageDto,
  GlossaryListResponseDto,
  GlossaryLookupHitDto,
  UpsertGlossaryTermResponseDto,
  DeleteGlossaryTermResponseDto,
  BulkUpdateGlossaryTermsDto,
  BulkUpdateGlossaryFiltersDto,
  BulkUpdateGlossaryTermsResponseDto,
  CaseLeadDto,
  ProposeCaseLeadDto,
  ReviewCaseLeadDto,
  ReviewCaseLeadsDto,
  ReviewCaseLeadsResponseDto,
  GenerateCaseLeadsResponseDto,
  CaseEventDto,
  CreateCaseEventDto,
  UpdateCaseEventDto,
  SimilarFindingDto,
  SimilarFindingAssetDto,
  SimilarFindingSourceDto,
  SimilarFindingEvidenceAnalysisDto,
  BoilerplateClusterDto,
  EmbeddingRecalibrateResponseDto,
  EmbeddingStatusResponseDto,
  EmbeddingSettingsResponseDto,
  EmbeddingSettingValueDto,
  EmbeddingProviderHealthDto,
  EmbeddingSpaceStatsDto,
  EmbeddingStatsDto,
  EmbeddingAiProviderOptionDto,
  EmbeddingRebuildResponseDto,
  UpdateEmbeddingSettingsDto,
  UpdateEmbeddingSettingsResponseDto,
} from "./generated/src/models";
export type {
  WorkerOverviewDto,
  WorkerQueueDto,
  WorkerQueueInstanceDto,
  SetWorkerQueuePausedDto,
} from "./generated/src/models";
export {
  FindingBulkOperationDtoKindEnum,
  FindingBulkOperationDtoStatusEnum,
} from "./generated/src/models";
export type {
  AgentRunDto,
  AgentRunDetailDto,
  AgentRunListResponseDto,
  AgentDecisionDto,
  AgentLogDto,
  AgentLogListResponseDto,
  AgentMemoryDto,
  AgentMemoryListResponseDto,
  CreateAgentMemoryDto,
  UpdateAgentMemoryDto,
  TriggerAutopilotDto,
  TriggerAutopilotResponseDto,
  AgentActivityItemDto,
  AgentActivityListResponseDto,
  AgentSystemBriefDto,
  BriefMemoryEntryDto,
  BriefSetupItemDto,
  AutopilotStatsDto,
  HarnessToolDto,
  HarnessMissionDto,
  HarnessToolsResponseDto,
  AgentConfigDto,
  AgentConfigListResponseDto,
  AgentUsageBucketDto,
  AgentUsageResponseDto,
  AgentUsageTotalsDto,
  UpdateAgentConfigDto,
  UpdateSystemBriefDto,
  McpServerResponseDto,
  CreateMcpServerDto,
  UpdateMcpServerDto,
  McpServerTestResultDto,
  // Supervisor: goals, journal, capabilities and the undo log.
  SupervisorStateDto,
  SupervisorBudgetDto,
  UpdateSupervisorDto,
  SupervisorGoalDto,
  SupervisorGoalListDto,
  CreateSupervisorGoalDto,
  UpdateSupervisorGoalDto,
  SupervisorJournalEntryDto,
  SupervisorJournalListDto,
  AnnotateJournalDto,
  WakeSupervisorDto,
  SupervisorCapabilityDto,
  SupervisorCapabilityListDto,
  UpdateCapabilitiesDto,
  AgentUndoEntryDto,
  AgentUndoListDto,
  RevertResultDto,
} from "./generated/src/models";

// Investigation (cases / inquiries / graph / hypotheses) model types
export type {
  CreateCaseDto,
  UpdateCaseDto,
  CaseResponseDto,
  CaseThumbnailDto,
  CaseListResponseDto,
  CaseworkSummaryDto,
  CaseworkCasesDto,
  CaseworkCaseDto,
  CaseworkCaseStatusBreakdownDto,
  CaseworkInquiriesDto,
  CaseworkInquiryDto,
  CaseworkInquiryStatusBreakdownDto,
  CaseworkLeadsDto,
  CaseEvidenceDto,
  CaseFindingDto,
  CaseLinkedInquiryDto,
  EvidenceEntityDto,
  AddEvidenceDto,
  AddFindingDto,
  UpdateEvidenceNoteDto,
  UpdateCaseFindingNoteDto,
  PullFromInquiryDto,
  PullFromInquiryResponseDto,
  CaseCleanupRulesDto,
  CaseCleanupItemDto,
  CaseCleanupPreviewDto,
  CaseCleanupResultDto,
  CaseFindingFilterDto,
  CaseFindingFilterRuleDto,
  AddCaseFindingFiltersDto,
  UpdateCaseFindingFilterDto,
  CaseFindingFiltersChangeResponseDto,
  PreviewCaseFindingFiltersDto,
  CaseFindingFiltersPreviewDto,
  CaseFindingTypeOptionDto,
  CaseFindingFilterOptionsDto,
  ClearCaseEscalationsDto,
  ClearCaseEscalationsResponseDto,
  CaseHypothesisRuleDto,
  AddCaseHypothesisRuleDto,
  UpdateCaseHypothesisRuleDto,
  CaseHypothesisRulesChangeResponseDto,
  CaseHypothesisRuleRemovalResponseDto,
  ThreadRemovalPreviewDto,
  ThreadRemovalResultDto,
  CreateInquiryDto,
  UpdateInquiryDto,
  InquiryResponseDto,
  InquiryListResponseDto,
  InquiryMatchDto,
  InquiryMatchListResponseDto,
  PreviewInquiryDto,
  PreviewResponseDto,
  PreviewDiagnosticDto,
  MatchOptionsResponseDto,
  CreateThreadDto,
  UpdateThreadDto,
  ThreadResponseDto,
  ThreadEntryDto,
  ThreadSupportLinkDto,
  ThreadEntriesResponseDto,
  AddThreadEntryDto,
  LinkThreadSupportDto,
  CaseActivityDto,
  CaseTimelineResponseDto,
  // An inquiry's own history — the durable record behind its derived NEW/GONE
  // state, which expires the next time its source runs.
  InquiryActivityDto,
  InquiryTimelineResponseDto,
  SetInquiryAutoPullDto,
  ExpandGraphDto,
  GraphNodeDto,
  GraphEdgeDto,
  GraphResponseDto,
  // Findings about an asset, and how many each asset in a graph carries
  // (GENESIS field report P12/P13).
  ReferencingFindingDto,
  ReferencingFindingsResponseDto,
  AssetSeverityCountsItemDto,
  AssetSeverityCountsResponseDto,
  // Why a queued run has not started (P1), and the poll-based connection
  // test that replaces a request held open for minutes (P2).
  RunnerQueuePositionDto,
  ConnectionTestStatusDto,
  // Explore: what assets are connected to, and why.
  ExploreKind,
  ExploreNeighbourhoodRequestDto,
  ExploreDuplicatesFilterDto,
  ExploreFindRequestDto,
  ExploreFindResponseDto,
  ExploreFindHitDto,
  ExploreColumnsRequestDto,
  ExploreColumnsResponseDto,
  ExploreAssetColumnsDto,
  ExploreColumnDto,
  ExploreColumnEdgeDto,
  ExploreFieldMappingDto,
  ExploreNeighbourhoodResponseDto,
  ExploreOverviewRequestDto,
  ExploreOverviewResponseDto,
  ExploreOverviewNodeDto,
  ExploreOverviewEdgeDto,
  AssetSchemaOptionDto,
  ExploreNodeDto,
  ExploreEdgeDto,
  ExploreTermDto,
  ExploreStartersResponseDto,
  ExplorePatternStarterDto,
  ExploreLineageStarterDto,
  ExploreMarkDto,
  ExploreViewDto,
  SaveExploreViewDto,
  AuditEventDto,
  AuditChangeDto,
  AuditEventsResponseDto,
  ResolvedActorDto,
  MeResponseDto,
  MeActorDto,
  GrantDto,
  CreateGrantDto,
  QueryCatalogDto,
  QueryCatalogRelationDto,
  QueryCatalogSourceDto,
  QueryCatalogTableDto,
  QueryColumnDto,
  QueryRunDto,
  QueryRunErrorDto,
  QueryRunMaskDto,
  SavedQueryDto,
  SaveSavedQueryDto,
  DataQuerySettingsDto,
  UpdateDataQuerySettingsDto,
  RunnerLimitDto,
  RunnerLimitsDto,
  UpdateRunnerLimitsDto,
  RoleDto,
  TenantDto,
  TenantMembershipDto,
  TenantEventDto,
  TenantEventsResponseDto,
  TenantGroupDto,
  NotificationAudienceDto,
  UpdateNotificationAudienceDto,
  PlatformMeDto,
  PlatformTenantDto,
  TenantAdminDto,
  ExplorePositionDto,
  ExploreLinkStarterDto,
  ExploreAssetRefDto,
  EdgeClass,
  RebuildEdgesResponseDto,
  CreateManualEdgeDto,
  UpdateEdgeDto,
  EdgeDetailDto,
  RelationTypesResponseDto,
  PivotGraphDto,
  BulkIngestEdgesDto,
  BulkIngestEdgesResponseDto,
  LineageGraphDto,
  ColumnLineageDto,
  ColumnLineageStepDto,
  ColumnLineageResponseDto,
  FieldMappingDto,
  RelationTypeDto,
  // Case board (docs/architecture/CASE_BOARD_PRD.md)
  CaseBoardResponseDto,
  CaseBoardMetaDto,
  BoardItemDto,
  BoardLinkDto,
  BoardSupportDto,
  BoardEndpointDto,
  BoardThreadSummaryDto,
  ApplyBoardOpsDto,
  ApplyBoardOpsResponseDto,
  AppliedBoardOpDto,
  RejectedBoardOpDto,
  BoardNeighboursDto,
  BoardTraceRequestDto,
  BoardTraceResponseDto,
  BoardTraceNodeDto,
  BoardTraceEdgeDto,
  CaseBoardSnapshotSummaryDto,
  CaseBoardSnapshotDto,
  PutBoardThumbnailDto,
  BoardThumbnailStateDto,
  // Search as you type
  QuickSearchRequestDto,
  QuickSearchResponseDto,
  QuickSearchAssetDto,
  QuickSearchFindingDto,
  QuickSearchSeverityCountsDto,
} from "./generated/src/models";
export {
  QuickSearchRequestDtoKindsEnum,
  QuickSearchRequestDtoSeverityEnum,
  QuickSearchRequestDtoDetectorTypeEnum,
} from "./generated/src/models";
export {
  BoardTraceDirection,
  BoardTraceKind,
  BoardTraceSide,
} from "./generated/src/models";
export {
  CaseBoardItemKind,
  BoardLinkCertainty,
  EvidenceStance,
  CaseThreadKind,
  HypothesisStatus,
} from "./generated/src/models";
export { PivotGraphDtoPivotEnum } from "./generated/src/models";
export {
  CaseResponseDtoStatusEnum,
  CaseResponseDtoSeverityEnum,
} from "./generated/src/models";
export {
  ThreadResponseDtoKindEnum,
  ThreadResponseDtoStatusEnum,
  CreateThreadDtoKindEnum,
  ThreadEntryDtoEntryTypeEnum,
  AddThreadEntryDtoEntryTypeEnum,
  LinkThreadSupportDtoTargetTypeEnum,
  LinkThreadSupportDtoStanceEnum,
} from "./generated/src/models";
export {
  CasesControllerListStatusEnum,
  CasesControllerListSeverityEnum,
} from "./generated/src/apis/CasesApi";
export {
  InquiriesControllerListStatusEnum,
  InquiriesControllerListMatchesSeverityEnum,
  InquiriesControllerListMatchesStateEnum,
} from "./generated/src/apis/InquiriesApi";
export { InquiryMatchDtoStateEnum } from "./generated/src/models/InquiryMatchDto";
export { InquiryActivityDtoActivityTypeEnum } from "./generated/src/models/InquiryActivityDto";
export { TriggerAutopilotDtoAgentKindsEnum } from "./generated/src/models/TriggerAutopilotDto";
export {
  AutopilotControllerListActivityAgentKindEnum,
  AutopilotControllerListActivityActionEnum,
  AutopilotControllerListActivityOutcomeEnum,
  AutopilotControllerGetUsageAgentKindEnum,
} from "./generated/src/apis/AutopilotApi";
export {
  CreateMcpServerDtoTransportEnum,
  CreateMcpServerDtoAgentKindsEnum,
} from "./generated/src/models/CreateMcpServerDto";

// Re-export types from generated models
export type {
  CreateSourceDto,
  UpdateSourceDto,
  BulkUpdateSourcesDto,
  BulkUpdateSourcesResponseDto,
  BulkRunSourcesDto,
  BulkRunSourcesResponseDto,
  BulkRunSourcesSkippedDto,
  BulkUpdateSourcesSamplingDto,
  BulkUpdateSourcesScheduleDto,
  SourceResponseDto as CreateSourceResponse,
  SourceResponseDto as UpdateSourceResponse,
  SourceResponseDto as SourceListItem,
  SourceResponseDto as SourcesControllerListSources200ResponseInner,
  SourceResponseDto as SourceResponse,
  SourceResponseDto,
  PurgeSourceAssetsResponseDto,
  SearchSourcesRequestDto,
  SearchSourcesResponseDto,
  SearchSourceItemDto,
  SearchSourcesTotalsDto,
  LatestRunnerSummaryDto,
  BulkIngestAssetsDto,
  RunnerDto,
  RunnerAssetProgressDto,
  ListRunnersResponseDto,
  DeleteRunnerResponseDto,
  RunnerLogEntryDto,
  RunnerLogsResponseDto,
  SearchRunnerLogsBodyDto,
  SourceInfoDto,
  TextCoverageDto,
  StopRunnerResponseDto,
  StartRunnerDto,
  BulkStopRunnersDto,
  BulkStopRunnersResponseDto,
  BulkDeleteRunnersDto,
  BulkDeleteRunnersResponseDto,
  BulkRerunScansDto,
  BulkRerunScansResponseDto,
  BulkRunnersSkippedDto,
  SearchAssetFindingDto,
  SearchAssetItemDto,
  SearchAssetsChartsOptionsDto,
  SearchAssetsChartsRequestDto,
  SearchAssetsChartsResponseDto,
  SearchAssetsChartsTopAssetDto,
  SearchAssetsChartsTopSourceDto,
  SearchAssetsChartsTotalsDto,
  SearchAssetsFiltersDto,
  SearchAssetsOptionsDto,
  SearchAssetsResponseDto,
  SearchFindingsFiltersDto,
  FindingsDiscoveryActivityDto,
  FindingsDiscoveryRefreshResponseDto,
  FindingsDiscoveryResponseDto,
  FindingsDiscoverySeverityBreakdownDto,
  FindingsDiscoveryStatsDto,
  FindingsDiscoveryStatusBreakdownDto,
  FindingsDiscoveryStatusMixDto,
  FindingsDiscoveryTopAssetDto,
  FindingsDiscoveryTotalsDto,
  SearchFindingsRequestDto,
  SemanticFindingsSearchDto,
  FindingsRankingDto,
  FindingRankReasonDto,
  FindingEvidenceAnalysisDto,
  FindingSearchRankingDto,
  SearchFindingsRankingMetadataDto,
  SearchFindingsResponseDto,
  SearchFindingsChartsRequestDto,
  SearchFindingsChartsResponseDto,
  SearchFindingsChartsOptionsDto,
  FindingsChartsTotalsDto,
  FindingsChartsTimelineBucketDto,
  FindingsChartsTopAssetDto,
  AssetFindingDetectorCountDto,
  AssetFindingSeverityCountDto,
  AssetFindingStatusCountDto,
  AssetFindingTypeCountDto,
  AssetFindingSummaryDto,
  AssetFindingSummaryListResponseDto,
  CreateFindingDto,
  UpdateFindingDto,
  BulkUpdateFindingsDto,
  BulkUpdateFindingsResponseDto,
  FindingBulkOperationDto,
  RetireOutOfScopeFindingsDto,
  CohortWeightsPreviewDto,
  CohortRunYieldDto,
  SearchFindingsFiltersInputDto,
  FindingLocationDto,
  MarkAllReadDto,
  NotificationResponseDto,
  NotificationListResponseDto,
  InstanceSettingsResponseDto,
  AiProviderConfigResponseDto,
  CreateAiProviderConfigDto,
  UpdateAiProviderConfigDto,
  AiProviderConfigTestResultDto,
  AssistantCapabilityReportDto,
  CapabilityProbeResultDto,
  AgentCapacityReportDto,
  CapabilityCostProjectionDto,
  AiCompleteRequestDto,
  AiCompleteResponseDto,
  AiMessageDto,
  McpCapabilityGroupDto,
  McpOverviewResponseDto,
  McpPromptSummaryDto,
  CreateTenantMcpTokenDto,
  UpdateTenantMcpTokenDto,
  TenantMcpTokenDto,
  TenantMcpTokenCreatedDto,
  TenantMcpWorkspaceDto,
  WorkspaceMcpConnectionDto,
  WorkspaceMcpConnectionsDto,
  McpConnectionRoleDto,
  McpToolParameterDto,
  McpToolSummaryDto,
  // Tenant webhooks (docs: Webhooks)
  CreateTenantWebhookDto,
  UpdateTenantWebhookDto,
  RotateTenantWebhookSecretDto,
  SendTenantWebhookTestDto,
  ReplayTenantWebhookDto,
  TenantWebhookDto,
  TenantWebhookDtoStatusEnum,
  TenantWebhookCreatedDto,
  TenantWebhookSecretDto,
  TenantWebhookHealthDto,
  TenantWebhookWorkspaceDto,
  TenantWebhookOptionsDto,
  TenantWebhookCategoryDto,
  TenantWebhookEventTypeDto,
  TenantWebhookWorkspaceOptionDto,
  TenantWebhookDeliveryDto,
  TenantWebhookDeliveryDtoStatusEnum,
  TenantWebhookDeliveriesDto,
  TenantWebhookDeliveryDetailDto,
  TenantWebhookAttemptDto,
  TenantWebhookReplayResultDto,
  TenantWebhookKind,
  TenantWebhookCredentialDto,
  TenantWebhookDestinationDto,
  TenantWebhookDestinationDtoProviderEnum,
  TenantWebhookDestinationFieldDto,
  TenantWebhookDestinationFieldDtoTypeEnum,
  UpdateInstanceSettingsDto,
  UpdateNotificationImportanceDto,
  // Asset list types used by web app directly
  AssetListItemDto,
  // Governed data assets (docs/prd/GOV-governed-data-assets.md)
  AssetGovernanceDto,
  GovernanceChecklistItemDto,
  GovernancePrincipalDto,
  GovernanceRoleDto,
  SourceGovernanceDto,
  SourceGovernanceCoverageDto,
  UpdateAssetGovernanceDto,
  AssignGovernanceRoleDto,
  SearchAssetGovernanceDto,
  AssetColumnsDto,
  AssetColumnDto,
  ColumnAccessDto,
  ColumnFindingGroupDto,
  UpdateAssetColumnDto,
  AssetUsageDto,
  UsageChannelDto,
  DataConnectionDto,
  DataConnectionListDto,
  DataConnectionSecretDto,
  DataConnectionEndpointDto,
  DataConnectionScopeItemDto,
  DataConnectionBlockDto,
  DataConnectionReadsDto,
  DataConnectionExposureDto,
  DataConnectionExposureItemDto,
  DataConnectionReachableSourceDto,
  DataConnectionReachableTableDto,
  SetDataConnectionExposureDto,
  CreateDataConnectionDto,
  IssueDataConnectionDto,
  RevokeDataConnectionDto,
  BlockDataConnectionDto,
  AccessRequestDto,
  AccessRequestOptionsDto,
  AccessRequestTargetDto,
  AccessRequestGroupDto,
  AccessRequestDeciderDto,
  CreateAccessRequestDto,
  ApproveAccessRequestDto,
  DenyAccessRequestDto,
  SharedDatasetActorDto,
  SharedDatasetGroupDto,
  SharedDatasetUpstreamDto,
  SharedDatasetColumnDto,
  SharedDatasetInputDto,
  SharedDatasetSummaryDto,
  SharedDatasetDto,
  DescribeSharedDatasetDto,
  SharedDatasetDescriptionDto,
  SharedDatasetAudienceDto,
  CreateSharedDatasetDto,
  UpdateSharedDatasetDto,
  PromoteSharedDatasetDto,
  SharedDatasetVersionDto,
  SharedDatasetBlockDto,
  SharedDatasetUseDto,
  BlockSharedDatasetDto,
  SharedDatasetOptionsDto,
  InheritedColumnDto,
  InheritedColumnSourceDto,
  AssetRowsDto,
  AssetRowRuleDto,
  UpdateAssetRowsDto,
  RowRuleInputDto,
  RowConditionDto,
  RowConditionDtoValuesInner,
  RowFilterDto,
  QueryRunRowFilterDto,
  GovernanceDashboardDto,
  GovernanceUsageDto,
  UsageTopAssetDto,
  DashboardTotalsDto,
  DashboardQualityDto,
  DashboardFailingAssetDto,
  DashboardIncompleteAssetDto,
  QualityDayDto,
  QualityDimensionScoreDto,
  AssetsOverviewDto,
  SearchAssetGovernanceDetailDto,
  GovernFirstDto,
  SourceCoverageDto,
  GovernanceMeaningDto,
  GovernanceMeaningTermDto,
  GovernanceMeaningSuggestionDto,
  MeaningTermRefDto,
  AssetQualityDto,
  QualityRuleDto,
  QualityResultDto,
  QualityDimensionDto,
  SaveQualityRuleDto,
  QualityTestResultDto,
  QualityOptionsDto,
  QualityOptionCountDto,
  QualityOptionColumnDto,
  SearchAssetQualityDto,
  ContractImportResultDto,
  ImportContractDto,
  // Correlation / duplicate detection
  ValueOccurrencesResponseDto,
  ValueOccurrenceAssetDto,
  RecomputeCorrelationResponseDto,
  CorrelationGraphResponseDto,
  AssetSimilarityDto,
  CorrelationConfigResponseDto,
  CorrelationRecomputeNoteDto,
  CorrelationLabelWeightDto,
  UpdateCorrelationConfigDto,
  ExclusionRuleDto,
  AddExclusionDto,
  CaseActionRequestDto,
  CaseActionResponseDto,
} from "./generated/src/models";

export { RunnerDtoFromJSON } from "./generated/src/models/RunnerDto";

// Augmented FindingResponseDto: adds metadata field not present in the generated type.
// The API returns metadata (detector-specific structured context) but the generated
// OpenAPI client doesn't include it. We extend the type here so consumers get it typed.
export type FindingResponseDto = GeneratedFindingResponseDto & {
  metadata?: Record<string, unknown> | null;
};

export {
  AssetListItemDtoSourceTypeEnum,
  AssetListItemDtoStatusEnum,
} from "./generated/src/models";

export {
  BulkUpdateSourcesSamplingDtoStrategyEnum,
  BulkUpdateFindingsDtoStatusEnum,
  BulkUpdateFindingsDtoSeverityEnum,
  NotificationResponseDtoSeverityEnum,
  NotificationResponseDtoTypeEnum,
  InstanceSettingsResponseDtoLanguageEnum,
  InstanceSettingsResponseDtoTimeFormatEnum,
  UpdateInstanceSettingsDtoLanguageEnum,
  UpdateInstanceSettingsDtoTimeFormatEnum,
  AiProviderConfigResponseDtoProviderEnum,
  CreateAiProviderConfigDtoProviderEnum,
  UpdateAiProviderConfigDtoProviderEnum,
  RunnerLogEntryDtoLevelEnum,
  // Harness agent scheduling: the trigger mode is a runtime value, so it has
  // to be re-exported here (not in the `export type` blocks) for the agents
  // tab to render a Select over it.
  AgentConfigDtoTriggerModeEnum,
  // Chain placement: runtime values, so the agents page can group and order by
  // them rather than duplicating the chain definition it is meant to reflect.
  AgentConfigDtoChainEnum,
  UpdateAgentConfigDtoTriggerModeEnum,
  // Runtime enums (values, not types) — these must be exported as values or a
  // consumer can name the type but never construct one.
  SupervisorGoalDtoKindEnum,
  SupervisorGoalDtoStatusEnum,
  SupervisorGoalDtoOriginEnum,
  CreateSupervisorGoalDtoKindEnum,
  UpdateSupervisorGoalDtoStatusEnum,
  // Finding enums used by web components
  FindingResponseDtoDetectorTypeEnum,
  FindingResponseDtoSeverityEnum,
  FindingResponseDtoStatusEnum,
  SearchAssetFindingDtoDetectorTypeEnum,
  SearchAssetFindingDtoStatusEnum,
  SearchAssetsFiltersDtoStatusEnum,
  SearchAssetsFiltersDtoGovernanceEnum,
  SearchAssetsFiltersDtoKindEnum,
  SearchAssetsFiltersDtoQualityEnum,
  SearchAssetsFiltersDtoDatasetStateEnum,
  UpdateAssetColumnDtoClassificationEnum,
  UpdateAssetColumnDtoAccessEnum,
  UpdateAssetColumnDtoMaskKindEnum,
  SearchFindingsFiltersDtoDetectorTypeEnum,
  SearchFindingsFiltersDtoSeverityEnum,
  SearchFindingsFiltersInputDtoDetectorTypeEnum,
  SearchFindingsFiltersInputDtoSeverityEnum,
  SearchFindingsFiltersInputDtoStatusEnum,
  SearchRunnersFiltersInputDtoStatusEnum,
} from "./generated/src/models";

export const SearchAssetsSortByEnum = {
  Name: "NAME",
  SourceId: "SOURCE_ID",
  AssetType: "ASSET_TYPE",
  Status: "STATUS",
  LastScannedAt: "LAST_SCANNED_AT",
  UpdatedAt: "UPDATED_AT",
  CreatedAt: "CREATED_AT",
} as const;
export type SearchAssetsSortBy =
  (typeof SearchAssetsSortByEnum)[keyof typeof SearchAssetsSortByEnum];

export const SearchAssetsSortOrderEnum = {
  Asc: "ASC",
  Desc: "DESC",
} as const;
export type SearchAssetsSortOrder =
  (typeof SearchAssetsSortOrderEnum)[keyof typeof SearchAssetsSortOrderEnum];

export const SearchSourcesSortByEnum = {
  Name: "NAME",
  Type: "TYPE",
  Status: "STATUS",
  CreatedAt: "CREATED_AT",
  UpdatedAt: "UPDATED_AT",
  LastRunAt: "LAST_RUN_AT",
} as const;
export type SearchSourcesSortBy =
  (typeof SearchSourcesSortByEnum)[keyof typeof SearchSourcesSortByEnum];

export const SearchSourcesSortOrderEnum = {
  Asc: "ASC",
  Desc: "DESC",
} as const;
export type SearchSourcesSortOrder =
  (typeof SearchSourcesSortOrderEnum)[keyof typeof SearchSourcesSortOrderEnum];

export const AuditControllerListSortByEnum = {
  OccurredAt: "OCCURRED_AT",
  Actor: "ACTOR",
  Operation: "OPERATION",
  EntityType: "ENTITY_TYPE",
  Capability: "CAPABILITY",
} as const;
export type AuditControllerListSortByEnum =
  (typeof AuditControllerListSortByEnum)[keyof typeof AuditControllerListSortByEnum];

export const AuditControllerListSortOrderEnum = {
  Asc: "ASC",
  Desc: "DESC",
} as const;
export type AuditControllerListSortOrderEnum =
  (typeof AuditControllerListSortOrderEnum)[keyof typeof AuditControllerListSortOrderEnum];

export const TenantAccessControllerEventsSortByEnum = {
  OccurredAt: "OCCURRED_AT",
  Actor: "ACTOR",
  Action: "ACTION",
} as const;
export type TenantAccessControllerEventsSortByEnum =
  (typeof TenantAccessControllerEventsSortByEnum)[keyof typeof TenantAccessControllerEventsSortByEnum];

export const TenantAccessControllerEventsSortOrderEnum = {
  Asc: "ASC",
  Desc: "DESC",
} as const;
export type TenantAccessControllerEventsSortOrderEnum =
  (typeof TenantAccessControllerEventsSortOrderEnum)[keyof typeof TenantAccessControllerEventsSortOrderEnum];

export const AuditEventDtoChannelEnum = {
  Rest: "rest",
  Mcp: "mcp",
  Sql: "sql",
} as const;
export type AuditEventDtoChannelEnum =
  (typeof AuditEventDtoChannelEnum)[keyof typeof AuditEventDtoChannelEnum];

export type SearchAssetsPageInputDto = GeneratedSearchAssetsPageDto & {
  sortBy?: SearchAssetsSortBy;
  sortOrder?: SearchAssetsSortOrder;
};

export type SearchAssetsRequestInputDto = Omit<
  GeneratedSearchAssetsRequestDto,
  "page"
> & {
  page?: SearchAssetsPageInputDto;
};

export type SearchAssetsChartsRequestInputDto =
  GeneratedSearchAssetsChartsRequestDto;

export type SearchFindingsChartsRequestInputDto =
  GeneratedSearchFindingsChartsRequestDto;

export type SearchRunnersStatus =
  | "PENDING"
  | "RUNNING"
  | "COMPLETED"
  | "WARNING"
  | "ERROR";
export type SearchRunnersTriggerType =
  | "MANUAL"
  | "SCHEDULED"
  | "WEBHOOK"
  | "API";

export const SearchRunnersSortByEnum = {
  TriggeredAt: "TRIGGERED_AT",
  Status: "STATUS",
  SourceName: "SOURCE_NAME",
  DurationMs: "DURATION_MS",
  TotalFindings: "TOTAL_FINDINGS",
} as const;
export type SearchRunnersSortBy =
  (typeof SearchRunnersSortByEnum)[keyof typeof SearchRunnersSortByEnum];

export const SearchRunnersSortOrderEnum = {
  Asc: "ASC",
  Desc: "DESC",
} as const;
export type SearchRunnersSortOrder =
  (typeof SearchRunnersSortOrderEnum)[keyof typeof SearchRunnersSortOrderEnum];

export type SearchRunnersFiltersInputDto = {
  search?: string;
  sourceId?: string[];
  sourceType?: string[];
  status?: SearchRunnersStatus[];
  triggerType?: SearchRunnersTriggerType[];
  triggeredBy?: string[];
  triggeredAfter?: string | Date;
  triggeredBefore?: string | Date;
};

export type SearchRunnersPageInputDto = {
  skip?: number;
  limit?: number;
  sortBy?: SearchRunnersSortBy;
  sortOrder?: SearchRunnersSortOrder;
};

export type SearchRunnersRequestInputDto = {
  filters?: SearchRunnersFiltersInputDto;
  page?: SearchRunnersPageInputDto;
};

export type SearchRunnersResponseDto = {
  items: import("./generated/src/models").RunnerDto[];
  total: number;
  skip: number;
  limit: number;
};

export type SearchRunnersChartsRequestInputDto = {
  filters?: SearchRunnersFiltersInputDto;
  windowDays?: 7 | 30 | 90;
  options?: {
    topSourcesLimit?: number;
  };
};

// ── Runner Assets search ──────────────────────────────────────────────────────

export type RunnerAssetStatus =
  | "PENDING"
  | "PROCESSING"
  | "PROCESSED"
  | "SKIPPED"
  | "ERROR";

export const RunnerAssetStatusEnum = {
  Pending: "PENDING",
  Processing: "PROCESSING",
  Processed: "PROCESSED",
  Skipped: "SKIPPED",
  Error: "ERROR",
} as const;

export const SearchRunnerAssetsSortByEnum = {
  CreatedAt: "CREATED_AT",
  Status: "STATUS",
  StatusPriority: "STATUS_PRIORITY",
  AssetHash: "ASSET_HASH",
  CompletedAt: "COMPLETED_AT",
  FindingsTotal: "FINDINGS_TOTAL",
} as const;
export type SearchRunnerAssetsSortBy =
  (typeof SearchRunnerAssetsSortByEnum)[keyof typeof SearchRunnerAssetsSortByEnum];

export const SearchRunnerAssetsSortOrderEnum = {
  Asc: "ASC",
  Desc: "DESC",
} as const;
export type SearchRunnerAssetsSortOrder =
  (typeof SearchRunnerAssetsSortOrderEnum)[keyof typeof SearchRunnerAssetsSortOrderEnum];

export type SearchRunnerAssetsFiltersInputDto = {
  runnerId: string;
  status?: RunnerAssetStatus[];
  search?: string;
};

export type SearchRunnerAssetsPageInputDto = {
  skip?: number;
  limit?: number;
  sortBy?: SearchRunnerAssetsSortBy;
  sortOrder?: SearchRunnerAssetsSortOrder;
};

export type SearchRunnerAssetsRequestInputDto = {
  filters: SearchRunnerAssetsFiltersInputDto;
  page?: SearchRunnerAssetsPageInputDto;
};

export type RunnerAssetItemDto = {
  runnerId: string;
  assetHash: string;
  status: RunnerAssetStatus;
  startedAt: string | null;
  completedAt: string | null;
  errorMessage: string | null;
  textExtractionStatus:
    | "NOT_APPLICABLE"
    | "EXTRACTED"
    | "EMPTY"
    | "ENGINE_UNAVAILABLE"
    | "ZERO_FRAMES"
    | "FAILED"
    | null;
  createdAt: string;
  findingsTotal: number | null;
  findingsBySeverity: Record<string, number> | null;
  findingsByDetector: Record<string, Record<string, number>> | null;
  asset: import("./generated/src/models").AssetListItemDto | null;
};

export type SearchRunnerAssetsResponseDto = {
  items: RunnerAssetItemDto[];
  total: number;
  skip: number;
  limit: number;
};

// ─────────────────────────────────────────────────────────────────────────────

export type AssistantContextKey =
  | "source.create"
  | "source.edit"
  | "detector.create"
  | "detector.edit"
  | "fingerprints.tune"
  | "inquiry.create"
  | "inquiry.manage"
  | "case.create"
  | "case.manage"
  | "app.global";

export type AssistantChatMessage = {
  role: "user" | "assistant";
  content: string;
};

export type AssistantValidationState = {
  isValid: boolean;
  missingFields: string[];
  errors: string[];
};

export type AssistantPageContext = {
  key: AssistantContextKey;
  route: string;
  title: string;
  entityId?: string | null;
  values: Record<string, unknown>;
  schema?: Record<string, unknown> | null;
  validation: AssistantValidationState;
  metadata?: Record<string, unknown>;
};

export type AssistantPendingConfirmation = {
  tool: string;
  input: Record<string, unknown>;
  title: string;
  detail: string;
  /** "client" means the browser executes it on confirm (a notebook run). */
  runtime?: "mcp" | "client";
};

/** The one operation the assistant proposes that the browser executes. */
export const RUN_NOTEBOOK_TOOL = "run_notebook";

export type AssistantFieldPatch = {
  path: string;
  value: unknown;
};

export type AssistantUiAction =
  | {
      type: "show_toast";
      tone?: "info" | "success" | "error";
      title: string;
      description?: string;
    }
  | {
      type: "patch_fields";
      patches: AssistantFieldPatch[];
    }
  | {
      type: "navigate";
      route: string;
    }
  | {
      type: "sync_source";
      sourceId: string;
      values: Record<string, unknown>;
      schedule?: {
        enabled: boolean;
        cron?: string;
        timezone?: string;
      };
    }
  | {
      type: "sync_detector";
      detectorId: string;
      values: Record<string, unknown>;
    }
  | {
      type: "sync_metric";
      metricId: string;
      values: Record<string, unknown>;
    }
  | {
      type: "notebook_edit";
      operations: AssistantNotebookOperation[];
      summary?: string;
    }
  | {
      type: "set_detectors";
      detectors: Array<{
        type: string;
        enabled?: boolean;
        config?: Record<string, unknown>;
      }>;
    }
  | {
      type: "attach_result";
      kind: "source_test" | "detector_train" | "operation";
      title: string;
      payload: Record<string, unknown>;
    };

/** One edit the assistant makes to a CUSTOM source's notebook. */
export type AssistantNotebookOperation =
  | { op: "set_cell"; cellId: string; source: string }
  | {
      op: "insert_cell";
      cellType?: "code" | "markdown";
      source?: string;
      afterCellId?: string | null;
    }
  | { op: "delete_cell"; cellId: string };

export type AssistantToolCallSummary = {
  name: string;
  status: "success" | "error";
  detail: string;
};

export type AssistantChatRequest = {
  messages: AssistantChatMessage[];
  context: AssistantPageContext;
  pendingConfirmation?: AssistantPendingConfirmation | null;
  confirmationDecision?: "confirm" | "cancel" | null;
};

export type AssistantChatResponse = {
  reply: string;
  actions: AssistantUiAction[];
  pendingConfirmation: AssistantPendingConfirmation | null;
  toolCalls: AssistantToolCallSummary[];
};

export type AssistantParsedUpload = {
  fileName: string;
  fileType: string;
  bytes: number;
  summary: string;
  truncated: boolean;
  rowCount?: number;
  lineCount?: number;
  columns?: string[];
  sampleRows?: Record<string, string>[];
  topLevelKeys?: string[];
  jsonPreview?: string;
  textPreview?: string;
};

export type RunnersChartsTotalsDto = {
  totalRuns: number;
  running: number;
  queued: number;
  completed: number;
  warning: number;
  failed: number;
};

export type RunnersChartsTopSourceDto = {
  sourceId: string;
  sourceName: string;
  runs: number;
  findings: number;
  assets: number;
};

export type SearchRunnersChartsResponseDto = {
  totals: RunnersChartsTotalsDto;
  timeline: RunnersChartsTimelineBucketDto[];
  topSources: RunnersChartsTopSourceDto[];
};

export type SourceScheduleDto = {
  enabled: boolean;
  cron: string | null;
  timezone: string | null;
};

export const CustomDetectorMethodEnum = {
  Ruleset: "RULESET",
  Classifier: "CLASSIFIER",
  Entity: "ENTITY",
} as const;
export type CustomDetectorMethod =
  (typeof CustomDetectorMethodEnum)[keyof typeof CustomDetectorMethodEnum];

export const CustomDetectorTrainingStatusEnum = {
  Pending: "PENDING",
  Running: "RUNNING",
  Succeeded: "SUCCEEDED",
  Failed: "FAILED",
} as const;
export type CustomDetectorTrainingStatus =
  (typeof CustomDetectorTrainingStatusEnum)[keyof typeof CustomDetectorTrainingStatusEnum];

export const ExtractionMethodEnum = {
  Regex: "REGEX",
  Gliner: "GLINER",
  ClassifierGliner: "CLASSIFIER_GLINER",
} as const;
export type ExtractionMethod =
  (typeof ExtractionMethodEnum)[keyof typeof ExtractionMethodEnum];

export type CustomDetectorTrainingRunDto = {
  id: string;
  customDetectorId: string;
  sourceId?: string | null;
  status: CustomDetectorTrainingStatus;
  strategy?: string | null;
  startedAt: string;
  completedAt?: string | null;
  durationMs?: number | null;
  trainedExamples?: number | null;
  positiveExamples?: number | null;
  negativeExamples?: number | null;
  metrics?: Record<string, unknown> | null;
  modelArtifactPath?: string | null;
  configHash?: string | null;
  errorMessage?: string | null;
  createdAt: string;
  updatedAt: string;
};

/** What a column holds when a custom detector finds something in it. */
export { DetectorColumnClassification } from "./generated/src/models/DetectorColumnClassification";

export type CustomDetectorResponseDto = {
  id: string;
  key: string;
  name: string;
  description?: string | null;
  method: CustomDetectorMethod;
  isActive: boolean;
  version: number;
  config: Record<string, unknown>;
  lastTrainedAt?: string | null;
  lastTrainingSummary?: Record<string, unknown> | null;
  aiProviderConfigId?: string | null;
  latestTrainingRun?: CustomDetectorTrainingRunDto | null;
  findingsCount: number;
  sourcesUsingCount: number;
  sourcesWithFindingsCount: number;
  recentSourceNames: string[];
  sourcesUsing: Array<{ id: string; name: string }>;
  /** Null classifies nothing. */
  columnClassification: DetectorColumnClassification | null;
  /** What it protects for a finding about the whole table; empty: all. */
  classifiedColumns: string[];
  /** Code (CODE_DETECTOR) and decision (DECISION) detectors: names of the write-only secrets. */
  secretKeys?: string[];
  createdAt: string;
  updatedAt: string;
};

export type CreateCustomDetectorDto = {
  name: string;
  key?: string;
  description?: string;
  method: CustomDetectorMethod;
  isActive?: boolean;
  config: Record<string, unknown>;
  columnClassification?: DetectorColumnClassification | null;
  classifiedColumns?: string[];
};

export type UpdateCustomDetectorDto = {
  name?: string;
  key?: string;
  description?: string;
  method?: CustomDetectorMethod;
  isActive?: boolean;
  config?: Record<string, unknown>;
  columnClassification?: DetectorColumnClassification | null;
  classifiedColumns?: string[];
};

export type TrainCustomDetectorDto = {
  sourceId?: string;
};

export type CustomDetectorExampleDto = {
  name: string;
  description: string;
  method: CustomDetectorMethod;
  config: Record<string, unknown>;
};

export type ParsedTrainingExampleDto = {
  label: string;
  text: string;
  accepted: boolean;
  source: string;
  lineNumber?: number;
};

export type ParseTrainingExamplesResponseDto = {
  format: string;
  totalRows: number;
  importedRows: number;
  skippedRows: number;
  warnings: string[];
  examples: ParsedTrainingExampleDto[];
  availableColumns?: string[];
  detectedLabelColumn?: string;
  detectedTextColumn?: string;
  skippedReasons?: {
    missingLabel: number;
    missingText: number;
    duplicates: number;
  };
};

export type PipelineResultEntitySpan = {
  value: string;
  confidence: number;
  start?: number;
  end?: number;
  severity?: string;
};

export type PipelineResultClassificationOutcome = {
  label: string;
  confidence: number;
};

export type PipelineResult = {
  entities?: Record<string, PipelineResultEntitySpan[]>;
  classification?: Record<string, PipelineResultClassificationOutcome>;
  metadata?: Record<string, unknown>;
};

export type CustomDetectorExtractionDto = {
  id: string;
  findingId: string;
  customDetectorId: string | null;
  customDetectorKey: string;
  sourceId: string;
  assetId: string;
  runnerId: string | null;
  detectorVersion: number;
  pipelineResult: PipelineResult;
  extractedAt: string;
  createdAt: string;
};

export type ExtractionFieldCoverageDto = {
  field: string;
  total: number;
  populated: number;
  rate: number;
};

export type ExtractionCoverageDto = {
  customDetectorId: string;
  totalExtractions?: number;
  fields?: ExtractionFieldCoverageDto[];
  customDetectorKey?: string;
  totalFindings?: number;
  findingsWithExtraction?: number;
  coverageRate?: number;
  fieldCoverage?: ExtractionFieldCoverageDto[];
};

export type SearchExtractionsParamsDto = {
  sourceId?: string;
  assetId?: string;
  populatedField?: string;
  skip?: number;
  limit?: number;
};

export type SearchExtractionsResponseDto = {
  items: CustomDetectorExtractionDto[];
  total: number;
};

// ── Test Scenarios ──────────────────────────────────────────────────────────

export type TestResultStatus = "PASS" | "FAIL" | "ERROR";
export type TestTrigger = "MANUAL" | "CI" | "ASSISTANT";

export type TestResultDto = {
  id: string;
  scenarioId: string;
  status: TestResultStatus;
  actualOutput: Record<string, unknown>;
  errorMessage?: string | null;
  durationMs?: number | null;
  detectorVersion: number;
  triggeredBy: TestTrigger;
  createdAt: string;
};

/**
 * A whole asset for a code detector (CODE_DETECTOR) test: what asset.name,
 * asset.kind, asset.metadata, asset.text(), asset.pages() and asset.rows()
 * return inside detect().
 */
export type AssetFixtureDto = {
  name: string;
  kind?: string;
  mime_type?: string;
  url?: string;
  metadata?: Record<string, unknown>;
  text?: string;
  pages?: string[];
  rows?: Array<Record<string, unknown>>;
};

export type TestScenarioDto = {
  id: string;
  detectorId: string;
  name: string;
  description?: string | null;
  inputText: string;
  inputAsset?: AssetFixtureDto | null;
  expectedOutcome: Record<string, unknown>;
  lastResult: TestResultDto | null;
  createdAt: string;
  updatedAt: string;
};

export type CreateTestScenarioDto = {
  name: string;
  description?: string;
  /** Required unless inputAsset is given (code detectors only). */
  inputText?: string;
  inputAsset?: AssetFixtureDto;
  expectedOutcome: Record<string, unknown>;
};

export type RunTestsResponseDto = {
  detectorId: string;
  triggeredBy: TestTrigger;
  results: Array<{
    scenario: TestScenarioDto;
    result: TestResultDto;
  }>;
  summary: {
    total: number;
    passed: number;
    failed: number;
    errored: number;
  };
};

// Import API classes for the client
import { SourcesApi } from "./generated/src/apis/SourcesApi";
import { NotebooksApi } from "./generated/src/apis/NotebooksApi";
import { DataQueryApi } from "./generated/src/apis/DataQueryApi";
import { GovernanceApi } from "./generated/src/apis/GovernanceApi";
import { SQLConnectionsApi } from "./generated/src/apis/SQLConnectionsApi";
import { AccessRequestsApi } from "./generated/src/apis/AccessRequestsApi";
import { SharedDatasetsApi } from "./generated/src/apis/SharedDatasetsApi";
import { DataRequestsApi } from "./generated/src/apis/DataRequestsApi";
import { AIApi } from "./generated/src/apis/AIApi";
import { AssetsApi } from "./generated/src/apis/AssetsApi";
import { HealthApi } from "./generated/src/apis/HealthApi";
import { RunnersApi } from "./generated/src/apis/RunnersApi";
import { FindingsApi } from "./generated/src/apis/FindingsApi";
import { CustomDetectorsApi } from "./generated/src/apis/CustomDetectorsApi";
import { NotificationsApi } from "./generated/src/apis/NotificationsApi";
import { InstanceSettingsApi } from "./generated/src/apis/InstanceSettingsApi";
import { SettingsApi } from "./generated/src/apis/SettingsApi";
import { AIProviderConfigsApi } from "./generated/src/apis/AIProviderConfigsApi";
import { CasesApi } from "./generated/src/apis/CasesApi";
import { CaseBoardApi } from "./generated/src/apis/CaseBoardApi";
import { InquiriesApi } from "./generated/src/apis/InquiriesApi";
import { GraphApi } from "./generated/src/apis/GraphApi";
import { ExploreApi } from "./generated/src/apis/ExploreApi";
import { ThreadsApi } from "./generated/src/apis/ThreadsApi";
import { AutopilotApi } from "./generated/src/apis/AutopilotApi";
import { CorrelationApi } from "./generated/src/apis/CorrelationApi";
import { CorrelationReviewApi } from "./generated/src/apis/CorrelationReviewApi";
import { EmbeddingsApi } from "./generated/src/apis/EmbeddingsApi";
import { GlossaryApi } from "./generated/src/apis/GlossaryApi";
import { WorkerQueuesApi } from "./generated/src/apis/WorkerQueuesApi";
import { IdentityApi } from "./generated/src/apis/IdentityApi";
import { AccessApi } from "./generated/src/apis/AccessApi";
import { PlatformApi } from "./generated/src/apis/PlatformApi";
import { MCPApi } from "./generated/src/apis/MCPApi";
import { WebhooksApi } from "./generated/src/apis/WebhooksApi";

// Determine the correct base URL
// In browser: use relative path /api which is proxied by Next.js
// In Node.js (SSR): use direct API URL
function normalizeAbsoluteUrl(value?: string | null): string | null {
  const trimmed = value?.trim();
  if (!trimmed) {
    return null;
  }

  return /^https?:\/\//i.test(trimmed) ? trimmed.replace(/\/+$/, "") : null;
}

function getServerApiBaseUrl(): string {
  const configured =
    normalizeAbsoluteUrl(process.env.INTERNAL_API_URL) ||
    normalizeAbsoluteUrl(process.env.API_URL) ||
    normalizeAbsoluteUrl(process.env.NEXT_PUBLIC_API_URL);

  return configured || "http://127.0.0.1:8000";
}

function getBaseUrl(): string {
  if (typeof window !== "undefined") {
    return process.env.NEXT_PUBLIC_API_URL || "/api";
  }

  return getServerApiBaseUrl();
}

/**
 * App-route first segments that are never a namespace slug. The web app serves
 * every tenant page under `/<slug>/…`, so anything else at the top level is a
 * global route and must not be namespace-prefixed.
 */
const RESERVED_ROUTE_PREFIXES = new Set([
  "api",
  "namespaces",
  "remote", // reserved: previously the embedded remote-workspace browser
  "docs",
  "health",
  "ping",
  "_next",
  "classifyre-usr", // analytics proxy route
  "sitemap", // per-namespace child sitemaps (/sitemap/<ns>/<file>.xml)
  "iam", // identity server, on the same host (helm iam.path)
  "tenant", // the caller's tenant (API, not workspace-scoped)
  "platform", // operators' tenants (API) and the /platform page
  "account", // the signed-in person's own pages (/account/mcp)
  "mcp", // the tenant MCP endpoint
]);

/**
 * Locale segments the web app may put ahead of the namespace
 * (`/de/acme/findings`). Mirrors `LOCALES` in
 * `apps/web/lib/locale-detection.ts`; a workspace can never be named one of
 * these, so a leading locale is unambiguous.
 */
const LOCALE_PREFIXES = new Set(["en", "de"]);

/**
 * The namespace slug encoded in an app pathname, or undefined when the path is
 * outside any namespace (landing page, `/namespaces/categories`, or a static
 * file).
 */
export function namespaceSlugFromPath(
  pathname: string | null | undefined,
): string | undefined {
  const segments = pathname?.split("/").filter(Boolean) ?? [];
  // A locale prefix sits ahead of the tenant; skipping it (rather than
  // bailing out) is what keeps every API call under `/de/…` scoped correctly.
  const first =
    segments[0] && LOCALE_PREFIXES.has(segments[0]) ? segments[1] : segments[0];
  if (!first) return undefined;
  const decoded = decodeURIComponent(first);
  if (RESERVED_ROUTE_PREFIXES.has(decoded)) return undefined;
  // A dot means a file, not a route segment (`/index.html`, `/favicon.ico`).
  if (decoded.includes(".")) return undefined;
  return decoded;
}

// The active namespace (tenant) slug. Every REST call is rewritten to
// `<basePath>/<slug>/<path>` so the API resolves the tenant from the leading
// path segment (the same contract the CLI and MCP use). Set by the web app's
// NamespaceProvider from the current route; unset outside a namespace (e.g. the
// landing page and the /namespaces registry endpoints, which must NOT be
// prefixed).
let activeNamespaceSlug: string | undefined;

export function setActiveNamespaceSlug(slug: string | undefined): void {
  activeNamespaceSlug = slug || undefined;
}

/**
 * The tenant every request is scoped to.
 *
 * In the browser the URL — not the registered value — is the source of truth,
 * because React runs effect *cleanups* for the whole tree before any newly
 * mounted child's effect. On a remount, NamespaceProvider's cleanup clears the
 * registered slug first, so a table firing its fetch from a mount effect would
 * otherwise build an unprefixed URL and get `Unknown namespace 'search'`.
 */
export function getActiveNamespaceSlug(): string | undefined {
  if (activeNamespaceSlug) return activeNamespaceSlug;
  if (typeof window === "undefined") return undefined;
  return namespaceSlugFromPath(window.location.pathname);
}

/**
 * API base for hand-written `fetch` calls that bypass the generated client:
 * the configured URL, or the `/api` proxy.
 */
export function getApiBaseUrl(): string {
  return getBaseUrl().replace(/\/+$/, "");
}

/**
 * {@link getApiBaseUrl} with the active tenant appended (`<base>/<slug>`), which
 * is what every namespace-scoped endpoint expects. Falls back to the bare base
 * outside a namespace.
 */
export function getNamespacedApiBaseUrl(): string {
  const base = getApiBaseUrl();
  const slug = getActiveNamespaceSlug();
  return slug ? `${base}/${slug}` : base;
}

/** Requests to these top-level paths are never namespace-scoped. */
function isReservedApiPath(pathAfterBase: string): boolean {
  const first = pathAfterBase.replace(/^\/+/, "").split("/")[0] ?? "";
  return (
    first === "namespaces" ||
    first === "tenant" ||
    first === "health" ||
    first === "ping"
  );
}

// API configuration
function createConfiguration(baseUrl?: string): Configuration {
  const basePath = baseUrl || getBaseUrl();
  const trimmedBase = basePath.replace(/\/+$/, "");

  return new Configuration({
    basePath,
    // Every generated endpoint inherits the transient-failure retry policy.
    fetchApi: resilientFetch,
    middleware: [
      {
        pre: async (context) => {
          const slug = getActiveNamespaceSlug();
          if (!slug || !context.url.startsWith(basePath)) return;
          const rest = context.url.slice(basePath.length);
          const normalized = rest.startsWith("/") ? rest : `/${rest}`;
          if (isReservedApiPath(normalized)) return;
          return {
            url: `${trimmedBase}/${slug}${normalized}`,
            init: context.init,
          };
        },
      },
    ],
  });
}

// Namespace (tenant) registry. Hand-written (not in the OpenAPI spec) and
// deliberately NOT namespace-prefixed — these run against the `public` registry.
/** One external link shown on a workspace card. Both fields are mandatory. */
export interface NamespaceExternalLink {
  id: string;
  title: string;
  url: string;
}

/** A link as sent to the API; the id is assigned server-side when omitted. */
export interface NamespaceExternalLinkInput {
  id?: string;
  title: string;
  url: string;
}

/** A workspace category. Flat, shared across all workspaces. */
export interface NamespaceCategory {
  id: string;
  title: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
  workspaceCount: number;
  /** The built-in fallback category; it cannot be deleted. */
  isDefault: boolean;
}

export interface CreateNamespaceCategoryInput {
  title: string;
  description?: string | null;
}

export interface UpdateNamespaceCategoryInput {
  title?: string;
  description?: string | null;
}

export interface Namespace {
  id: string;
  name: string;
  slug: string;
  schemaName: string;
  description: string | null;
  thumbnail: string | null;
  /**
   * True while the workspace is paused: background activity is stopped and
   * new mutating API calls are rejected with 409. Reads keep working.
   */
  paused: boolean;
  /** When the workspace was paused; null while running. */
  pausedAt: string | null;
  /** Operator note recorded at pause time; null when unset. */
  pausedReason: string | null;
  /**
   * Read-only for everyone of the tenant without a grant on it, and for
   * people who have not signed in when it is in the first tenant.
   */
  public: boolean;
  settings: Record<string, unknown>;
  /** Ordered external links shown on the workspace card. */
  externalLinks: NamespaceExternalLink[];
  /** Categories this workspace is filed under; never empty. */
  categoryIds: string[];
  createdAt: string;
  updatedAt: string;
  lastOpenedAt: string | null;
  /** What the caller may do in this workspace (from the list). */
  capabilities?: string[];
}

export interface CreateNamespaceInput {
  name: string;
  slug?: string;
  description?: string;
  /** Base64 image data URI (`data:image/...;base64,...`), max 2 MB. */
  thumbnail?: string;
  externalLinks?: NamespaceExternalLinkInput[];
  /** Defaults to the built-in default category when omitted or empty. */
  categoryIds?: string[];
  /** With sign-in: the group of your tenant that owns the workspace (required then). */
  ownerGroupId?: string;
}

/** A group you may create workspaces for (`GET /namespaces/owning-groups`). */
export interface OwningGroup {
  id: string;
  name: string;
  path: string;
}

export interface UpdateNamespaceInput {
  name?: string;
  slug?: string;
  description?: string;
  /** Base64 image data URI to set, or `null` to clear the thumbnail. */
  thumbnail?: string | null;
  /**
   * Pause (`true`) or resume (`false`) the workspace. Omit to leave the
   * pause state untouched.
   */
  paused?: boolean;
  /** Make it public or private again; needs `workspace.publish`. */
  public?: boolean;
  /**
   * Operator note stored alongside the pause. `null`/empty clears it.
   * Omit to leave it untouched.
   */
  pausedReason?: string | null;
  /** Replaces the whole link array. Omit to leave links untouched. */
  externalLinks?: NamespaceExternalLinkInput[];
  /** Replaces the category set; empty falls back to the default category. */
  categoryIds?: string[];
}

/** Per-namespace source rollups for the workspace directory cards. */
export interface NamespaceStats {
  id: string;
  totalSources: number;
  failingSources: number;
  /** Sources with RUNNING runner status. Optional for back-compat; treat missing as 0. */
  runningSources?: number;
  /** Sources with PENDING runner status. Optional for back-compat; treat missing as 0. */
  pendingSources?: number;
}

class NamespacesApi {
  constructor(private readonly basePath: string) {}

  private url(suffix = ""): string {
    return `${this.basePath.replace(/\/+$/, "")}/namespaces${suffix}`;
  }

  /**
   * The API returns `thumbnail` as a root-relative path to its streaming
   * endpoint; resolve it against the API base so <img>/next-image can load it
   * cross-origin (the web app is served from a different origin).
   */
  private absolutizeThumbnail(ns: Namespace): Namespace {
    if (ns.thumbnail && ns.thumbnail.startsWith("/")) {
      return {
        ...ns,
        thumbnail: `${this.basePath.replace(/\/+$/, "")}${ns.thumbnail}`,
      };
    }
    return ns;
  }

  async list(): Promise<Namespace[]> {
    const res = await resilientFetch(this.url(), { cache: "no-store" });
    if (!res.ok) throw new Error(`Failed to list namespaces (${res.status})`);
    const namespaces = (await res.json()) as Namespace[];
    return namespaces.map((ns) => this.absolutizeThumbnail(ns));
  }

  async stats(): Promise<NamespaceStats[]> {
    const res = await resilientFetch(this.url("/stats"), { cache: "no-store" });
    if (!res.ok)
      throw new Error(`Failed to load namespace stats (${res.status})`);
    return (await res.json()) as NamespaceStats[];
  }

  async get(id: string): Promise<Namespace> {
    const res = await resilientFetch(this.url(`/${encodeURIComponent(id)}`), {
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Failed to load namespace (${res.status})`);
    return this.absolutizeThumbnail((await res.json()) as Namespace);
  }

  /** Groups you may create workspaces for. */
  async owningGroups(): Promise<OwningGroup[]> {
    const res = await resilientFetch(this.url("/owning-groups"));
    if (!res.ok)
      throw new Error(`Failed to load owning groups (${res.status})`);
    return (await res.json()) as OwningGroup[];
  }

  async create(input: CreateNamespaceInput): Promise<Namespace> {
    const res = await resilientFetch(this.url(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    if (!res.ok) {
      let message = `Failed to create namespace (${res.status})`;
      try {
        const body = (await res.json()) as { message?: string };
        if (body?.message) message = body.message;
      } catch {
        // keep default
      }
      throw new Error(message);
    }
    return this.absolutizeThumbnail((await res.json()) as Namespace);
  }

  async update(id: string, input: UpdateNamespaceInput): Promise<Namespace> {
    const res = await resilientFetch(this.url(`/${encodeURIComponent(id)}`), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    if (!res.ok) {
      let message = `Failed to update namespace (${res.status})`;
      try {
        const body = (await res.json()) as { message?: string };
        if (body?.message) message = body.message;
      } catch {
        // keep default
      }
      throw new Error(message);
    }
    return this.absolutizeThumbnail((await res.json()) as Namespace);
  }

  async remove(id: string): Promise<void> {
    const res = await resilientFetch(this.url(`/${id}`), { method: "DELETE" });
    if (!res.ok && res.status !== 204) {
      throw new Error(`Failed to delete namespace (${res.status})`);
    }
  }

  // Categories live under /namespaces/categories rather than a top-level route:
  // `namespaces` is already a reserved (non-namespace-prefixed) path segment, so
  // nesting them keeps the registry's routing exemption intact.

  async listCategories(): Promise<NamespaceCategory[]> {
    const res = await resilientFetch(this.url("/categories"), {
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Failed to load categories (${res.status})`);
    return (await res.json()) as NamespaceCategory[];
  }

  async createCategory(
    input: CreateNamespaceCategoryInput,
  ): Promise<NamespaceCategory> {
    const res = await resilientFetch(this.url("/categories"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    if (!res.ok) throw new Error(await errorMessage(res, "create category"));
    return (await res.json()) as NamespaceCategory;
  }

  async updateCategory(
    id: string,
    input: UpdateNamespaceCategoryInput,
  ): Promise<NamespaceCategory> {
    const res = await resilientFetch(
      this.url(`/categories/${encodeURIComponent(id)}`),
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      },
    );
    if (!res.ok) throw new Error(await errorMessage(res, "update category"));
    return (await res.json()) as NamespaceCategory;
  }

  async removeCategory(id: string): Promise<void> {
    const res = await resilientFetch(
      this.url(`/categories/${encodeURIComponent(id)}`),
      { method: "DELETE" },
    );
    if (!res.ok && res.status !== 204) {
      throw new Error(await errorMessage(res, "delete category"));
    }
  }
}

/**
 * One storage dataset of a workspace: row estimate and byte size for a group
 * of tables. `cleanupKey` is null for protected datasets (sources, findings,
 * assets, cases, inquiries, glossary), which are measured but never wiped.
 */
export interface MaintenanceDatasetStat {
  /** Stable dataset key for display (`sources`, `scans`, …). */
  key: string;
  cleanupKey: string | null;
  tables: string[];
  rowsEstimate: number;
  sizeBytes: number;
  cleanable: boolean;
}

/** Workspace storage overview for the Cleanup tab. */
export interface MaintenanceOverview {
  schemaSizeBytes: number;
  bossSchemaSizeBytes: number;
  datasets: MaintenanceDatasetStat[];
  /** Schema tables no dataset lists (configuration, migrations, ...). */
  unlistedTables: string[];
  unlistedSizeBytes: number;
  /** Pending/running scans right now; cleaning while non-zero races workers. */
  activeJobs: number;
}

/** Result of wiping one cleanable dataset. */
export interface MaintenanceCleanupResult {
  key: string;
  /** Rows removed per table (or job state). */
  deleted: Record<string, number>;
  /** Work deliberately left alone (running scans, live queue jobs, ...). */
  skipped: Record<string, number>;
  durationMs: number;
}

/** Immediate answer when a cleanup run starts (HTTP 202). */
export interface MaintenanceCleanupStarted {
  runId: string;
  key: string;
  status: "running";
}

/** Pollable progress of a cleanup run. */
export interface MaintenanceCleanupProgress {
  runId: string;
  key: string;
  status: "running" | "done" | "failed";
  /** Planner guess at start (approximate); null when unknowable. */
  totalEstimate: number | null;
  /** Rows actually removed so far. */
  processed: number;
  currentTable: string | null;
  tablesTotal: number;
  tablesDone: number;
  /** What the run is doing when it is not draining a table (waiting, dropping indexes). */
  note?: string | null;
  result?: MaintenanceCleanupResult;
  error?: string;
}

/** A workspace feature switch (Settings → Cleanup › Features). */
export type WorkspaceFeatureKey = "embeddings" | "duplicates" | "entities";

/** One feature switch: its state, the data it owns and the queues it holds. */
export interface WorkspaceFeatureState {
  key: WorkspaceFeatureKey;
  enabled: boolean;
  /** How it was turned off: data kept (a pause) or deleted. Null while on. */
  disabledMode: "kept" | "deleted" | null;
  /** When the switch last moved; null if it never did. */
  changedAt: string | null;
  /** The deployment default where one exists (embeddings); null otherwise. */
  deploymentDefault: boolean | null;
  /** The cleanup dataset this feature produces, measured live. */
  dataset: string;
  dataRows: number;
  dataBytes: number;
  tables: string[];
  /** Queues held paused while the feature is off (shown in the Workers tab). */
  heldQueues: string[];
  /** A cleanup of this feature's data running right now, if any. */
  cleanupRunId: string | null;
}

export interface WorkspaceFeaturesOverview {
  features: WorkspaceFeatureState[];
}

/** Answer of turning a feature on or off. */
export interface SetWorkspaceFeatureResult {
  feature: WorkspaceFeatureState;
  /** The run deleting the feature's data; poll `cleanupProgress(runId)`. */
  cleanupRunId: string | null;
  /** Duplicate detection turned back on: its catch-up recompute was queued. */
  recomputeScheduled: boolean;
  note: string;
}

class MaintenanceApi {
  // Hand-written fetches bypass the generated client's slug middleware, so
  // the namespace is appended here via getNamespacedApiBaseUrl (the same
  // helper the hand-written search/* calls use).
  private url(suffix = ""): string {
    return `${getNamespacedApiBaseUrl()}/maintenance${suffix}`;
  }

  async overview(): Promise<MaintenanceOverview> {
    const res = await resilientFetch(this.url("/overview"), {
      cache: "no-store",
    });
    if (!res.ok)
      throw new Error(await errorMessage(res, "load storage overview"));
    return (await res.json()) as MaintenanceOverview;
  }

  async startCleanup(key: string): Promise<MaintenanceCleanupStarted> {
    const res = await resilientFetch(
      this.url(`/cleanup/${encodeURIComponent(key)}`),
      { method: "POST" },
    );
    if (!res.ok) throw new Error(await errorMessage(res, "clean up storage"));
    return (await res.json()) as MaintenanceCleanupStarted;
  }

  async cleanupProgress(runId: string): Promise<MaintenanceCleanupProgress> {
    const res = await resilientFetch(
      this.url(`/cleanup/runs/${encodeURIComponent(runId)}`),
      { cache: "no-store" },
    );
    if (!res.ok)
      throw new Error(await errorMessage(res, "poll cleanup progress"));
    return (await res.json()) as MaintenanceCleanupProgress;
  }

  async features(): Promise<WorkspaceFeaturesOverview> {
    const res = await resilientFetch(this.url("/features"), {
      cache: "no-store",
    });
    if (!res.ok)
      throw new Error(await errorMessage(res, "load feature switches"));
    return (await res.json()) as WorkspaceFeaturesOverview;
  }

  /**
   * Turn a feature on or off. `deleteData` (only when turning off, or for a
   * feature already off) also wipes its data in the background.
   */
  async setFeature(
    key: WorkspaceFeatureKey,
    input: { enabled: boolean; deleteData?: boolean },
  ): Promise<SetWorkspaceFeatureResult> {
    const res = await resilientFetch(
      this.url(`/features/${encodeURIComponent(key)}`),
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      },
    );
    if (!res.ok) throw new Error(await errorMessage(res, "change feature"));
    return (await res.json()) as SetWorkspaceFeatureResult;
  }
}

/** The API's own error message when it sent one, else a generic fallback. */
async function errorMessage(res: Response, action: string): Promise<string> {
  try {
    const body = (await res.json()) as { message?: string };
    if (body?.message) return body.message;
  } catch {
    // fall through to the status-only message
  }
  return `Failed to ${action} (${res.status})`;
}

// API client singleton
class ApiClient {
  private config: Configuration;

  public sources: SourcesApi;
  public notebooks: NotebooksApi;
  public dataQuery: DataQueryApi;
  public governance: GovernanceApi;
  public sqlConnections: SQLConnectionsApi;
  public accessRequests: AccessRequestsApi;
  public sharedDatasets: SharedDatasetsApi;
  public dataRequests: DataRequestsApi;
  public ai: AIApi;
  public assets: AssetsApi;
  public health: HealthApi;
  public runners: RunnersApi;
  public findings: FindingsApi;
  public customDetectors: CustomDetectorsApi;
  public notifications: NotificationsApi;
  public instanceSettings: InstanceSettingsApi;
  public deploymentSettings: SettingsApi;
  public aiProviderConfigs: AIProviderConfigsApi;
  public cases: CasesApi;
  public caseBoard: CaseBoardApi;
  public inquiries: InquiriesApi;
  public graph: GraphApi;
  public explore: ExploreApi;
  public threads: ThreadsApi;
  public autopilot: AutopilotApi;
  public correlation: CorrelationApi;
  public correlationReview: CorrelationReviewApi;
  public embeddings: EmbeddingsApi;
  public glossary: GlossaryApi;
  public workerQueues: WorkerQueuesApi;
  public namespaces: NamespacesApi;
  public maintenance: MaintenanceApi;
  public identity: IdentityApi;
  public access: AccessApi;
  public platform: PlatformApi;
  /** Tenant MCP: tokens and connection details for the whole tenant. */
  public mcp: MCPApi;
  public webhooks: WebhooksApi;

  constructor(baseUrl?: string) {
    this.config = createConfiguration(baseUrl);
    this.namespaces = new NamespacesApi(this.config.basePath);

    this.sources = new SourcesApi(this.config);
    this.notebooks = new NotebooksApi(this.config);
    this.dataQuery = new DataQueryApi(this.config);
    this.governance = new GovernanceApi(this.config);
    this.sqlConnections = new SQLConnectionsApi(this.config);
    this.accessRequests = new AccessRequestsApi(this.config);
    this.sharedDatasets = new SharedDatasetsApi(this.config);
    this.dataRequests = new DataRequestsApi(this.config);
    this.ai = new AIApi(this.config);
    this.assets = new AssetsApi(this.config);
    this.health = new HealthApi(this.config);
    this.runners = new RunnersApi(this.config);
    this.findings = new FindingsApi(this.config);
    this.customDetectors = new CustomDetectorsApi(this.config);
    this.notifications = new NotificationsApi(this.config);
    this.instanceSettings = new InstanceSettingsApi(this.config);
    this.deploymentSettings = new SettingsApi(this.config);
    this.aiProviderConfigs = new AIProviderConfigsApi(this.config);
    this.cases = new CasesApi(this.config);
    this.caseBoard = new CaseBoardApi(this.config);
    this.inquiries = new InquiriesApi(this.config);
    this.graph = new GraphApi(this.config);
    this.explore = new ExploreApi(this.config);
    this.threads = new ThreadsApi(this.config);
    this.autopilot = new AutopilotApi(this.config);
    this.correlation = new CorrelationApi(this.config);
    this.correlationReview = new CorrelationReviewApi(this.config);
    this.embeddings = new EmbeddingsApi(this.config);
    this.glossary = new GlossaryApi(this.config);
    this.workerQueues = new WorkerQueuesApi(this.config);
    this.maintenance = new MaintenanceApi();
    this.identity = new IdentityApi(this.config);
    this.access = new AccessApi(this.config);
    this.platform = new PlatformApi(this.config);
    this.mcp = new MCPApi(this.config);
    this.webhooks = new WebhooksApi(this.config);
  }

  /**
   * Base URL for the hand-written `search/*` fetches, namespace-scoped like the
   * generated APIs (which get the slug via the request middleware). These raw
   * fetches bypass that middleware, so the slug is appended here instead.
   */
  private searchBase(): string {
    const base = this.config.basePath.replace(/\/+$/, "");
    const slug = getActiveNamespaceSlug();
    return slug ? `${base}/${slug}` : base;
  }

  async searchAssets(
    request: SearchAssetsRequestInputDto,
  ): Promise<GeneratedSearchAssetsResponseDto> {
    const basePath = this.searchBase();
    const response = await resilientFetch(`${basePath}/search/assets`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(request),
    });

    if (!response.ok) {
      const message = await response.text();
      throw new Error(
        `search/assets failed (${response.status}): ${message || "Unknown error"}`,
      );
    }

    return (await response.json()) as GeneratedSearchAssetsResponseDto;
  }

  async searchAssetsCharts(
    request: SearchAssetsChartsRequestInputDto = {},
  ): Promise<GeneratedSearchAssetsChartsResponseDto> {
    const basePath = this.searchBase();
    const response = await resilientFetch(`${basePath}/search/assets/charts`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(request),
    });

    if (!response.ok) {
      const message = await response.text();
      throw new Error(
        `search/assets/charts failed (${response.status}): ${message || "Unknown error"}`,
      );
    }

    return (await response.json()) as GeneratedSearchAssetsChartsResponseDto;
  }

  async searchFindingsCharts(
    request: GeneratedSearchFindingsChartsRequestDto = {},
  ): Promise<GeneratedSearchFindingsChartsResponseDto> {
    const basePath = this.searchBase();
    const response = await resilientFetch(
      `${basePath}/search/findings/charts`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      },
    );

    if (!response.ok) {
      const message = await response.text();
      throw new Error(
        `search/findings/charts failed (${response.status}): ${message || "Unknown error"}`,
      );
    }

    return (await response.json()) as GeneratedSearchFindingsChartsResponseDto;
  }

  async searchSources(
    request: GeneratedSearchSourcesRequestDto = {},
  ): Promise<GeneratedSearchSourcesResponseDto> {
    const basePath = this.searchBase();
    const response = await resilientFetch(`${basePath}/search/sources`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    });

    if (!response.ok) {
      const message = await response.text();
      throw new Error(
        `search/sources failed (${response.status}): ${message || "Unknown error"}`,
      );
    }

    return (await response.json()) as GeneratedSearchSourcesResponseDto;
  }

  async searchRunners(
    request: SearchRunnersRequestInputDto = {},
  ): Promise<SearchRunnersResponseDto> {
    const basePath = this.searchBase();
    const response = await resilientFetch(`${basePath}/search/runners`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    });

    if (!response.ok) {
      const message = await response.text();
      throw new Error(
        `search/runners failed (${response.status}): ${message || "Unknown error"}`,
      );
    }

    return (await response.json()) as SearchRunnersResponseDto;
  }

  async searchRunnersCharts(
    request: SearchRunnersChartsRequestInputDto = {},
  ): Promise<SearchRunnersChartsResponseDto> {
    const basePath = this.searchBase();
    const response = await resilientFetch(`${basePath}/search/runners/charts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    });

    if (!response.ok) {
      const message = await response.text();
      throw new Error(
        `search/runners/charts failed (${response.status}): ${message || "Unknown error"}`,
      );
    }

    return (await response.json()) as SearchRunnersChartsResponseDto;
  }

  async searchRunnerAssets(
    request: SearchRunnerAssetsRequestInputDto,
  ): Promise<SearchRunnerAssetsResponseDto> {
    const basePath = this.searchBase();
    const response = await resilientFetch(`${basePath}/search/runner-assets`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    });

    if (!response.ok) {
      const message = await response.text();
      throw new Error(
        `search/runner-assets failed (${response.status}): ${message || "Unknown error"}`,
      );
    }

    return (await response.json()) as SearchRunnerAssetsResponseDto;
  }

  async listCustomDetectors(params?: {
    includeInactive?: boolean;
  }): Promise<CustomDetectorResponseDto[]> {
    const basePath = this.searchBase();
    const query = new URLSearchParams();
    if (params?.includeInactive) {
      query.set("includeInactive", "true");
    }

    const url = query.size
      ? `${basePath}/custom-detectors?${query.toString()}`
      : `${basePath}/custom-detectors`;
    const response = await resilientFetch(url);

    if (!response.ok) {
      const message = await response.text();
      throw new Error(
        `custom-detectors GET failed (${response.status}): ${message || "Unknown error"}`,
      );
    }

    return (await response.json()) as CustomDetectorResponseDto[];
  }

  async listCustomDetectorExamples(): Promise<CustomDetectorExampleDto[]> {
    const basePath = this.searchBase();
    const response = await resilientFetch(
      `${basePath}/custom-detectors/examples`,
    );

    if (!response.ok) {
      const message = await response.text();
      throw new Error(
        `custom-detectors/examples GET failed (${response.status}): ${message || "Unknown error"}`,
      );
    }

    return (await response.json()) as CustomDetectorExampleDto[];
  }

  async getCustomDetector(id: string): Promise<CustomDetectorResponseDto> {
    const basePath = this.searchBase();
    const response = await resilientFetch(`${basePath}/custom-detectors/${id}`);

    if (!response.ok) {
      const message = await response.text();
      throw new Error(
        `custom-detectors/${id} GET failed (${response.status}): ${message || "Unknown error"}`,
      );
    }

    return (await response.json()) as CustomDetectorResponseDto;
  }

  async createCustomDetector(
    payload: CreateCustomDetectorDto,
  ): Promise<CustomDetectorResponseDto> {
    const basePath = this.searchBase();
    const response = await resilientFetch(`${basePath}/custom-detectors`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const message = await response.text();
      throw new Error(
        `custom-detectors POST failed (${response.status}): ${message || "Unknown error"}`,
      );
    }

    return (await response.json()) as CustomDetectorResponseDto;
  }

  async updateCustomDetector(
    id: string,
    payload: UpdateCustomDetectorDto,
  ): Promise<CustomDetectorResponseDto> {
    const basePath = this.searchBase();
    const response = await resilientFetch(
      `${basePath}/custom-detectors/${id}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
    );

    if (!response.ok) {
      const message = await response.text();
      throw new Error(
        `custom-detectors/${id} PATCH failed (${response.status}): ${message || "Unknown error"}`,
      );
    }

    return (await response.json()) as CustomDetectorResponseDto;
  }

  async trainCustomDetector(
    id: string,
    payload: TrainCustomDetectorDto = {},
  ): Promise<CustomDetectorTrainingRunDto> {
    const basePath = this.searchBase();
    const response = await resilientFetch(
      `${basePath}/custom-detectors/${id}/train`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
    );

    if (!response.ok) {
      const message = await response.text();
      throw new Error(
        `custom-detectors/${id}/train POST failed (${response.status}): ${message || "Unknown error"}`,
      );
    }

    return (await response.json()) as CustomDetectorTrainingRunDto;
  }

  async parseCustomDetectorTrainingExamples(
    file: File | Blob,
    fileName?: string,
    opts: { labelColumn?: string; textColumn?: string } = {},
  ): Promise<ParseTrainingExamplesResponseDto> {
    const basePath = this.searchBase();
    const formData = new FormData();
    const fallbackName =
      fileName ??
      ("name" in file && typeof file.name === "string" && file.name.length > 0
        ? file.name
        : "training-data.txt");
    formData.set("file", file, fallbackName);
    if (opts.labelColumn) formData.set("labelColumn", opts.labelColumn);
    if (opts.textColumn) formData.set("textColumn", opts.textColumn);

    const response = await resilientFetch(
      `${basePath}/custom-detectors/training-examples/parse`,
      {
        method: "POST",
        body: formData,
      },
    );

    if (!response.ok) {
      const message = await response.text();
      throw new Error(
        `custom-detectors/training-examples/parse POST failed (${response.status}): ${message || "Unknown error"}`,
      );
    }

    return (await response.json()) as ParseTrainingExamplesResponseDto;
  }

  async listCustomDetectorTrainingHistory(
    id: string,
    take = 20,
  ): Promise<CustomDetectorTrainingRunDto[]> {
    const basePath = this.searchBase();
    const response = await resilientFetch(
      `${basePath}/custom-detectors/${id}/training-history?take=${take}`,
    );

    if (!response.ok) {
      const message = await response.text();
      throw new Error(
        `custom-detectors/${id}/training-history GET failed (${response.status}): ${message || "Unknown error"}`,
      );
    }

    return (await response.json()) as CustomDetectorTrainingRunDto[];
  }

  async getFindingExtraction(
    findingId: string,
  ): Promise<CustomDetectorExtractionDto | null> {
    const basePath = this.searchBase();
    const response = await resilientFetch(
      `${basePath}/findings/${findingId}/extraction`,
    );
    if (response.status === 404) return null;
    if (!response.ok) {
      const message = await response.text();
      throw new Error(
        `findings/${findingId}/extraction GET failed (${response.status}): ${message || "Unknown error"}`,
      );
    }
    return (await response.json()) as CustomDetectorExtractionDto;
  }

  async searchDetectorExtractions(
    detectorId: string,
    params: SearchExtractionsParamsDto = {},
  ): Promise<SearchExtractionsResponseDto> {
    const basePath = this.searchBase();
    const query = new URLSearchParams();
    if (params.sourceId) query.set("sourceId", params.sourceId);
    if (params.assetId) query.set("assetId", params.assetId);
    if (params.populatedField)
      query.set("populatedField", params.populatedField);
    if (params.skip !== undefined) query.set("skip", String(params.skip));
    if (params.limit !== undefined) query.set("limit", String(params.limit));
    const url = query.size
      ? `${basePath}/custom-detectors/${detectorId}/extractions?${query.toString()}`
      : `${basePath}/custom-detectors/${detectorId}/extractions`;
    const response = await resilientFetch(url);
    if (!response.ok) {
      const message = await response.text();
      throw new Error(
        `custom-detectors/${detectorId}/extractions GET failed (${response.status}): ${message || "Unknown error"}`,
      );
    }
    return (await response.json()) as SearchExtractionsResponseDto;
  }

  async getExtractionCoverage(
    detectorId: string,
  ): Promise<ExtractionCoverageDto> {
    const basePath = this.searchBase();
    const response = await resilientFetch(
      `${basePath}/custom-detectors/${detectorId}/extractions/coverage`,
    );
    if (!response.ok) {
      const message = await response.text();
      throw new Error(
        `custom-detectors/${detectorId}/extractions/coverage GET failed (${response.status}): ${message || "Unknown error"}`,
      );
    }
    return (await response.json()) as ExtractionCoverageDto;
  }

  async getSchedule(sourceId: string): Promise<SourceScheduleDto> {
    const basePath = this.searchBase();
    const response = await resilientFetch(
      `${basePath}/sources/${sourceId}/schedule`,
    );

    if (!response.ok) {
      const message = await response.text();
      throw new Error(
        `sources/${sourceId}/schedule GET failed (${response.status}): ${message || "Unknown error"}`,
      );
    }

    return (await response.json()) as SourceScheduleDto;
  }

  async aiComplete(messages: AiMessageDto[]): Promise<AiCompleteResponseDto> {
    const basePath = this.searchBase();
    const response = await resilientFetch(`${basePath}/ai/complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages } satisfies AiCompleteRequestDto),
    });

    if (!response.ok) {
      const message = await response.text();
      throw new Error(
        `ai/complete failed (${response.status}): ${message || "Unknown error"}`,
      );
    }

    return (await response.json()) as AiCompleteResponseDto;
  }

  async streamAiProviderCapabilityTest(
    id: string,
    onEvent: (event: AiCapabilityProgressEvent) => void,
    signal?: AbortSignal,
  ): Promise<AssistantCapabilityReportDto> {
    const basePath = this.searchBase();
    const response = await resilientFetch(
      `${basePath}/ai-provider-configs/${encodeURIComponent(id)}/capability-test-stream`,
      { method: "POST", signal },
      { attempts: 1 },
    );

    if (!response.ok || !response.body) {
      const message = await response.text();
      throw new Error(
        `Harness capability test failed (${response.status}): ${message || "No response body"}`,
      );
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let report: AssistantCapabilityReportDto | null = null;

    const consumeLine = (line: string) => {
      if (!line.trim()) return;
      const event = JSON.parse(line) as AiCapabilityProgressEvent;
      onEvent(event);
      if (event.type === "complete") report = event.report;
      if (event.type === "error") throw new Error(event.message);
    };

    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) consumeLine(line);
      if (done) break;
    }
    consumeLine(buffer);

    if (!report) {
      throw new Error("Harness capability test ended without a final report.");
    }
    return report;
  }

  async assistantRespond(
    payload: AssistantChatRequest,
  ): Promise<AssistantChatResponse> {
    const basePath = this.searchBase();
    const response = await resilientFetch(`${basePath}/assistant/respond`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const message = await response.text();
      throw new Error(
        `assistant/respond failed (${response.status}): ${message || "Unknown error"}`,
      );
    }

    return (await response.json()) as AssistantChatResponse;
  }

  /**
   * Upload one file a code detector (CODE_DETECTOR) reads with
   * ctx.file(name). A file with the same name is replaced.
   */
  async uploadCustomDetectorFile(
    detectorId: string,
    file: File | Blob,
    fileName?: string,
  ): Promise<import("./generated/src/models").CustomDetectorFileDto> {
    const basePath = this.searchBase();
    const formData = new FormData();
    const name =
      fileName ??
      ("name" in file && typeof file.name === "string" && file.name.length > 0
        ? file.name
        : "upload");
    formData.set("file", file, name);
    const response = await resilientFetch(
      `${basePath}/custom-detectors/${encodeURIComponent(detectorId)}/files`,
      { method: "POST", body: formData },
    );
    if (!response.ok) {
      const message = await response.text();
      throw new Error(
        `custom-detectors/${detectorId}/files POST failed (${response.status}): ${message || "Unknown error"}`,
      );
    }
    return (await response.json()) as import("./generated/src/models").CustomDetectorFileDto;
  }

  async assistantParseUpload(
    file: File | Blob,
    fileName?: string,
  ): Promise<AssistantParsedUpload> {
    const basePath = this.searchBase();
    const formData = new FormData();
    const fallbackName =
      fileName ??
      ("name" in file && typeof file.name === "string" && file.name.length > 0
        ? file.name
        : "upload.txt");
    formData.set("file", file, fallbackName);

    const response = await resilientFetch(
      `${basePath}/assistant/parse-upload`,
      {
        method: "POST",
        body: formData,
      },
    );

    if (!response.ok) {
      const message = await response.text();
      throw new Error(
        `assistant/parse-upload failed (${response.status}): ${message || "Unknown error"}`,
      );
    }

    return (await response.json()) as AssistantParsedUpload;
  }

  async listTestScenarios(detectorId: string): Promise<TestScenarioDto[]> {
    const basePath = this.searchBase();
    const response = await resilientFetch(
      `${basePath}/custom-detectors/${detectorId}/test-scenarios`,
    );
    if (!response.ok) {
      const message = await response.text();
      throw new Error(
        `custom-detectors/${detectorId}/test-scenarios GET failed (${response.status}): ${message || "Unknown error"}`,
      );
    }
    return (await response.json()) as TestScenarioDto[];
  }

  async createTestScenario(
    detectorId: string,
    payload: CreateTestScenarioDto,
  ): Promise<TestScenarioDto> {
    const basePath = this.searchBase();
    const response = await resilientFetch(
      `${basePath}/custom-detectors/${detectorId}/test-scenarios`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
    );
    if (!response.ok) {
      const message = await response.text();
      throw new Error(
        `custom-detectors/${detectorId}/test-scenarios POST failed (${response.status}): ${message || "Unknown error"}`,
      );
    }
    return (await response.json()) as TestScenarioDto;
  }

  async deleteTestScenario(
    detectorId: string,
    scenarioId: string,
  ): Promise<void> {
    const basePath = this.searchBase();
    const response = await resilientFetch(
      `${basePath}/custom-detectors/${detectorId}/test-scenarios/${scenarioId}`,
      { method: "DELETE" },
    );
    if (!response.ok && response.status !== 204) {
      const message = await response.text();
      throw new Error(
        `custom-detectors/${detectorId}/test-scenarios/${scenarioId} DELETE failed (${response.status}): ${message || "Unknown error"}`,
      );
    }
  }

  async runTestScenarios(
    detectorId: string,
    triggeredBy: TestTrigger = "MANUAL",
  ): Promise<RunTestsResponseDto> {
    const basePath = this.searchBase();
    const response = await resilientFetch(
      `${basePath}/custom-detectors/${detectorId}/test-scenarios/run?triggeredBy=${triggeredBy}`,
      { method: "POST" },
    );
    if (!response.ok) {
      const message = await response.text();
      throw new Error(
        `custom-detectors/${detectorId}/test-scenarios/run POST failed (${response.status}): ${message || "Unknown error"}`,
      );
    }
    return (await response.json()) as RunTestsResponseDto;
  }

  async deleteCustomDetector(id: string): Promise<{ deleted: true }> {
    const basePath = this.searchBase();
    const response = await resilientFetch(
      `${basePath}/custom-detectors/${id}`,
      {
        method: "DELETE",
      },
    );

    if (!response.ok) {
      const message = await response.text();
      throw new Error(
        `custom-detectors/${id} DELETE failed (${response.status}): ${message || "Unknown error"}`,
      );
    }

    return (await response.json()) as { deleted: true };
  }

  async listTrainingExamples(
    detectorId: string,
  ): Promise<TrainingExampleDto[]> {
    const basePath = this.searchBase();
    const response = await resilientFetch(
      `${basePath}/custom-detectors/${detectorId}/training-examples`,
    );
    if (!response.ok) {
      const message = await response.text();
      throw new Error(
        `training-examples GET failed (${response.status}): ${message}`,
      );
    }
    return (await response.json()) as TrainingExampleDto[];
  }

  async saveTrainingExamples(
    detectorId: string,
    examples: TrainingExampleItem[],
    clearExisting = false,
  ): Promise<{ saved: number }> {
    const basePath = this.searchBase();
    const response = await resilientFetch(
      `${basePath}/custom-detectors/${detectorId}/training-examples`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ examples, clearExisting }),
      },
    );
    if (!response.ok) {
      const message = await response.text();
      throw new Error(
        `training-examples POST failed (${response.status}): ${message}`,
      );
    }
    return (await response.json()) as { saved: number };
  }

  async deleteTrainingExample(
    detectorId: string,
    exampleId: string,
  ): Promise<{ deleted: true }> {
    const basePath = this.searchBase();
    const response = await resilientFetch(
      `${basePath}/custom-detectors/${detectorId}/training-examples/${exampleId}`,
      { method: "DELETE" },
    );
    if (!response.ok) {
      const message = await response.text();
      throw new Error(
        `training-example DELETE failed (${response.status}): ${message}`,
      );
    }
    return (await response.json()) as { deleted: true };
  }

  async clearTrainingExamples(
    detectorId: string,
  ): Promise<{ deleted: number }> {
    const basePath = this.searchBase();
    const response = await resilientFetch(
      `${basePath}/custom-detectors/${detectorId}/training-examples`,
      { method: "DELETE" },
    );
    if (!response.ok) {
      const message = await response.text();
      throw new Error(
        `training-examples DELETE failed (${response.status}): ${message}`,
      );
    }
    return (await response.json()) as { deleted: number };
  }

  async updateSchedule(
    sourceId: string,
    schedule: {
      enabled: boolean;
      scheduleCron?: string;
      scheduleTimezone?: string;
    },
  ): Promise<SourceScheduleDto> {
    const basePath = this.searchBase();
    const response = await resilientFetch(
      `${basePath}/sources/${sourceId}/schedule`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(schedule),
      },
    );

    if (!response.ok) {
      const message = await response.text();
      throw new Error(
        `sources/${sourceId}/schedule PATCH failed (${response.status}): ${message || "Unknown error"}`,
      );
    }

    return (await response.json()) as SourceScheduleDto;
  }
}

// Default API instance
export const api = new ApiClient();

// Factory function for creating custom API instances
export function createApiClient(baseUrl?: string): ApiClient {
  return new ApiClient(baseUrl);
}
