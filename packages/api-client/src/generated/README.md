# @workspace/api-client@0.0.1

A TypeScript SDK client for the localhost API.

## Usage

First, install the SDK from npm.

```bash
npm install @workspace/api-client --save
```

Next, try it out.


```ts
import {
  Configuration,
  AIApi,
} from '@workspace/api-client';
import type { AiControllerCompleteRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new AIApi();

  const body = {
    // AiCompleteRequestDto
    aiCompleteRequestDto: ...,
  } satisfies AiControllerCompleteRequest;

  try {
    const data = await api.aiControllerComplete(body);
    console.log(data);
  } catch (error) {
    console.error(error);
  }
}

// Run the test
example().catch(console.error);
```


## Documentation

### API Endpoints

All URIs are relative to *http://localhost*

| Class | Method | HTTP request | Description
| ----- | ------ | ------------ | -------------
*AIApi* | [**aiControllerComplete**](docs/AIApi.md#aicontrollercomplete) | **POST** /ai/complete | Generate a text completion
*AIProviderConfigsApi* | [**aiProviderConfigControllerCreate**](docs/AIProviderConfigsApi.md#aiproviderconfigcontrollercreate) | **POST** /ai-provider-configs | Create an AI provider configuration
*AIProviderConfigsApi* | [**aiProviderConfigControllerGet**](docs/AIProviderConfigsApi.md#aiproviderconfigcontrollerget) | **GET** /ai-provider-configs/{id} | Get a single AI provider configuration
*AIProviderConfigsApi* | [**aiProviderConfigControllerList**](docs/AIProviderConfigsApi.md#aiproviderconfigcontrollerlist) | **GET** /ai-provider-configs | List AI provider configurations
*AIProviderConfigsApi* | [**aiProviderConfigControllerRemove**](docs/AIProviderConfigsApi.md#aiproviderconfigcontrollerremove) | **DELETE** /ai-provider-configs/{id} | Delete an AI provider configuration
*AIProviderConfigsApi* | [**aiProviderConfigControllerTest**](docs/AIProviderConfigsApi.md#aiproviderconfigcontrollertest) | **POST** /ai-provider-configs/{id}/test | Test an AI provider configuration
*AIProviderConfigsApi* | [**aiProviderConfigControllerUpdate**](docs/AIProviderConfigsApi.md#aiproviderconfigcontrollerupdate) | **PUT** /ai-provider-configs/{id} | Update an AI provider configuration
*AccessApi* | [**tenantAccessControllerAddGrant**](docs/AccessApi.md#tenantaccesscontrolleraddgrant) | **POST** /tenant/grants | Give a group or a person a role on the tenant, a group’s workspaces or one workspace
*AccessApi* | [**tenantAccessControllerEvents**](docs/AccessApi.md#tenantaccesscontrollerevents) | **GET** /tenant/audit-events | Tenant-level changes: grants, workspaces created or deleted
*AccessApi* | [**tenantAccessControllerGrants**](docs/AccessApi.md#tenantaccesscontrollergrants) | **GET** /tenant/grants | Every grant of the tenant
*AccessApi* | [**tenantAccessControllerGroups**](docs/AccessApi.md#tenantaccesscontrollergroups) | **GET** /tenant/groups | 
*AccessApi* | [**tenantAccessControllerRemoveGrant**](docs/AccessApi.md#tenantaccesscontrollerremovegrant) | **DELETE** /tenant/grants/{id} | Remove any grant of the tenant
*AccessApi* | [**tenantAccessControllerResolve**](docs/AccessApi.md#tenantaccesscontrollerresolve) | **GET** /tenant/actors/resolve | Display names for actor references, outside any workspace
*AccessApi* | [**tenantAccessControllerRoles**](docs/AccessApi.md#tenantaccesscontrollerroles) | **GET** /tenant/roles | The built-in roles and where each can be granted
*AccessApi* | [**tenantAccessControllerTenant**](docs/AccessApi.md#tenantaccesscontrollertenant) | **GET** /tenant | The caller’s tenant and what they may do across it
*AccessApi* | [**tenantAccessControllerTenants**](docs/AccessApi.md#tenantaccesscontrollertenants) | **GET** /tenant/tenants | Every tenant the caller belongs to, for switching (§12.2)
*AccessApi* | [**workspaceAccessControllerAddGrant**](docs/AccessApi.md#workspaceaccesscontrolleraddgrant) | **POST** /access/grants | Give a group a role on this workspace, or data access to one of its sources or tables
*AccessApi* | [**workspaceAccessControllerExplain**](docs/AccessApi.md#workspaceaccesscontrollerexplain) | **GET** /access/explain | Why can I do this? The grants that give you a capability here
*AccessApi* | [**workspaceAccessControllerGrants**](docs/AccessApi.md#workspaceaccesscontrollergrants) | **GET** /access/grants | Grants that reach this workspace, including inherited ones
*AccessApi* | [**workspaceAccessControllerGroups**](docs/AccessApi.md#workspaceaccesscontrollergroups) | **GET** /access/groups | Groups of this tenant, to grant access to
*AccessApi* | [**workspaceAccessControllerRemoveGrant**](docs/AccessApi.md#workspaceaccesscontrollerremovegrant) | **DELETE** /access/grants/{id} | Remove a grant made on this workspace
*AccessApi* | [**workspaceAccessControllerRoles**](docs/AccessApi.md#workspaceaccesscontrollerroles) | **GET** /access/roles | The built-in roles and what each one allows
*AccessRequestsApi* | [**accessRequestsControllerApprove**](docs/AccessRequestsApi.md#accessrequestscontrollerapprove) | **POST** /data-access-requests/{id}/approve | Approve: the group gets an expiring Data reader grant on it
*AccessRequestsApi* | [**accessRequestsControllerCreate**](docs/AccessRequestsApi.md#accessrequestscontrollercreate) | **POST** /data-access-requests | Ask to query a table or source, for a group of yours
*AccessRequestsApi* | [**accessRequestsControllerDeny**](docs/AccessRequestsApi.md#accessrequestscontrollerdeny) | **POST** /data-access-requests/{id}/deny | Decline a request, saying why
*AccessRequestsApi* | [**accessRequestsControllerList**](docs/AccessRequestsApi.md#accessrequestscontrollerlist) | **GET** /data-access-requests | Access requests: yours (view&#x3D;mine), waiting for you (view&#x3D;decide), or on one table or source you decide
*AccessRequestsApi* | [**accessRequestsControllerOptions**](docs/AccessRequestsApi.md#accessrequestscontrolleroptions) | **GET** /data-access-requests/options | Asking for one table or source: your groups, who decides, a request of yours still waiting
*AccessRequestsApi* | [**accessRequestsControllerWithdraw**](docs/AccessRequestsApi.md#accessrequestscontrollerwithdraw) | **POST** /data-access-requests/{id}/withdraw | Take back a request of yours still waiting
*AgentsApi* | [**agentsControllerCreate**](docs/AgentsApi.md#agentscontrollercreate) | **POST** /agents | Create an automated agent that acts on your behalf
*AgentsApi* | [**agentsControllerDismissReview**](docs/AgentsApi.md#agentscontrollerdismissreview) | **POST** /agents/reviews/{id}/dismiss | Dismiss an agent review item
*AgentsApi* | [**agentsControllerGet**](docs/AgentsApi.md#agentscontrollerget) | **GET** /agents/{id} | Get one automated agent with recent runs
*AgentsApi* | [**agentsControllerHandleReview**](docs/AgentsApi.md#agentscontrollerhandlereview) | **POST** /agents/reviews/{id}/handle | Mark an agent review item as handled
*AgentsApi* | [**agentsControllerList**](docs/AgentsApi.md#agentscontrollerlist) | **GET** /agents | List automated agents in this workspace
*AgentsApi* | [**agentsControllerListReviews**](docs/AgentsApi.md#agentscontrollerlistreviews) | **GET** /agents/reviews | List human-in-the-loop review items raised by your agents
*AgentsApi* | [**agentsControllerPause**](docs/AgentsApi.md#agentscontrollerpause) | **POST** /agents/{id}/pause | Pause an automated agent (owner or Workspace admin)
*AgentsApi* | [**agentsControllerRemove**](docs/AgentsApi.md#agentscontrollerremove) | **DELETE** /agents/{id} | Delete an automated agent (owner or Workspace admin)
*AgentsApi* | [**agentsControllerResume**](docs/AgentsApi.md#agentscontrollerresume) | **POST** /agents/{id}/resume | Resume a paused automated agent (owner or Workspace admin)
*AgentsApi* | [**agentsControllerTemplates**](docs/AgentsApi.md#agentscontrollertemplates) | **GET** /agents/templates | List starter templates, action areas, and subscribable events
*AgentsApi* | [**agentsControllerTest**](docs/AgentsApi.md#agentscontrollertest) | **POST** /agents/{id}/test | Run a test execution of your own agent (dry-run by default)
*AgentsApi* | [**agentsControllerUpdate**](docs/AgentsApi.md#agentscontrollerupdate) | **PATCH** /agents/{id} | Update your own automated agent
*AgentsApi* | [**agentsControllerUpdateScope**](docs/AgentsApi.md#agentscontrollerupdatescope) | **PATCH** /agents/{id}/scope | Attach or detach a source or asset on your own agent
*AgentsApi* | [**agentsControllerUsage**](docs/AgentsApi.md#agentscontrollerusage) | **GET** /agents/usage | Aggregated automated agent token usage and estimated cost
*AssetsApi* | [**assetsControllerGetAsset**](docs/AssetsApi.md#assetscontrollergetasset) | **GET** /assets/{id} | Get asset by ID
*AssetsApi* | [**assetsControllerGetReferencingFindings**](docs/AssetsApi.md#assetscontrollergetreferencingfindings) | **GET** /assets/{id}/referencing-findings | Findings recorded on assets that point at this one
*AssetsApi* | [**searchAssetsControllerExportAssets**](docs/AssetsApi.md#searchassetscontrollerexportassets) | **GET** /search/assets/export | Export assets (with findings) as CSV
*AssetsApi* | [**searchAssetsControllerExportFindings**](docs/AssetsApi.md#searchassetscontrollerexportfindings) | **GET** /search/findings/export | Export findings as CSV
*AssetsApi* | [**searchAssetsControllerOverview**](docs/AssetsApi.md#searchassetscontrolleroverview) | **GET** /search/assets/overview | The assets page cards
*AssetsApi* | [**searchAssetsControllerQuickSearch**](docs/AssetsApi.md#searchassetscontrollerquicksearch) | **POST** /search/quick | Search as you type
*AssetsApi* | [**searchAssetsControllerSchemas**](docs/AssetsApi.md#searchassetscontrollerschemas) | **GET** /search/assets/schemas | The schemas assets live in
*AssetsApi* | [**searchAssetsControllerSearchAssets**](docs/AssetsApi.md#searchassetscontrollersearchassets) | **POST** /search/assets | Search assets with findings
*AssetsApi* | [**searchAssetsControllerSearchAssetsCharts**](docs/AssetsApi.md#searchassetscontrollersearchassetscharts) | **POST** /search/assets/charts | Search assets charts overview
*AssetsApi* | [**searchAssetsControllerSearchFindings**](docs/AssetsApi.md#searchassetscontrollersearchfindings) | **POST** /search/findings | Search findings
*AssetsApi* | [**searchAssetsControllerSearchFindingsCharts**](docs/AssetsApi.md#searchassetscontrollersearchfindingscharts) | **POST** /search/findings/charts | Findings charts overview
*AssetsApi* | [**searchAssetsControllerSearchFindingsCustomDetectors**](docs/AssetsApi.md#searchassetscontrollersearchfindingscustomdetectors) | **POST** /search/findings/custom-detectors | List custom detector filter options
*AssetsApi* | [**sourceAssetsControllerBulkIngest**](docs/AssetsApi.md#sourceassetscontrollerbulkingest) | **POST** /sources/{sourceId}/assets/bulk | Bulk ingest assets
*AssetsApi* | [**sourceAssetsControllerFinalizeIngest**](docs/AssetsApi.md#sourceassetscontrollerfinalizeingest) | **POST** /sources/{sourceId}/assets/finalize | Finalize ingest run
*AssetsApi* | [**sourceAssetsControllerListSourceAssets**](docs/AssetsApi.md#sourceassetscontrollerlistsourceassets) | **GET** /sources/{sourceId}/assets | List assets for a source
*AssistantApi* | [**assistantControllerRespond**](docs/AssistantApi.md#assistantcontrollerrespondoperation) | **POST** /assistant/respond | Answer one message to the chat embedded in a page
*AssistantChatsApi* | [**assistantChatsControllerClear**](docs/AssistantChatsApi.md#assistantchatscontrollerclear) | **DELETE** /assistant/chats | Forget your conversations
*AssistantChatsApi* | [**assistantChatsControllerList**](docs/AssistantChatsApi.md#assistantchatscontrollerlist) | **GET** /assistant/chats | Your conversations about one thing, most recent first
*AssistantChatsApi* | [**assistantChatsControllerSave**](docs/AssistantChatsApi.md#assistantchatscontrollersave) | **PUT** /assistant/chats/{id} | Keep a conversation
*CaseBoardApi* | [**caseBoardControllerApplyOps**](docs/CaseBoardApi.md#caseboardcontrollerapplyops) | **POST** /cases/{id}/board/ops | Apply a batch of board ops in one transaction; refused ops are reported per op
*CaseBoardApi* | [**caseBoardControllerGet**](docs/CaseBoardApi.md#caseboardcontrollerget) | **GET** /cases/{id}/board | The incident board: items, links, evidence, the live graph layer, stances and thread summaries
*CaseBoardApi* | [**caseBoardControllerGetSnapshot**](docs/CaseBoardApi.md#caseboardcontrollergetsnapshot) | **GET** /cases/{id}/board/snapshots/{snapshotId} | One board snapshot, exactly as it was captured
*CaseBoardApi* | [**caseBoardControllerListSnapshots**](docs/CaseBoardApi.md#caseboardcontrollerlistsnapshots) | **GET** /cases/{id}/board/snapshots | Board snapshots, newest first
*CaseBoardApi* | [**caseBoardControllerNeighbours**](docs/CaseBoardApi.md#caseboardcontrollerneighbours) | **POST** /cases/{id}/board/neighbours | Live depth-1 neighbourhood of one evidence bubble (drawn as suggested items)
*CaseBoardApi* | [**caseBoardControllerSaveThumbnail**](docs/CaseBoardApi.md#caseboardcontrollersavethumbnail) | **PUT** /cases/{id}/board/thumbnail | Store the board drawn small for its incident card (a sketch the client builds from its canvas)
*CaseBoardApi* | [**caseBoardControllerTakeSnapshot**](docs/CaseBoardApi.md#caseboardcontrollertakesnapshot) | **POST** /cases/{id}/board/snapshots | Capture the board as it is now
*CaseBoardApi* | [**caseBoardControllerTrace**](docs/CaseBoardApi.md#caseboardcontrollertrace) | **POST** /cases/{id}/board/trace | Trace assets\&#39; connections: upstream, downstream and sideways through lineage, links, duplicates and similarity
*CasesApi* | [**caseCleanupControllerAddFilters**](docs/CasesApi.md#casecleanupcontrolleraddfilters) | **POST** /cases/{id}/finding-filters | Add finding filters (case-wide or for one watch); matching findings leave the incident now and are not pulled again
*CasesApi* | [**caseCleanupControllerClearEscalations**](docs/CasesApi.md#casecleanupcontrollerclearescalations) | **POST** /cases/{id}/escalations/clear | Take the escalation mark off findings of the incident (all of them when findingIds is omitted); the findings stay
*CasesApi* | [**caseCleanupControllerFilterOptions**](docs/CasesApi.md#casecleanupcontrollerfilteroptions) | **GET** /cases/{id}/finding-filters/options | Finding types a filter can pick from: what the incident holds and what its watches (or one watch) answer
*CasesApi* | [**caseCleanupControllerListFilters**](docs/CasesApi.md#casecleanupcontrollerlistfilters) | **GET** /cases/{id}/finding-filters | The incident\&#39;s finding filters, case-wide and per watch
*CasesApi* | [**caseCleanupControllerPreviewCleanup**](docs/CasesApi.md#casecleanupcontrollerpreviewcleanup) | **POST** /cases/{id}/cleanup/preview | What the given clean-up switches would take out of the incident right now (writes nothing)
*CasesApi* | [**caseCleanupControllerPreviewFilters**](docs/CasesApi.md#casecleanupcontrollerpreviewfilters) | **POST** /cases/{id}/finding-filters/preview | How many findings in the incident unsaved filter rules would take out now (writes nothing)
*CasesApi* | [**caseCleanupControllerRemoveFilter**](docs/CasesApi.md#casecleanupcontrollerremovefilter) | **DELETE** /cases/{id}/finding-filters/{filterId} | Remove a filter. Findings it took out stay out; the watch just stops skipping them
*CasesApi* | [**caseCleanupControllerUpdateFilter**](docs/CasesApi.md#casecleanupcontrollerupdatefilter) | **PATCH** /cases/{id}/finding-filters/{filterId} | Change a filter\&#39;s pattern or description; a new pattern takes out what it now matches
*CasesApi* | [**caseEventsControllerCreate**](docs/CasesApi.md#caseeventscontrollercreate) | **POST** /cases/{caseId}/events | Add a dated event to the incident chronology
*CasesApi* | [**caseEventsControllerList**](docs/CasesApi.md#caseeventscontrollerlist) | **GET** /cases/{caseId}/events | List the incident chronology (real-world events, ordered by date)
*CasesApi* | [**caseEventsControllerRemove**](docs/CasesApi.md#caseeventscontrollerremove) | **DELETE** /cases/{caseId}/events/{eventId} | Remove a chronology event
*CasesApi* | [**caseEventsControllerUpdate**](docs/CasesApi.md#caseeventscontrollerupdate) | **PATCH** /cases/{caseId}/events/{eventId} | Update (and implicitly verify) a chronology event
*CasesApi* | [**caseHypothesisRulesControllerAdd**](docs/CasesApi.md#casehypothesisrulescontrolleradd) | **POST** /cases/{id}/hypothesis-rules | Add a rule: answers of a watch are linked to a hypothesis with a stance (supports, contradicts, neutral) as they arrive, and their evidence lands beside the hypothesis on the board. With applyToExisting, what the incident already holds from the watch is linked too.
*CasesApi* | [**caseHypothesisRulesControllerList**](docs/CasesApi.md#casehypothesisrulescontrollerlist) | **GET** /cases/{id}/hypothesis-rules | The incident\&#39;s hypothesis rules, per watch
*CasesApi* | [**caseHypothesisRulesControllerRemove**](docs/CasesApi.md#casehypothesisrulescontrollerremove) | **DELETE** /cases/{id}/hypothesis-rules/{ruleId} | Remove a rule. The links it made stay (they become the hypothesis\&#39; own links) unless removeLinks is true.
*CasesApi* | [**caseHypothesisRulesControllerUpdate**](docs/CasesApi.md#casehypothesisrulescontrollerupdate) | **PATCH** /cases/{id}/hypothesis-rules/{ruleId} | Change a rule\&#39;s hypothesis, stance, matcher or description. A new stance or hypothesis carries the links the rule already made (unless updateLinks is false).
*CasesApi* | [**caseLeadsControllerGenerate**](docs/CasesApi.md#caseleadscontrollergenerate) | **POST** /cases/{caseId}/leads/generate | Refresh leads now (similar content, watch answers, look-alike documents). The incident also refreshes them by itself when its evidence or watches change
*CasesApi* | [**caseLeadsControllerList**](docs/CasesApi.md#caseleadscontrollerlist) | **GET** /cases/{caseId}/leads | List leads (exploration candidates) for an incident
*CasesApi* | [**caseLeadsControllerPropose**](docs/CasesApi.md#caseleadscontrollerpropose) | **POST** /cases/{caseId}/leads | Propose a finding as a lead for this incident
*CasesApi* | [**caseLeadsControllerReview**](docs/CasesApi.md#caseleadscontrollerreview) | **POST** /cases/{caseId}/leads/{leadId}/review | Accept a lead into evidence, or dismiss it
*CasesApi* | [**caseLeadsControllerReviewMany**](docs/CasesApi.md#caseleadscontrollerreviewmany) | **POST** /cases/{caseId}/leads/review | Accept or dismiss several leads with one decision
*CasesApi* | [**caseTimelineControllerGetTimeline**](docs/CasesApi.md#casetimelinecontrollergettimeline) | **GET** /cases/{caseId}/timeline | Paginated unified incident activity feed (newest first)
*CasesApi* | [**casesControllerAddEvidence**](docs/CasesApi.md#casescontrolleraddevidence) | **POST** /cases/{id}/evidence | Attach an asset as evidence
*CasesApi* | [**casesControllerAddFinding**](docs/CasesApi.md#casescontrolleraddfinding) | **POST** /cases/{id}/evidence/{evidenceId}/findings | Attach a finding to a piece of evidence
*CasesApi* | [**casesControllerAddSubjects**](docs/CasesApi.md#casescontrolleraddsubjects) | **POST** /cases/{id}/subjects | Add sources, workflows and Data Products the incident affects
*CasesApi* | [**casesControllerAttachFindings**](docs/CasesApi.md#casescontrollerattachfindings) | **POST** /cases/{id}/findings | Batch-attach findings (asset evidence rows are created as needed)
*CasesApi* | [**casesControllerClose**](docs/CasesApi.md#casescontrollerclose) | **POST** /cases/{id}/close | Close an incident with a conclusion (archives linked inquiries)
*CasesApi* | [**casesControllerCreate**](docs/CasesApi.md#casescontrollercreate) | **POST** /cases | Create an incident (optionally linking questions)
*CasesApi* | [**casesControllerDependents**](docs/CasesApi.md#casescontrollerdependents) | **GET** /cases/{id}/dependents | Workflows and Data Products built on what the incident affects, and not on it themselves
*CasesApi* | [**casesControllerFindOne**](docs/CasesApi.md#casescontrollerfindone) | **GET** /cases/{id} | Get an incident with evidence, findings and linked questions
*CasesApi* | [**casesControllerGraph**](docs/CasesApi.md#casescontrollergraph) | **GET** /cases/{id}/graph | Get the evidence neighbourhood graph for an incident
*CasesApi* | [**casesControllerLinkInquiries**](docs/CasesApi.md#casescontrollerlinkinquiries) | **POST** /cases/{id}/inquiries | Link inquiries to an incident (already-linked ones are ignored)
*CasesApi* | [**casesControllerList**](docs/CasesApi.md#casescontrollerlist) | **GET** /cases | List incidents
*CasesApi* | [**casesControllerPatchEvidenceNote**](docs/CasesApi.md#casescontrollerpatchevidencenote) | **PATCH** /cases/{id}/evidence/{evidenceId} | Update the note on an evidence row
*CasesApi* | [**casesControllerPatchFindingNote**](docs/CasesApi.md#casescontrollerpatchfindingnote) | **PATCH** /cases/{id}/findings/{caseFindingId} | Update the note on an incident finding
*CasesApi* | [**casesControllerPull**](docs/CasesApi.md#casescontrollerpull) | **POST** /cases/{id}/pull | Pull a question\&#39;s matches into the incident as evidence
*CasesApi* | [**casesControllerRemove**](docs/CasesApi.md#casescontrollerremove) | **DELETE** /cases/{id} | Delete an incident (its questions become standalone)
*CasesApi* | [**casesControllerRemoveEvidence**](docs/CasesApi.md#casescontrollerremoveevidence) | **DELETE** /cases/{id}/evidence/{evidenceId} | Remove evidence from the incident
*CasesApi* | [**casesControllerRemoveFinding**](docs/CasesApi.md#casescontrollerremovefinding) | **DELETE** /cases/{id}/findings/{caseFindingId} | Remove a finding from the incident
*CasesApi* | [**casesControllerRemoveSubject**](docs/CasesApi.md#casescontrollerremovesubject) | **DELETE** /cases/{id}/subjects/{caseSubjectId} | Take an affected object off the incident
*CasesApi* | [**casesControllerSetInquiryAutoPull**](docs/CasesApi.md#casescontrollersetinquiryautopull) | **PATCH** /cases/{id}/inquiries/{inquiryId} | Turn automatic pulling of an inquiry\&#39;s new matches on or off
*CasesApi* | [**casesControllerUnlinkInquiry**](docs/CasesApi.md#casescontrollerunlinkinquiry) | **DELETE** /cases/{id}/inquiries/{inquiryId} | Unlink an inquiry from an incident (the inquiry is untouched)
*CasesApi* | [**casesControllerUpdate**](docs/CasesApi.md#casescontrollerupdate) | **PATCH** /cases/{id} | Update an incident
*CasesApi* | [**caseworkControllerSummary**](docs/CasesApi.md#caseworkcontrollersummary) | **GET** /casework/summary | Counts and recent activity across incidents, inquiries and leads
*CorrelationApi* | [**correlationControllerAddExclusion**](docs/CorrelationApi.md#correlationcontrolleraddexclusion) | **POST** /correlation/exclusions | Add an exclusion rule (ignore noisy values) and recompute
*CorrelationApi* | [**correlationControllerCaseAction**](docs/CorrelationApi.md#correlationcontrollercaseaction) | **POST** /correlation/case-action | Create an incident (or add to one) from assets selected in the fingerprints graph
*CorrelationApi* | [**correlationControllerGetConfig**](docs/CorrelationApi.md#correlationcontrollergetconfig) | **GET** /correlation/config | Duplicate settings: what counts as a match, thresholds, label weights
*CorrelationApi* | [**correlationControllerGraph**](docs/CorrelationApi.md#correlationcontrollergraph) | **GET** /correlation/graph | Correlation (\&quot;evidence fingerprints\&quot;) graph for ONE asset or ONE source
*CorrelationApi* | [**correlationControllerOccurrences**](docs/CorrelationApi.md#correlationcontrolleroccurrences) | **GET** /findings/occurrences | Where else a normalized finding value appears (reverse index)
*CorrelationApi* | [**correlationControllerPair**](docs/CorrelationApi.md#correlationcontrollerpair) | **GET** /correlation/pairs/{aId}/{bId} | Why two assets match: the score, its breakdown, their lineage
*CorrelationApi* | [**correlationControllerRecompute**](docs/CorrelationApi.md#correlationcontrollerrecompute) | **POST** /assets/{id}/recompute-correlation | Recompute correlation for a single asset (on demand)
*CorrelationApi* | [**correlationControllerRecomputeAll**](docs/CorrelationApi.md#correlationcontrollerrecomputeall) | **POST** /correlation/recompute | Check every asset for duplicates again, in the background
*CorrelationApi* | [**correlationControllerRemoveExclusion**](docs/CorrelationApi.md#correlationcontrollerremoveexclusion) | **DELETE** /correlation/exclusions/{id} | Remove an exclusion rule and recompute
*CorrelationApi* | [**correlationControllerStatus**](docs/CorrelationApi.md#correlationcontrollerstatus) | **GET** /correlation/status | How many duplicates there are and when they were last checked
*CorrelationApi* | [**correlationControllerUpdateConfig**](docs/CorrelationApi.md#correlationcontrollerupdateconfig) | **PUT** /correlation/config | Update duplicate settings and schedule a full recompute
*CustomDetectorExtractionsApi* | [**customDetectorExtractionsControllerCoverage**](docs/CustomDetectorExtractionsApi.md#customdetectorextractionscontrollercoverage) | **GET** /custom-detectors/{id}/extractions/coverage | 
*CustomDetectorExtractionsApi* | [**customDetectorExtractionsControllerGetByFinding**](docs/CustomDetectorExtractionsApi.md#customdetectorextractionscontrollergetbyfinding) | **GET** /findings/{findingId}/extraction | 
*CustomDetectorExtractionsApi* | [**customDetectorExtractionsControllerSearch**](docs/CustomDetectorExtractionsApi.md#customdetectorextractionscontrollersearch) | **GET** /custom-detectors/{id}/extractions | 
*CustomDetectorTestsApi* | [**customDetectorTestsControllerCreate**](docs/CustomDetectorTestsApi.md#customdetectortestscontrollercreate) | **POST** /custom-detectors/{detectorId}/test-scenarios | 
*CustomDetectorTestsApi* | [**customDetectorTestsControllerDelete**](docs/CustomDetectorTestsApi.md#customdetectortestscontrollerdelete) | **DELETE** /custom-detectors/{detectorId}/test-scenarios/{scenarioId} | 
*CustomDetectorTestsApi* | [**customDetectorTestsControllerInput**](docs/CustomDetectorTestsApi.md#customdetectortestscontrollerinput) | **GET** /custom-detectors/{detectorId}/test-scenarios/{scenarioId}/input | 
*CustomDetectorTestsApi* | [**customDetectorTestsControllerList**](docs/CustomDetectorTestsApi.md#customdetectortestscontrollerlist) | **GET** /custom-detectors/{detectorId}/test-scenarios | 
*CustomDetectorTestsApi* | [**customDetectorTestsControllerRun**](docs/CustomDetectorTestsApi.md#customdetectortestscontrollerrun) | **POST** /custom-detectors/{detectorId}/test-scenarios/run | 
*CustomDetectorsApi* | [**customDetectorsControllerClearTrainingExamples**](docs/CustomDetectorsApi.md#customdetectorscontrollercleartrainingexamples) | **DELETE** /custom-detectors/{id}/training-examples | Delete all training examples for a detector
*CustomDetectorsApi* | [**customDetectorsControllerCreate**](docs/CustomDetectorsApi.md#customdetectorscontrollercreate) | **POST** /custom-detectors | Create custom detector
*CustomDetectorsApi* | [**customDetectorsControllerDelete**](docs/CustomDetectorsApi.md#customdetectorscontrollerdelete) | **DELETE** /custom-detectors/{id} | Delete custom detector
*CustomDetectorsApi* | [**customDetectorsControllerDeleteFile**](docs/CustomDetectorsApi.md#customdetectorscontrollerdeletefile) | **DELETE** /custom-detectors/{id}/files/{fileId} | Delete a code detector file
*CustomDetectorsApi* | [**customDetectorsControllerDeleteTrainingExample**](docs/CustomDetectorsApi.md#customdetectorscontrollerdeletetrainingexample) | **DELETE** /custom-detectors/{id}/training-examples/{exampleId} | Delete a single training example
*CustomDetectorsApi* | [**customDetectorsControllerFileContent**](docs/CustomDetectorsApi.md#customdetectorscontrollerfilecontent) | **GET** /custom-detectors/{id}/files/{fileId}/content | Stream a code detector file\&#39;s bytes
*CustomDetectorsApi* | [**customDetectorsControllerGetById**](docs/CustomDetectorsApi.md#customdetectorscontrollergetbyid) | **GET** /custom-detectors/{id} | Get custom detector by ID
*CustomDetectorsApi* | [**customDetectorsControllerList**](docs/CustomDetectorsApi.md#customdetectorscontrollerlist) | **GET** /custom-detectors | List custom detectors
*CustomDetectorsApi* | [**customDetectorsControllerListExamples**](docs/CustomDetectorsApi.md#customdetectorscontrollerlistexamples) | **GET** /custom-detectors/examples | List custom detector starter examples
*CustomDetectorsApi* | [**customDetectorsControllerListFiles**](docs/CustomDetectorsApi.md#customdetectorscontrollerlistfiles) | **GET** /custom-detectors/{id}/files | List a code detector\&#39;s uploaded files
*CustomDetectorsApi* | [**customDetectorsControllerListTrainingExamples**](docs/CustomDetectorsApi.md#customdetectorscontrollerlisttrainingexamples) | **GET** /custom-detectors/{id}/training-examples | List stored training examples for a detector
*CustomDetectorsApi* | [**customDetectorsControllerParseTrainingExamples**](docs/CustomDetectorsApi.md#customdetectorscontrollerparsetrainingexamples) | **POST** /custom-detectors/training-examples/parse | Parse uploaded training examples file
*CustomDetectorsApi* | [**customDetectorsControllerRetireOutOfScopeFindings**](docs/CustomDetectorsApi.md#customdetectorscontrollerretireoutofscopefindings) | **POST** /custom-detectors/{id}/retire-out-of-scope-findings | Retire findings this detector can no longer produce
*CustomDetectorsApi* | [**customDetectorsControllerSaveTrainingExamples**](docs/CustomDetectorsApi.md#customdetectorscontrollersavetrainingexamples) | **POST** /custom-detectors/{id}/training-examples | Save training examples for a detector
*CustomDetectorsApi* | [**customDetectorsControllerTrain**](docs/CustomDetectorsApi.md#customdetectorscontrollertrain) | **POST** /custom-detectors/{id}/train | Trigger custom detector training
*CustomDetectorsApi* | [**customDetectorsControllerTrainingExamplesStats**](docs/CustomDetectorsApi.md#customdetectorscontrollertrainingexamplesstats) | **GET** /custom-detectors/{id}/training-examples/stats | Get training example counts grouped by label
*CustomDetectorsApi* | [**customDetectorsControllerTrainingHistory**](docs/CustomDetectorsApi.md#customdetectorscontrollertraininghistory) | **GET** /custom-detectors/{id}/training-history | List training history for custom detector
*CustomDetectorsApi* | [**customDetectorsControllerUpdate**](docs/CustomDetectorsApi.md#customdetectorscontrollerupdate) | **PATCH** /custom-detectors/{id} | Update custom detector
*CustomDetectorsApi* | [**customDetectorsControllerUploadFile**](docs/CustomDetectorsApi.md#customdetectorscontrolleruploadfile) | **POST** /custom-detectors/{id}/files | Upload one file to a code detector
*DataProductsApi* | [**dataProductsControllerAddGrant**](docs/DataProductsApi.md#dataproductscontrolleraddgrant) | **POST** /data-products/{id}/grants | Grant a group Data reader access across all Output Ports of this Data Product
*DataProductsApi* | [**dataProductsControllerAddOutputPort**](docs/DataProductsApi.md#dataproductscontrolleraddoutputport) | **POST** /data-products/{id}/output-ports | Add an Output Port: published when it has SQL and nobody has to approve first, else a draft
*DataProductsApi* | [**dataProductsControllerBlockInput**](docs/DataProductsApi.md#dataproductscontrollerblockinput) | **POST** /data-products/{id}/blocks | Upstream table/source owner blocks a Data Product Input Port immediately
*DataProductsApi* | [**dataProductsControllerByPortAsset**](docs/DataProductsApi.md#dataproductscontrollerbyportasset) | **GET** /data-products/by-port-asset/{assetId} | Look up the parent Data Product for an Output Port backing Asset
*DataProductsApi* | [**dataProductsControllerClaim**](docs/DataProductsApi.md#dataproductscontrollerclaim) | **POST** /data-products/{id}/claim | Take a proposed Data Product on for a group
*DataProductsApi* | [**dataProductsControllerConsumers**](docs/DataProductsApi.md#dataproductscontrollerconsumers) | **GET** /data-products/{id}/consumers | Who uses a Data Product: products built on it, SQL connections and MCP readers of the last 30 days
*DataProductsApi* | [**dataProductsControllerCreate**](docs/DataProductsApi.md#dataproductscontrollercreate) | **POST** /data-products | Create a Data Product, or propose one by leaving out the owning group
*DataProductsApi* | [**dataProductsControllerCreateDomain**](docs/DataProductsApi.md#dataproductscontrollercreatedomain) | **POST** /data-products/domains | Start a domain, a glossary term of the \&quot;Domains\&quot; scheme, or get the one with this name
*DataProductsApi* | [**dataProductsControllerDecideAccessRequest**](docs/DataProductsApi.md#dataproductscontrollerdecideaccessrequest) | **POST** /data-products/{id}/access-requests/{requestId}/decide | Approve or deny a Data Product access request
*DataProductsApi* | [**dataProductsControllerDecideConsent**](docs/DataProductsApi.md#dataproductscontrollerdecideconsent) | **POST** /data-products/{id}/input-consents/{assetId}/decide | An owner or steward allows or refuses the use of a table
*DataProductsApi* | [**dataProductsControllerExportBundle**](docs/DataProductsApi.md#dataproductscontrollerexportbundle) | **GET** /data-products/{id}/bundle | Download the ODPS document, the ODCS contract of every published port and the Ossie documents of the metrics as a ZIP
*DataProductsApi* | [**dataProductsControllerExportOdps**](docs/DataProductsApi.md#dataproductscontrollerexportodps) | **GET** /data-products/{id}/odps | Export the Bitol ODPS v1.1.0 document; contractId names the ODCS contract of each port
*DataProductsApi* | [**dataProductsControllerExternalTarget**](docs/DataProductsApi.md#dataproductscontrollerexternaltarget) | **GET** /data-products/external-target/{assetId} | A scanned table to share as an external Data Product port: its columns with the masks they inherit, which are restricted (also through lineage), and where it comes from
*DataProductsApi* | [**dataProductsControllerGet**](docs/DataProductsApi.md#dataproductscontrollerget) | **GET** /data-products/{id} | Get full Data Product specification and ports
*DataProductsApi* | [**dataProductsControllerImportOdps**](docs/DataProductsApi.md#dataproductscontrollerimportodps) | **POST** /data-products/import-odps | Dry-run or apply a Bitol ODPS v1.1.0 YAML Data Product manifest, checked against the official schema
*DataProductsApi* | [**dataProductsControllerInputConsents**](docs/DataProductsApi.md#dataproductscontrollerinputconsents) | **GET** /data-products/input-consents | Data Products that asked to use a table or source, and the answer
*DataProductsApi* | [**dataProductsControllerInputOptions**](docs/DataProductsApi.md#dataproductscontrollerinputoptions) | **GET** /data-products/input-options | What each visible table needs before a Data Product can use it: nothing, an approval already given, or an owner who is asked
*DataProductsApi* | [**dataProductsControllerList**](docs/DataProductsApi.md#dataproductscontrollerlist) | **GET** /data-products | List Data Products in the workspace storefront
*DataProductsApi* | [**dataProductsControllerMakeMainVersion**](docs/DataProductsApi.md#dataproductscontrollermakemainversion) | **POST** /data-products/{id}/versions/{versionId}/main | Make a version the one products.&lt;slug&gt;.&lt;port&gt; gives
*DataProductsApi* | [**dataProductsControllerNextVersion**](docs/DataProductsApi.md#dataproductscontrollernextversion) | **GET** /data-products/{id}/versions/next | What the next version would be, and what it would change
*DataProductsApi* | [**dataProductsControllerOptions**](docs/DataProductsApi.md#dataproductscontrolleroptions) | **GET** /data-products/options | Publishing capabilities, eligible owning groups, domains, and editable Data Products
*DataProductsApi* | [**dataProductsControllerPendingDecisions**](docs/DataProductsApi.md#dataproductscontrollerpendingdecisions) | **GET** /data-products/pending-decisions | Approvals waiting for the caller, and proposals a team of theirs can claim
*DataProductsApi* | [**dataProductsControllerPreviewPort**](docs/DataProductsApi.md#dataproductscontrollerpreviewport) | **POST** /data-products/preview-port | Pre-flight Output Port check: auto-derived Input Ports, owning-group access, strict-floor column preview, and breaking-change check
*DataProductsApi* | [**dataProductsControllerPublishPort**](docs/DataProductsApi.md#dataproductscontrollerpublishport) | **POST** /data-products/{id}/output-ports/{portId}/publish | Publish the draft of an Output Port, or ask the owners whose approval is missing
*DataProductsApi* | [**dataProductsControllerPublishVersion**](docs/DataProductsApi.md#dataproductscontrollerpublishversion) | **POST** /data-products/{id}/publish-version | Publish the changed drafts as the next version, or ask the owners whose approval is missing
*DataProductsApi* | [**dataProductsControllerRemoveGrant**](docs/DataProductsApi.md#dataproductscontrollerremovegrant) | **DELETE** /data-products/{id}/grants/{grantId} | Revoke a group grant from a Data Product
*DataProductsApi* | [**dataProductsControllerRemoveOutputPort**](docs/DataProductsApi.md#dataproductscontrollerremoveoutputport) | **DELETE** /data-products/{id}/output-ports/{portId} | Remove an Output Port from a Data Product
*DataProductsApi* | [**dataProductsControllerRequestAccess**](docs/DataProductsApi.md#dataproductscontrollerrequestaccess) | **POST** /data-products/{id}/access-requests | Request Data reader access to a Data Product
*DataProductsApi* | [**dataProductsControllerRequestConsent**](docs/DataProductsApi.md#dataproductscontrollerrequestconsent) | **POST** /data-products/{id}/input-consents/request | Ask the owners of governed inputs for approval
*DataProductsApi* | [**dataProductsControllerRetireVersion**](docs/DataProductsApi.md#dataproductscontrollerretireversion) | **POST** /data-products/{id}/versions/{versionId}/retire | Close the own address of a version
*DataProductsApi* | [**dataProductsControllerSaveDraft**](docs/DataProductsApi.md#dataproductscontrollersavedraft) | **PUT** /data-products/{id}/output-ports/{portId}/draft | Save the canvas and SQL of an Output Port; readers keep the published version
*DataProductsApi* | [**dataProductsControllerServeVersion**](docs/DataProductsApi.md#dataproductscontrollerserveversion) | **POST** /data-products/{id}/versions/{versionId}/serve | Make a retired version readable again, at its own address
*DataProductsApi* | [**dataProductsControllerSuggestInputs**](docs/DataProductsApi.md#dataproductscontrollersuggestinputs) | **POST** /data-products/suggest-inputs | Tables and Data Products a Data Product could be built from, with the reasons: its name and description, foreign keys, lineage and key columns. Only what the caller can see.
*DataProductsApi* | [**dataProductsControllerTransitionLifecycle**](docs/DataProductsApi.md#dataproductscontrollertransitionlifecycle) | **POST** /data-products/{id}/lifecycle | Transition Data Product lifecycle or badge (runs Certification Gate for Certified)
*DataProductsApi* | [**dataProductsControllerUnblockInput**](docs/DataProductsApi.md#dataproductscontrollerunblockinput) | **DELETE** /data-products/{id}/blocks/{inputPortId} | Lift an upstream owner block on an Input Port
*DataProductsApi* | [**dataProductsControllerUpdate**](docs/DataProductsApi.md#dataproductscontrollerupdate) | **PATCH** /data-products/{id} | Update Data Product metadata, SLA, glossary terms, or SQL gateway toggle
*DataProductsApi* | [**dataProductsControllerUpdateOutputPort**](docs/DataProductsApi.md#dataproductscontrollerupdateoutputport) | **PATCH** /data-products/{id}/output-ports/{portId} | Update an Output Port definition or metadata
*DataProductsApi* | [**dataProductsControllerUses**](docs/DataProductsApi.md#dataproductscontrolleruses) | **GET** /data-products/uses | List Data Products consuming an upstream table or source (with 30d reads and block controls)
*DataProductsApi* | [**heldObjectsControllerList**](docs/DataProductsApi.md#heldobjectscontrollerlist) | **GET** /data-products/held-objects | Which tables of Data Products hold which business object
*DataProductsApi* | [**productSemanticsControllerApplyProposal**](docs/DataProductsApi.md#productsemanticscontrollerapplyproposal) | **POST** /data-products/{id}/semantics/proposal | Put proposed metrics, keys and links into the draft
*DataProductsApi* | [**productSemanticsControllerCheck**](docs/DataProductsApi.md#productsemanticscontrollercheck) | **POST** /data-products/{id}/semantics/check | Check the draft with your rights: keys, links and one value per metric. Read the draft until &#x60;check.status&#x60; is no longer &#x60;running&#x60;
*DataProductsApi* | [**productSemanticsControllerDiscardDraft**](docs/DataProductsApi.md#productsemanticscontrollerdiscarddraft) | **DELETE** /data-products/{id}/semantics/draft | Discard the draft of the metrics
*DataProductsApi* | [**productSemanticsControllerDraft**](docs/DataProductsApi.md#productsemanticscontrollerdraft) | **GET** /data-products/{id}/semantics/draft | The draft of the metrics, and its last check
*DataProductsApi* | [**productSemanticsControllerImportOssie**](docs/DataProductsApi.md#productsemanticscontrollerimportossie) | **POST** /data-products/{id}/semantics/import | Read metrics, keys and links from Apache Ossie files: a report, and with &#x60;apply&#x60; the draft. Nothing is published, and no table or source is added.
*DataProductsApi* | [**productSemanticsControllerMetrics**](docs/DataProductsApi.md#productsemanticscontrollermetrics) | **GET** /data-products/{id}/metrics | The published metrics, what they can be split by, and which you can use
*DataProductsApi* | [**productSemanticsControllerOssie**](docs/DataProductsApi.md#productsemanticscontrollerossie) | **GET** /data-products/{id}/ossie | The metrics and business objects as Apache Ossie documents, without what you may not see
*DataProductsApi* | [**productSemanticsControllerPublish**](docs/DataProductsApi.md#productsemanticscontrollerpublish) | **POST** /data-products/{id}/semantics/publish | Publish the checked draft as a version
*DataProductsApi* | [**productSemanticsControllerQuery**](docs/DataProductsApi.md#productsemanticscontrollerquery) | **POST** /data-products/{id}/metrics/query | Ask for metrics. Answers with a query run: poll it, then fetch its result
*DataProductsApi* | [**productSemanticsControllerSaveDraft**](docs/DataProductsApi.md#productsemanticscontrollersavedraft) | **PUT** /data-products/{id}/semantics/draft | Save the draft of the metrics; readers keep what they have
*DataProductsApi* | [**productSemanticsControllerSuggestions**](docs/DataProductsApi.md#productsemanticscontrollersuggestions) | **GET** /data-products/{id}/semantics/suggestions | Keys, links and first metrics the catalog suggests
*DataQueryApi* | [**dataQueryControllerCancel**](docs/DataQueryApi.md#dataquerycontrollercancel) | **POST** /query-runs/{id}/cancel | Stop one of your queries
*DataQueryApi* | [**dataQueryControllerCreate**](docs/DataQueryApi.md#dataquerycontrollercreate) | **POST** /query-runs | Run one SELECT; poll the run for its status
*DataQueryApi* | [**dataQueryControllerCreateSaved**](docs/DataQueryApi.md#dataquerycontrollercreatesaved) | **POST** /saved-queries | Save SQL under a name
*DataQueryApi* | [**dataQueryControllerGet**](docs/DataQueryApi.md#dataquerycontrollerget) | **GET** /query-runs/{id} | One of your queries
*DataQueryApi* | [**dataQueryControllerGetCatalog**](docs/DataQueryApi.md#dataquerycontrollergetcatalog) | **GET** /data-query/catalog | The tables you can query with SQL, and those you could with access
*DataQueryApi* | [**dataQueryControllerGetSaved**](docs/DataQueryApi.md#dataquerycontrollergetsaved) | **GET** /saved-queries/{id} | One of your saved queries
*DataQueryApi* | [**dataQueryControllerGetSettings**](docs/DataQueryApi.md#dataquerycontrollergetsettings) | **GET** /data-query/settings | The SQL limits of this workspace
*DataQueryApi* | [**dataQueryControllerList**](docs/DataQueryApi.md#dataquerycontrollerlist) | **GET** /query-runs | Your recent queries in this workspace
*DataQueryApi* | [**dataQueryControllerListSaved**](docs/DataQueryApi.md#dataquerycontrollerlistsaved) | **GET** /saved-queries | Your saved SQL in this workspace
*DataQueryApi* | [**dataQueryControllerReceive**](docs/DataQueryApi.md#dataquerycontrollerreceive) | **POST** /query-runs/{id}/result | Internal: a query job posts its result here
*DataQueryApi* | [**dataQueryControllerRemoveSaved**](docs/DataQueryApi.md#dataquerycontrollerremovesaved) | **DELETE** /saved-queries/{id} | Delete a saved query
*DataQueryApi* | [**dataQueryControllerResult**](docs/DataQueryApi.md#dataquerycontrollerresult) | **GET** /query-runs/{id}/result | The rows of a finished query (Arrow IPC stream), or its exported file
*DataQueryApi* | [**dataQueryControllerUpdateSaved**](docs/DataQueryApi.md#dataquerycontrollerupdatesaved) | **PATCH** /saved-queries/{id} | Rename a saved query or save new SQL under it
*DataQueryApi* | [**dataQueryControllerUpdateSettings**](docs/DataQueryApi.md#dataquerycontrollerupdatesettings) | **PUT** /data-query/settings | Set the limits of SQL queries in this workspace
*EmbeddingsApi* | [**embeddingControllerBoilerplate**](docs/EmbeddingsApi.md#embeddingcontrollerboilerplate) | **GET** /sources/{sourceId}/boilerplate-clusters | Near-duplicate finding clusters in a source (repeated boilerplate)
*EmbeddingsApi* | [**embeddingControllerBoilerplateGlobal**](docs/EmbeddingsApi.md#embeddingcontrollerboilerplateglobal) | **GET** /embeddings/boilerplate-clusters | Near-duplicate finding clusters across the corpus, optionally filtered to specific sources
*EmbeddingsApi* | [**embeddingControllerChunks**](docs/EmbeddingsApi.md#embeddingcontrollerchunks) | **POST** /sources/{sourceId}/embeddings/chunks | Store asset chunk-to-content mappings
*EmbeddingsApi* | [**embeddingControllerCollection**](docs/EmbeddingsApi.md#embeddingcontrollercollection) | **GET** /embeddings/collection | What a scan should prepare for embedding in this workspace: text chunks, and which media in what form
*EmbeddingsApi* | [**embeddingControllerGetSettings**](docs/EmbeddingsApi.md#embeddingcontrollergetsettings) | **GET** /embeddings/settings | Embedding configuration for this workspace, the deployment defaults behind it, and corpus size
*EmbeddingsApi* | [**embeddingControllerRebuild**](docs/EmbeddingsApi.md#embeddingcontrollerrebuild) | **POST** /embeddings/rebuild | Purge every stored vector for this workspace and re-embed the corpus from scratch
*EmbeddingsApi* | [**embeddingControllerRecalibrate**](docs/EmbeddingsApi.md#embeddingcontrollerrecalibrate) | **POST** /embeddings/recalibrate | Schedule a full evidence-ranking recalibration pass (importance scores, outliers, near-duplicate groups)
*EmbeddingsApi* | [**embeddingControllerReindex**](docs/EmbeddingsApi.md#embeddingcontrollerreindex) | **POST** /embeddings/reindex | Reconcile stored findings and asset chunks into the configured embedding space
*EmbeddingsApi* | [**embeddingControllerSimilar**](docs/EmbeddingsApi.md#embeddingcontrollersimilar) | **GET** /findings/{findingId}/similar | Find semantically similar findings with ranking evidence
*EmbeddingsApi* | [**embeddingControllerStatus**](docs/EmbeddingsApi.md#embeddingcontrollerstatus) | **GET** /embeddings/status | Get semantic storage and search capability
*EmbeddingsApi* | [**embeddingControllerUpdateSettings**](docs/EmbeddingsApi.md#embeddingcontrollerupdatesettings) | **PUT** /embeddings/settings | Change embedding configuration; redefining the vector space purges the corpus and re-embeds it
*EntitiesApi* | [**entitiesControllerAddValue**](docs/EntitiesApi.md#entitiescontrolleraddvalue) | **POST** /entities/{idOrKey}/values | Add an identifier (or promote an indexed value). A value another entity holds becomes a conflict to review
*EntitiesApi* | [**entitiesControllerCoMentions**](docs/EntitiesApi.md#entitiescontrollercomentions) | **GET** /entities/{idOrKey}/co-mentions | Entities that appear in the same assets
*EntitiesApi* | [**entitiesControllerConfig**](docs/EntitiesApi.md#entitiescontrollerconfig) | **GET** /entities/config | The Entities switch and which labels take part in resolution (names, identifiers)
*EntitiesApi* | [**entitiesControllerCreate**](docs/EntitiesApi.md#entitiescontrollercreate) | **POST** /entities | Create an entity, optionally from a finding or an indexed value (\&quot;Make entity\&quot;)
*EntitiesApi* | [**entitiesControllerExport**](docs/EntitiesApi.md#entitiescontrollerexport) | **GET** /entities/{idOrKey}/export | Export mentions as CSV or JSON: \&quot;what do we hold about this person\&quot; (access request)
*EntitiesApi* | [**entitiesControllerGet**](docs/EntitiesApi.md#entitiescontrollerget) | **GET** /entities/{idOrKey} | An entity: values and identifiers, live counters, anchor record, pending candidates
*EntitiesApi* | [**entitiesControllerListCandidates**](docs/EntitiesApi.md#entitiescontrollerlistcandidates) | **GET** /entities/candidates | The entity review queue: proposed values with scores and up to 3 occurrences each
*EntitiesApi* | [**entitiesControllerListMentions**](docs/EntitiesApi.md#entitiescontrollerlistmentions) | **GET** /entities/{idOrKey}/mentions | Mentions of an entity across all sources (keyset-paged)
*EntitiesApi* | [**entitiesControllerMerge**](docs/EntitiesApi.md#entitiescontrollermerge) | **POST** /entities/{idOrKey}/merge | Merge this entity into another: values, references and watches move, and it redirects
*EntitiesApi* | [**entitiesControllerOverview**](docs/EntitiesApi.md#entitiescontrolleroverview) | **GET** /entities/{idOrKey}/overview | Mentions over time, sources, and the entities most often mentioned with this one
*EntitiesApi* | [**entitiesControllerRemoveValue**](docs/EntitiesApi.md#entitiescontrollerremovevalue) | **DELETE** /entities/values/{valueId} | Remove an identifier or a confirmed value
*EntitiesApi* | [**entitiesControllerResolve**](docs/EntitiesApi.md#entitiescontrollerresolve) | **POST** /entities/resolve | Queue a full resolution pass: alias values, candidates over the whole index, counters
*EntitiesApi* | [**entitiesControllerReview**](docs/EntitiesApi.md#entitiescontrollerreview) | **POST** /entities/candidates/review | Accept or reject candidates (batch). A rejection is remembered; a conflict can also be moved
*EntitiesApi* | [**entitiesControllerSaveConfig**](docs/EntitiesApi.md#entitiescontrollersaveconfig) | **PUT** /entities/config | Declare custom labels as names or identifiers; alias values are regenerated
*EntitiesApi* | [**entitiesControllerSearch**](docs/EntitiesApi.md#entitiescontrollersearch) | **GET** /entities | Search entities by name, alias or identifier value, with mention counters
*EntitiesApi* | [**entitiesControllerUpdate**](docs/EntitiesApi.md#entitiescontrollerupdate) | **PATCH** /entities/{idOrKey} | Set an entity\&#39;s anchor URN or attributes
*ExploreApi* | [**exploreControllerColumns**](docs/ExploreApi.md#explorecontrollercolumns) | **POST** /explore/columns | Columns and column lineage of the assets on a canvas
*ExploreApi* | [**exploreControllerCreateView**](docs/ExploreApi.md#explorecontrollercreateview) | **POST** /explore/views | Save an Explore view
*ExploreApi* | [**exploreControllerDeleteView**](docs/ExploreApi.md#explorecontrollerdeleteview) | **DELETE** /explore/views/{id} | Delete a saved Explore view
*ExploreApi* | [**exploreControllerFind**](docs/ExploreApi.md#explorecontrollerfind) | **POST** /explore/find | Which of the assets on a canvas answer a question
*ExploreApi* | [**exploreControllerGetView**](docs/ExploreApi.md#explorecontrollergetview) | **GET** /explore/views/{id} | One saved Explore view
*ExploreApi* | [**exploreControllerListViews**](docs/ExploreApi.md#explorecontrollerlistviews) | **GET** /explore/views | Saved Explore views, the last changed first
*ExploreApi* | [**exploreControllerNeighbourhood**](docs/ExploreApi.md#explorecontrollerneighbourhood) | **POST** /explore/neighbourhood | What these assets are connected to, and why
*ExploreApi* | [**exploreControllerOverlay**](docs/ExploreApi.md#explorecontrolleroverlay) | **POST** /explore/overview/overlay | The glossary, Data Products or duplicates of the cards on the map
*ExploreApi* | [**exploreControllerOverview**](docs/ExploreApi.md#explorecontrolleroverview) | **POST** /explore/overview | Every asset a filter matches, as a map
*ExploreApi* | [**exploreControllerStarters**](docs/ExploreApi.md#explorecontrollerstarters) | **GET** /explore/starters | Where to start exploring
*ExploreApi* | [**exploreControllerUpdateView**](docs/ExploreApi.md#explorecontrollerupdateview) | **PATCH** /explore/views/{id} | Change a saved Explore view; what is left out stays
*FindingsApi* | [**findingsControllerAssetSeverityCounts**](docs/FindingsApi.md#findingscontrollerassetseveritycounts) | **POST** /findings/assets/severity-counts | Unresolved finding counts per asset, for a set of assets
*FindingsApi* | [**findingsControllerBulkUpdate**](docs/FindingsApi.md#findingscontrollerbulkupdate) | **POST** /findings/bulk-update | Bulk update findings
*FindingsApi* | [**findingsControllerCancelBulkOperation**](docs/FindingsApi.md#findingscontrollercancelbulkoperation) | **POST** /findings/bulk-operations/{operationId}/cancel | Cancel a background bulk finding operation
*FindingsApi* | [**findingsControllerCreate**](docs/FindingsApi.md#findingscontrollercreate) | **POST** /findings/create | Create a new finding
*FindingsApi* | [**findingsControllerFindOne**](docs/FindingsApi.md#findingscontrollerfindone) | **GET** /findings/{id} | Get a finding by ID
*FindingsApi* | [**findingsControllerGetBulkOperation**](docs/FindingsApi.md#findingscontrollergetbulkoperation) | **GET** /findings/bulk-operations/{operationId} | Get a background bulk finding operation
*FindingsApi* | [**findingsControllerGetDiscoveryOverview**](docs/FindingsApi.md#findingscontrollergetdiscoveryoverview) | **GET** /findings/discovery | Get discovery dashboard overview data
*FindingsApi* | [**findingsControllerGetStats**](docs/FindingsApi.md#findingscontrollergetstats) | **GET** /findings/stats | Get finding statistics
*FindingsApi* | [**findingsControllerGetStatsFreshness**](docs/FindingsApi.md#findingscontrollergetstatsfreshness) | **GET** /findings/stats/freshness | Freshness of the pre-aggregated finding statistics shared by the dashboard charts
*FindingsApi* | [**findingsControllerListAssetSummaries**](docs/FindingsApi.md#findingscontrollerlistassetsummaries) | **GET** /findings/assets | List asset finding summaries with optional filters
*FindingsApi* | [**findingsControllerListBulkOperations**](docs/FindingsApi.md#findingscontrollerlistbulkoperations) | **GET** /findings/bulk-operations | List background bulk finding operations
*FindingsApi* | [**findingsControllerRefreshDiscoveryStats**](docs/FindingsApi.md#findingscontrollerrefreshdiscoverystats) | **POST** /findings/discovery/refresh | Queue a full rebuild of the pre-aggregated finding statistics
*FindingsApi* | [**findingsControllerUpdate**](docs/FindingsApi.md#findingscontrollerupdate) | **PATCH** /findings/{id} | Update a finding
*GlossaryApi* | [**glossaryControllerActivity**](docs/GlossaryApi.md#glossarycontrolleractivity) | **GET** /glossary/terms/{idOrKey}/activity | A term\&#39;s history (paged)
*GlossaryApi* | [**glossaryControllerApprove**](docs/GlossaryApi.md#glossarycontrollerapprove) | **POST** /glossary/{id}/approve | DRAFT → APPROVED
*GlossaryApi* | [**glossaryControllerApproveRelation**](docs/GlossaryApi.md#glossarycontrollerapproverelation) | **POST** /glossary/relations/{id}/approve | 
*GlossaryApi* | [**glossaryControllerBulkUpdate**](docs/GlossaryApi.md#glossarycontrollerbulkupdate) | **POST** /glossary/bulk | Bulk approve/unapprove/deprecate, retype, move scheme or change kind (operator)
*GlossaryApi* | [**glossaryControllerCreateRelation**](docs/GlossaryApi.md#glossarycontrollercreaterelation) | **POST** /glossary/relations | Create a relation (APPROVED for operators)
*GlossaryApi* | [**glossaryControllerCreateScheme**](docs/GlossaryApi.md#glossarycontrollercreatescheme) | **POST** /glossary/schemes | Create a scheme
*GlossaryApi* | [**glossaryControllerDeleteScheme**](docs/GlossaryApi.md#glossarycontrollerdeletescheme) | **DELETE** /glossary/schemes/{id} | Delete an empty scheme
*GlossaryApi* | [**glossaryControllerDeprecate**](docs/GlossaryApi.md#glossarycontrollerdeprecate) | **POST** /glossary/{id}/deprecate | APPROVED → DEPRECATED, optionally with a successor
*GlossaryApi* | [**glossaryControllerExport**](docs/GlossaryApi.md#glossarycontrollerexport) | **GET** /glossary/export | Export as CSV, SKOS JSON-LD or, for its business objects, as an Apache Ossie ontology
*GlossaryApi* | [**glossaryControllerGetScheme**](docs/GlossaryApi.md#glossarycontrollergetscheme) | **GET** /glossary/schemes/{id} | 
*GlossaryApi* | [**glossaryControllerGetTerm**](docs/GlossaryApi.md#glossarycontrollergetterm) | **GET** /glossary/terms/{idOrKey} | A term by id or key (old keys resolve): scheme, relations, broader chain, narrower list
*GlossaryApi* | [**glossaryControllerImport**](docs/GlossaryApi.md#glossarycontrollerimport) | **POST** /glossary/import | Import CSV, SKOS JSON-LD or business objects from Apache Ossie. Defaults to a dry run that reports creates, updates, skips, conflicts and refusals.
*GlossaryApi* | [**glossaryControllerImportJob**](docs/GlossaryApi.md#glossarycontrollerimportjob) | **GET** /glossary/import/{jobId} | An import report
*GlossaryApi* | [**glossaryControllerList**](docs/GlossaryApi.md#glossarycontrollerlist) | **GET** /glossary | List glossary terms
*GlossaryApi* | [**glossaryControllerListRelations**](docs/GlossaryApi.md#glossarycontrollerlistrelations) | **GET** /glossary/relations | List relations
*GlossaryApi* | [**glossaryControllerListSchemes**](docs/GlossaryApi.md#glossarycontrollerlistschemes) | **GET** /glossary/schemes | List schemes with term counts
*GlossaryApi* | [**glossaryControllerLookup**](docs/GlossaryApi.md#glossarycontrollerlookup) | **GET** /glossary/lookup | Resolve a name, alias, code or hidden alias to glossary terms (exact, prefix, substring, semantic)
*GlossaryApi* | [**glossaryControllerReinstate**](docs/GlossaryApi.md#glossarycontrollerreinstate) | **POST** /glossary/{id}/reinstate | DEPRECATED → APPROVED
*GlossaryApi* | [**glossaryControllerRemove**](docs/GlossaryApi.md#glossarycontrollerremove) | **DELETE** /glossary/{id} | Delete a glossary term (deletion is remembered)
*GlossaryApi* | [**glossaryControllerRemoveRelation**](docs/GlossaryApi.md#glossarycontrollerremoverelation) | **DELETE** /glossary/relations/{id} | 
*GlossaryApi* | [**glossaryControllerTree**](docs/GlossaryApi.md#glossarycontrollertree) | **GET** /glossary/schemes/{id}/tree | One level of a scheme taxonomy: roots, or the narrower concepts of parentId
*GlossaryApi* | [**glossaryControllerUnapprove**](docs/GlossaryApi.md#glossarycontrollerunapprove) | **POST** /glossary/{id}/unapprove | APPROVED → DRAFT
*GlossaryApi* | [**glossaryControllerUpdateScheme**](docs/GlossaryApi.md#glossarycontrollerupdatescheme) | **PATCH** /glossary/schemes/{id} | Edit a scheme
*GlossaryApi* | [**glossaryControllerUpsert**](docs/GlossaryApi.md#glossarycontrollerupsert) | **POST** /glossary | Create or update a glossary term (operator)
*GlossaryApi* | [**glossaryModelControllerCreate**](docs/GlossaryApi.md#glossarymodelcontrollercreate) | **POST** /glossary/terms/{idOrKey}/properties | Add a property to a business object
*GlossaryApi* | [**glossaryModelControllerOverview**](docs/GlossaryApi.md#glossarymodelcontrolleroverview) | **GET** /glossary/model | Business objects with their properties, and value types
*GlossaryApi* | [**glossaryModelControllerProperties**](docs/GlossaryApi.md#glossarymodelcontrollerproperties) | **GET** /glossary/terms/{idOrKey}/properties | Properties of a business object, with the inherited ones marked
*GlossaryApi* | [**glossaryModelControllerRemove**](docs/GlossaryApi.md#glossarymodelcontrollerremove) | **DELETE** /glossary/terms/{idOrKey}/properties/{propertyId} | Remove a property
*GlossaryApi* | [**glossaryModelControllerUpdate**](docs/GlossaryApi.md#glossarymodelcontrollerupdate) | **PATCH** /glossary/terms/{idOrKey}/properties/{propertyId} | Change a property
*GlossaryApi* | [**glossarySemanticControllerCounts**](docs/GlossaryApi.md#glossarysemanticcontrollercounts) | **GET** /glossary/proposals/counts | Pending proposals by kind, for the badge
*GlossaryApi* | [**glossarySemanticControllerDecide**](docs/GlossaryApi.md#glossarysemanticcontrollerdecide) | **POST** /glossary/proposals/decide | Accept, edit and accept, dismiss, dismiss forever or skip one proposal
*GlossaryApi* | [**glossarySemanticControllerDecideBulk**](docs/GlossaryApi.md#glossarysemanticcontrollerdecidebulk) | **POST** /glossary/proposals/decide-bulk | Bulk accept or dismiss a group of document (LINK) suggestions
*GlossaryApi* | [**glossarySemanticControllerFindInTextCreate**](docs/GlossaryApi.md#glossarysemanticcontrollerfindintextcreate) | **POST** /glossary/terms/{idOrKey}/find-in-text | \&quot;Find in text\&quot;: create a tested REGEX detector bound to the term
*GlossaryApi* | [**glossarySemanticControllerFindInTextPreview**](docs/GlossaryApi.md#glossarysemanticcontrollerfindintextpreview) | **GET** /glossary/terms/{idOrKey}/find-in-text | \&quot;Find in text\&quot;: the labels, pattern and tests a detector would get
*GlossaryApi* | [**glossarySemanticControllerFindInTextPreviewWith**](docs/GlossaryApi.md#glossarysemanticcontrollerfindintextpreviewwith) | **POST** /glossary/terms/{idOrKey}/find-in-text/preview | 
*GlossaryApi* | [**glossarySemanticControllerFindInTextStatus**](docs/GlossaryApi.md#glossarysemanticcontrollerfindintextstatus) | **GET** /glossary/terms/{idOrKey}/find-in-text/detectors | Detectors generated from a term, with out-of-date flags
*GlossaryApi* | [**glossarySemanticControllerLinkGroups**](docs/GlossaryApi.md#glossarysemanticcontrollerlinkgroups) | **GET** /glossary/proposals/link-groups | Document suggestions grouped per concept, with a score histogram
*GlossaryApi* | [**glossarySemanticControllerList**](docs/GlossaryApi.md#glossarysemanticcontrollerlist) | **GET** /glossary/proposals | The review queue: every proposal, one paged list
*GovernanceApi* | [**governanceControllerAssetColumns**](docs/GovernanceApi.md#governancecontrollerassetcolumns) | **GET** /assets/{id}/columns | A table\&#39;s columns: what stewards said and what open findings classify
*GovernanceApi* | [**governanceControllerAssetGovernance**](docs/GovernanceApi.md#governancecontrollerassetgovernance) | **GET** /assets/{id}/governance | An asset\&#39;s owners, description, lifecycle and checklist
*GovernanceApi* | [**governanceControllerAssetMeaning**](docs/GovernanceApi.md#governancecontrollerassetmeaning) | **GET** /assets/{id}/governance/meaning | The glossary terms an asset is about, and suggested ones
*GovernanceApi* | [**governanceControllerAssetQuality**](docs/GovernanceApi.md#governancecontrollerassetquality) | **GET** /assets/{id}/quality | An asset\&#39;s quality rules, their latest results and its score
*GovernanceApi* | [**governanceControllerAssetRows**](docs/GovernanceApi.md#governancecontrollerassetrows) | **GET** /assets/{id}/rows | A table\&#39;s row filtering: on or off, and its rules for whoever governs it
*GovernanceApi* | [**governanceControllerAssignAssetRole**](docs/GovernanceApi.md#governancecontrollerassignassetrole) | **POST** /assets/{id}/governance/roles | Make someone owner, steward or custodian of an asset
*GovernanceApi* | [**governanceControllerAssignSourceRole**](docs/GovernanceApi.md#governancecontrollerassignsourcerole) | **POST** /sources/{id}/governance/roles | Make someone owner, steward or custodian of a source
*GovernanceApi* | [**governanceControllerCreateQualityRule**](docs/GovernanceApi.md#governancecontrollercreatequalityrule) | **POST** /assets/{id}/quality/rules | Add a quality rule to an asset (and evaluate it at once)
*GovernanceApi* | [**governanceControllerDashboard**](docs/GovernanceApi.md#governancecontrollerdashboard) | **GET** /governance/dashboard | The dashboard: totals, quality over time, what needs someone, coverage per source
*GovernanceApi* | [**governanceControllerDismissSuggestion**](docs/GovernanceApi.md#governancecontrollerdismisssuggestion) | **POST** /assets/{id}/governance/meaning/suggestions/{suggestionId}/dismiss | Dismiss a suggested term for an asset
*GovernanceApi* | [**governanceControllerExportContract**](docs/GovernanceApi.md#governancecontrollerexportcontract) | **GET** /assets/{id}/contract | The asset as an Open Data Contract Standard (v3.2) contract
*GovernanceApi* | [**governanceControllerImportContract**](docs/GovernanceApi.md#governancecontrollerimportcontract) | **PUT** /assets/{id}/contract | Apply an ODCS contract (YAML or JSON text) to the asset
*GovernanceApi* | [**governanceControllerLinkTerm**](docs/GovernanceApi.md#governancecontrollerlinkterm) | **POST** /assets/{id}/governance/meaning | Link a glossary term to an asset by hand
*GovernanceApi* | [**governanceControllerMoveColumn**](docs/GovernanceApi.md#governancecontrollermovecolumn) | **POST** /assets/{id}/columns/{name}/move | Move a removed column\&#39;s annotations to the column it became
*GovernanceApi* | [**governanceControllerPrincipals**](docs/GovernanceApi.md#governancecontrollerprincipals) | **GET** /governance/principals | People and groups of the tenant, for the owner and steward pickers
*GovernanceApi* | [**governanceControllerQualityOptions**](docs/GovernanceApi.md#governancecontrollerqualityoptions) | **GET** /assets/{id}/quality/options | What a quality rule on this asset can use: columns, SQL name, open findings by kind
*GovernanceApi* | [**governanceControllerRemoveAssetRole**](docs/GovernanceApi.md#governancecontrollerremoveassetrole) | **DELETE** /assets/{id}/governance/roles/{roleId} | End a role on an asset (kept as history)
*GovernanceApi* | [**governanceControllerRemoveColumn**](docs/GovernanceApi.md#governancecontrollerremovecolumn) | **DELETE** /assets/{id}/columns/{name} | Forget what was said about one column
*GovernanceApi* | [**governanceControllerRemoveQualityRule**](docs/GovernanceApi.md#governancecontrollerremovequalityrule) | **DELETE** /quality-rules/{ruleId} | Delete a quality rule; its open finding is resolved
*GovernanceApi* | [**governanceControllerRemoveSourceRole**](docs/GovernanceApi.md#governancecontrollerremovesourcerole) | **DELETE** /sources/{id}/governance/roles/{roleId} | End a role on a source (kept as history)
*GovernanceApi* | [**governanceControllerRunQuality**](docs/GovernanceApi.md#governancecontrollerrunquality) | **POST** /assets/{id}/quality/run | Evaluate an asset\&#39;s quality rules now
*GovernanceApi* | [**governanceControllerSourceGovernance**](docs/GovernanceApi.md#governancecontrollersourcegovernance) | **GET** /sources/{id}/governance | A source\&#39;s owners, stewards and custodians, and its coverage
*GovernanceApi* | [**governanceControllerTestQualityRule**](docs/GovernanceApi.md#governancecontrollertestqualityrule) | **POST** /assets/{id}/quality/test | Measure a quality rule now without saving it
*GovernanceApi* | [**governanceControllerUnlinkTerm**](docs/GovernanceApi.md#governancecontrollerunlinkterm) | **DELETE** /assets/{id}/governance/meaning/{termId} | Remove a term linked by hand
*GovernanceApi* | [**governanceControllerUpdateAssetGovernance**](docs/GovernanceApi.md#governancecontrollerupdateassetgovernance) | **PUT** /assets/{id}/governance | Change an asset\&#39;s description, legal basis or lifecycle
*GovernanceApi* | [**governanceControllerUpdateAssetRows**](docs/GovernanceApi.md#governancecontrollerupdateassetrows) | **PUT** /assets/{id}/rows | Turn row filtering on or off and set the table\&#39;s rules
*GovernanceApi* | [**governanceControllerUpdateColumn**](docs/GovernanceApi.md#governancecontrollerupdatecolumn) | **PUT** /assets/{id}/columns/{name} | Describe, classify or confirm one column
*GovernanceApi* | [**governanceControllerUpdateQualityRule**](docs/GovernanceApi.md#governancecontrollerupdatequalityrule) | **PUT** /quality-rules/{ruleId} | Change a quality rule (and evaluate it at once)
*GovernanceApi* | [**governanceControllerUsage**](docs/GovernanceApi.md#governancecontrollerusage) | **GET** /assets/{id}/usage | Who read and exported a table, per day, over the last days
*GovernanceApi* | [**governanceControllerWorkspaceUsage**](docs/GovernanceApi.md#governancecontrollerworkspaceusage) | **GET** /governance/usage | Table reads and exports per day and the top assets, against the period before (&#x60;rising&#x60;: where usage spiked)
*GraphApi* | [**graphControllerColumnLineage**](docs/GraphApi.md#graphcontrollercolumnlineage) | **POST** /graph/lineage/column | Trace one column back through the transformations that produced it
*GraphApi* | [**graphControllerCreateManualEdge**](docs/GraphApi.md#graphcontrollercreatemanualedge) | **POST** /graph/edges/manual | Create a manual edge between two entities (user-defined relation type)
*GraphApi* | [**graphControllerDeleteEdge**](docs/GraphApi.md#graphcontrollerdeleteedge) | **DELETE** /graph/edges/{id} | Delete an edge
*GraphApi* | [**graphControllerExpand**](docs/GraphApi.md#graphcontrollerexpand) | **POST** /graph/expand | Expand the graph around a seed entity (recursive traversal)
*GraphApi* | [**graphControllerIngestEdges**](docs/GraphApi.md#graphcontrolleringestedges) | **POST** /graph/edges | Bulk-upsert source-derived edges from a connector. Idempotent.
*GraphApi* | [**graphControllerLineage**](docs/GraphApi.md#graphcontrollerlineage) | **POST** /graph/lineage | Trace where an asset came from, or what breaks if it changes
*GraphApi* | [**graphControllerPivot**](docs/GraphApi.md#graphcontrollerpivot) | **POST** /graph/pivot | Named pivot question on a node (e.g. who_touched, upstream_lineage, emails)
*GraphApi* | [**graphControllerRebuildEdges**](docs/GraphApi.md#graphcontrollerrebuildedges) | **POST** /graph/rebuild-edges | Rebuild all inferred edges from existing assets and findings
*GraphApi* | [**graphControllerRelationTypes**](docs/GraphApi.md#graphcontrollerrelationtypes) | **GET** /graph/relation-types | Get all relation types in use + vocabulary suggestions
*GraphApi* | [**graphControllerUpdateEdge**](docs/GraphApi.md#graphcontrollerupdateedge) | **PATCH** /graph/edges/{id} | Rename an edge relation type
*HealthApi* | [**healthControllerGetHealth**](docs/HealthApi.md#healthcontrollergethealth) | **GET** / | Health check
*HealthApi* | [**healthControllerPing**](docs/HealthApi.md#healthcontrollerping) | **GET** /ping | Ping endpoint
*HealthApi* | [**healthControllerReady**](docs/HealthApi.md#healthcontrollerready) | **GET** /health/ready | Readiness probe
*IdentityApi* | [**auditControllerList**](docs/IdentityApi.md#auditcontrollerlist) | **GET** /audit-events | Changes made in this workspace, newest first
*IdentityApi* | [**auditControllerResolve**](docs/IdentityApi.md#auditcontrollerresolve) | **GET** /actors/resolve | Display names for actor references
*IdentityApi* | [**meControllerMe**](docs/IdentityApi.md#mecontrollerme) | **GET** /me | Who is calling, and what they may do in this workspace
*InquiriesApi* | [**inquiriesControllerCreate**](docs/InquiriesApi.md#inquiriescontrollercreate) | **POST** /inquiries | Create an inquiry (a saved query) and seed its matches
*InquiriesApi* | [**inquiriesControllerFindOne**](docs/InquiriesApi.md#inquiriescontrollerfindone) | **GET** /inquiries/{id} | Get an inquiry
*InquiriesApi* | [**inquiriesControllerList**](docs/InquiriesApi.md#inquiriescontrollerlist) | **GET** /inquiries | List inquiries (with match counts)
*InquiriesApi* | [**inquiriesControllerListMatches**](docs/InquiriesApi.md#inquiriescontrollerlistmatches) | **GET** /inquiries/{id}/matches | List the findings currently matching this inquiry (paginated)
*InquiriesApi* | [**inquiriesControllerMarkSeen**](docs/InquiriesApi.md#inquiriescontrollermarkseen) | **POST** /inquiries/{id}/seen | Acknowledge the current matches. Does NOT clear the \&quot;new\&quot; count — that is measured against the source\&#39;s latest run and clears when the source runs again.
*InquiriesApi* | [**inquiriesControllerMatchOptions**](docs/InquiriesApi.md#inquiriescontrollermatchoptions) | **GET** /inquiries/match-options | Sources, custom detectors and distinct finding types for the matcher form
*InquiriesApi* | [**inquiriesControllerPreview**](docs/InquiriesApi.md#inquiriescontrollerpreview) | **POST** /inquiries/preview | Preview findings a matcher config currently selects (no save)
*InquiriesApi* | [**inquiriesControllerRematch**](docs/InquiriesApi.md#inquiriescontrollerrematch) | **POST** /inquiries/{id}/rematch | Recompute matches against all current findings
*InquiriesApi* | [**inquiriesControllerRemove**](docs/InquiriesApi.md#inquiriescontrollerremove) | **DELETE** /inquiries/{id} | Delete an inquiry
*InquiriesApi* | [**inquiriesControllerTimeline**](docs/InquiriesApi.md#inquiriescontrollertimeline) | **GET** /inquiries/{id}/timeline | The inquiry\&#39;s own history: config changes and each run\&#39;s deltas
*InquiriesApi* | [**inquiriesControllerUpdate**](docs/InquiriesApi.md#inquiriescontrollerupdate) | **PATCH** /inquiries/{id} | Update an inquiry (matchers change → matches recomputed)
*InstanceSettingsApi* | [**instanceSettingsControllerGetDisplaySettings**](docs/InstanceSettingsApi.md#instancesettingscontrollergetdisplaysettings) | **GET** /instance-settings/display | How dates and language are shown
*InstanceSettingsApi* | [**instanceSettingsControllerGetSettings**](docs/InstanceSettingsApi.md#instancesettingscontrollergetsettings) | **GET** /instance-settings | Get instance settings
*InstanceSettingsApi* | [**instanceSettingsControllerUpdateSettings**](docs/InstanceSettingsApi.md#instancesettingscontrollerupdatesettings) | **PUT** /instance-settings | Update instance settings
*InstanceSettingsApi* | [**mcpSettingsControllerGetTools**](docs/InstanceSettingsApi.md#mcpsettingscontrollergettools) | **GET** /instance-settings/mcp/tools | List MCP tools
*MCPApi* | [**tenantMcpControllerCreate**](docs/MCPApi.md#tenantmcpcontrollercreate) | **POST** /tenant/mcp/tokens | Create an MCP token; the token is returned once
*MCPApi* | [**tenantMcpControllerList**](docs/MCPApi.md#tenantmcpcontrollerlist) | **GET** /tenant/mcp/tokens | MCP tokens: your own, or the whole tenant’s for its access managers
*MCPApi* | [**tenantMcpControllerOverview**](docs/MCPApi.md#tenantmcpcontrolleroverview) | **GET** /tenant/mcp/overview | How MCP clients connect to this tenant
*MCPApi* | [**tenantMcpControllerRemove**](docs/MCPApi.md#tenantmcpcontrollerremove) | **DELETE** /tenant/mcp/tokens/{id} | Delete an MCP token; it stops working at once
*MCPApi* | [**tenantMcpControllerUpdate**](docs/MCPApi.md#tenantmcpcontrollerupdate) | **PATCH** /tenant/mcp/tokens/{id} | Rename, revoke, restore or re-limit an MCP token
*MCPApi* | [**tenantMcpControllerWorkspaces**](docs/MCPApi.md#tenantmcpcontrollerworkspaces) | **GET** /tenant/mcp/workspaces | Workspaces the caller can see, to limit a token to
*MCPApi* | [**workspaceMcpConnectionsControllerList**](docs/MCPApi.md#workspacemcpconnectionscontrollerlist) | **GET** /mcp-connections | MCP connections that reach this workspace
*MaintenanceApi* | [**maintenanceControllerCleanupRun**](docs/MaintenanceApi.md#maintenancecontrollercleanuprun) | **GET** /maintenance/cleanup/runs/{runId} | Poll one cleanup run: rows removed so far, current table, and the final result once done
*MaintenanceApi* | [**maintenanceControllerListFeatures**](docs/MaintenanceApi.md#maintenancecontrollerlistfeatures) | **GET** /maintenance/features | Workspace feature switches (embeddings, duplicate detection): state, how each was turned off, the data each owns and the queues held while off
*MaintenanceApi* | [**maintenanceControllerOverview**](docs/MaintenanceApi.md#maintenancecontrolleroverview) | **GET** /maintenance/overview | Workspace storage overview: per-table row estimates and byte sizes, grouped into protected and cleanable datasets
*MaintenanceApi* | [**maintenanceControllerSetFeature**](docs/MaintenanceApi.md#maintenancecontrollersetfeature) | **PUT** /maintenance/features/{key} | Turn a workspace feature on or off. Off holds its worker queues paused (every replica stops; the Workers tab cannot resume them) and either keeps its data (a pause — turning back on catches up) or, with deleteData, wipes it in the background (poll GET cleanup/runs/:runId). On resumes the queues and catches up: one full duplicate recompute, or an embedding backfill. Body: { enabled: boolean, deleteData?: boolean }. Allowed while the workspace is paused.
*MaintenanceApi* | [**maintenanceControllerStartCleanup**](docs/MaintenanceApi.md#maintenancecontrollerstartcleanup) | **POST** /maintenance/cleanup/{key} | Start wiping one cleanable dataset in the background (scan history, duplicates, embeddings, harness runs, finished queue jobs, derived stats/graph). Protected data is never accepted here. Poll GET cleanup/runs/:runId for progress. Deliberately allowed while paused: freezing the workers first is the recommended quiet window (pause, clean, resume), since no writer can race the wipe.
*NamespacesApi* | [**namespacesControllerCreate**](docs/NamespacesApi.md#namespacescontrollercreate) | **POST** /namespaces | Create a namespace (provisions its Postgres schema + migrations)
*NamespacesApi* | [**namespacesControllerCreateCategory**](docs/NamespacesApi.md#namespacescontrollercreatecategory) | **POST** /namespaces/categories | Create a workspace category
*NamespacesApi* | [**namespacesControllerGet**](docs/NamespacesApi.md#namespacescontrollerget) | **GET** /namespaces/{id} | Get a namespace by id
*NamespacesApi* | [**namespacesControllerList**](docs/NamespacesApi.md#namespacescontrollerlist) | **GET** /namespaces | List the namespaces the caller can see
*NamespacesApi* | [**namespacesControllerListCategories**](docs/NamespacesApi.md#namespacescontrollerlistcategories) | **GET** /namespaces/categories | List workspace categories with workspace counts
*NamespacesApi* | [**namespacesControllerOwningGroups**](docs/NamespacesApi.md#namespacescontrollerowninggroups) | **GET** /namespaces/owning-groups | Groups the caller may create workspaces for
*NamespacesApi* | [**namespacesControllerRemove**](docs/NamespacesApi.md#namespacescontrollerremove) | **DELETE** /namespaces/{id} | Soft-delete a namespace (hidden from listings; data retained)
*NamespacesApi* | [**namespacesControllerRemoveCategory**](docs/NamespacesApi.md#namespacescontrollerremovecategory) | **DELETE** /namespaces/categories/{categoryId} | Delete a category (its workspaces fall back to the default category)
*NamespacesApi* | [**namespacesControllerStats**](docs/NamespacesApi.md#namespacescontrollerstats) | **GET** /namespaces/stats | Per-namespace source rollups (total + failing + running + pending)
*NamespacesApi* | [**namespacesControllerThumbnail**](docs/NamespacesApi.md#namespacescontrollerthumbnail) | **GET** /namespaces/{id}/thumbnail | Stream a namespace\&#39;s thumbnail image
*NamespacesApi* | [**namespacesControllerUpdate**](docs/NamespacesApi.md#namespacescontrollerupdate) | **PATCH** /namespaces/{id} | Update a namespace
*NamespacesApi* | [**namespacesControllerUpdateCategory**](docs/NamespacesApi.md#namespacescontrollerupdatecategory) | **PATCH** /namespaces/categories/{categoryId} | Rename or re-describe a workspace category
*NotebooksApi* | [**notebookControllerCancel**](docs/NotebooksApi.md#notebookcontrollercancel) | **POST** /notebook/executions/{executionId}/cancel | Stop a running execution
*NotebooksApi* | [**notebookControllerCreateDetectorExecution**](docs/NotebooksApi.md#notebookcontrollercreatedetectorexecution) | **POST** /custom-detectors/{detectorId}/notebook/executions | Run a code detector\&#39;s notebook
*NotebooksApi* | [**notebookControllerCreateExecution**](docs/NotebooksApi.md#notebookcontrollercreateexecution) | **POST** /sources/{sourceId}/notebook/executions | Start a notebook execution
*NotebooksApi* | [**notebookControllerExportPython**](docs/NotebooksApi.md#notebookcontrollerexportpython) | **GET** /sources/{sourceId}/notebook/export | The notebook as an ordinary Python module
*NotebooksApi* | [**notebookControllerGet**](docs/NotebooksApi.md#notebookcontrollerget) | **GET** /sources/{sourceId}/notebook | Read a source\&#39;s notebook
*NotebooksApi* | [**notebookControllerGetExecution**](docs/NotebooksApi.md#notebookcontrollergetexecution) | **GET** /notebook/executions/{executionId} | Poll one execution
*NotebooksApi* | [**notebookControllerListDetectorExecutions**](docs/NotebooksApi.md#notebookcontrollerlistdetectorexecutions) | **GET** /custom-detectors/{detectorId}/notebook/executions | Recent executions of a code detector\&#39;s notebook
*NotebooksApi* | [**notebookControllerListExecutions**](docs/NotebooksApi.md#notebookcontrollerlistexecutions) | **GET** /sources/{sourceId}/notebook/executions | Recent executions for a source
*NotebooksApi* | [**notebookControllerScaffold**](docs/NotebooksApi.md#notebookcontrollerscaffold) | **GET** /notebooks/scaffold | The starter cells and the functions a notebook must define
*NotebooksApi* | [**notebookControllerTemplates**](docs/NotebooksApi.md#notebookcontrollertemplates) | **GET** /notebooks/templates | Worked notebooks an author can start from or borrow cells out of
*NotebooksApi* | [**notebookControllerUpdate**](docs/NotebooksApi.md#notebookcontrollerupdate) | **PUT** /sources/{sourceId}/notebook | Save a notebook
*NotificationsApi* | [**notificationsControllerDeleteNotification**](docs/NotificationsApi.md#notificationscontrollerdeletenotification) | **DELETE** /notifications/{id} | Dismiss a notification
*NotificationsApi* | [**notificationsControllerGetFollow**](docs/NotificationsApi.md#notificationscontrollergetfollow) | **GET** /notifications/follows/{type}/{id} | Whether you hear about something, and why
*NotificationsApi* | [**notificationsControllerGetPreferences**](docs/NotificationsApi.md#notificationscontrollergetpreferences) | **GET** /notifications/preferences | What you are told, and what you follow
*NotificationsApi* | [**notificationsControllerListNotifications**](docs/NotificationsApi.md#notificationscontrollerlistnotifications) | **GET** /notifications | List notifications
*NotificationsApi* | [**notificationsControllerMarkAllRead**](docs/NotificationsApi.md#notificationscontrollermarkallread) | **PATCH** /notifications/mark-all-read | Mark all your notifications as read
*NotificationsApi* | [**notificationsControllerMarkRead**](docs/NotificationsApi.md#notificationscontrollermarkread) | **PATCH** /notifications/{id}/read | Mark a notification as read
*NotificationsApi* | [**notificationsControllerSetFollow**](docs/NotificationsApi.md#notificationscontrollersetfollow) | **PUT** /notifications/follows/{type}/{id} | Follow or mute something
*NotificationsApi* | [**notificationsControllerSetImportant**](docs/NotificationsApi.md#notificationscontrollersetimportant) | **PATCH** /notifications/{id}/important | Set notification importance
*NotificationsApi* | [**notificationsControllerSetPreference**](docs/NotificationsApi.md#notificationscontrollersetpreference) | **PUT** /notifications/preferences/{kind} | Switch a kind of notification on or off for you
*OssieApi* | [**ossieApiControllerConfig**](docs/OssieApi.md#ossieapicontrollerconfig) | **GET** /ossie/config | What this Ossie API supports (beta)
*OssieApi* | [**ossieApiControllerList**](docs/OssieApi.md#ossieapicontrollerlist) | **GET** /ossie/v1/models | One model per Data Product with metrics you may see (beta)
*OssieApi* | [**ossieApiControllerModel**](docs/OssieApi.md#ossieapicontrollermodel) | **GET** /ossie/v1/models/{name} | The published metrics of a Data Product as an Ossie model (beta)
*OssieApi* | [**ossieApiControllerValidate**](docs/OssieApi.md#ossieapicontrollervalidate) | **POST** /ossie/v1/validate | What is wrong with an Ossie model; nothing is stored (beta)
*PlatformApi* | [**platformControllerMe**](docs/PlatformApi.md#platformcontrollerme) | **GET** /platform/me | Whether the caller is an operator (403 when not)
*PlatformApi* | [**platformControllerRemove**](docs/PlatformApi.md#platformcontrollerremove) | **DELETE** /platform/tenants/{tenantId} | Remove a tenant whose organization was deleted
*PlatformApi* | [**platformControllerResume**](docs/PlatformApi.md#platformcontrollerresume) | **POST** /platform/tenants/{tenantId}/resume | Resume a suspended tenant
*PlatformApi* | [**platformControllerSuspend**](docs/PlatformApi.md#platformcontrollersuspend) | **POST** /platform/tenants/{tenantId}/suspend | Suspend a tenant: its people are refused, its data is kept
*PlatformApi* | [**platformControllerTenants**](docs/PlatformApi.md#platformcontrollertenants) | **GET** /platform/tenants | Every tenant, with counts and its admins (read from the identity server)
*RunnersApi* | [**cliRunnerControllerAugmentEdges**](docs/RunnersApi.md#clirunnercontrolleraugmentedges) | **POST** /runners/{runnerId}/augmentations/edges | Link assets and glossary terms, for a running connector
*RunnersApi* | [**cliRunnerControllerAugmentTags**](docs/RunnersApi.md#clirunnercontrolleraugmenttags) | **POST** /runners/{runnerId}/augmentations/tags | Tag assets of other sources, for a running connector
*RunnersApi* | [**cliRunnerControllerBulkDeleteRunners**](docs/RunnersApi.md#clirunnercontrollerbulkdeleterunners) | **POST** /runners/bulk-delete | Delete many scan records at once
*RunnersApi* | [**cliRunnerControllerBulkRerunScans**](docs/RunnersApi.md#clirunnercontrollerbulkrerunscans) | **POST** /runners/bulk-rerun | Start a fresh scan for many runs at once
*RunnersApi* | [**cliRunnerControllerBulkStopRunners**](docs/RunnersApi.md#clirunnercontrollerbulkstoprunners) | **POST** /runners/bulk-stop | Stop many scans at once
*RunnersApi* | [**cliRunnerControllerCreateExternalRunner**](docs/RunnersApi.md#clirunnercontrollercreateexternalrunner) | **POST** /sources/{sourceId}/runners/external | Create runner record for external CLI REST ingestion
*RunnersApi* | [**cliRunnerControllerDeleteRunner**](docs/RunnersApi.md#clirunnercontrollerdeleterunner) | **DELETE** /runners/{runnerId} | Delete runner metadata and cleanup filesystem logs for this runner
*RunnersApi* | [**cliRunnerControllerFinishAugmentation**](docs/RunnersApi.md#clirunnercontrollerfinishaugmentation) | **POST** /runners/{runnerId}/augmentations/finish | Retire what this source stopped asserting
*RunnersApi* | [**cliRunnerControllerGetRunner**](docs/RunnersApi.md#clirunnercontrollergetrunner) | **GET** /runners/{runnerId} | Get runner status and details
*RunnersApi* | [**cliRunnerControllerGetRunnerAssetProgress**](docs/RunnersApi.md#clirunnercontrollergetrunnerassetprogress) | **GET** /runners/{runnerId}/assets/progress | Get runner asset processing progress
*RunnersApi* | [**cliRunnerControllerGetRunnerQueuePosition**](docs/RunnersApi.md#clirunnercontrollergetrunnerqueueposition) | **GET** /runners/{runnerId}/queue-position | Why a queued run has not started yet
*RunnersApi* | [**cliRunnerControllerListRunners**](docs/RunnersApi.md#clirunnercontrollerlistrunners) | **GET** /runners | List all runners
*RunnersApi* | [**cliRunnerControllerListSourceRunners**](docs/RunnersApi.md#clirunnercontrollerlistsourcerunners) | **GET** /sources/{sourceId}/runners | List runners for source
*RunnersApi* | [**cliRunnerControllerQueryAssets**](docs/RunnersApi.md#clirunnercontrollerqueryassets) | **POST** /runners/{runnerId}/assets/query | Read assets of a source in this namespace, for a running connector
*RunnersApi* | [**cliRunnerControllerQueryDetectors**](docs/RunnersApi.md#clirunnercontrollerquerydetectors) | **POST** /runners/{runnerId}/detectors/query | List custom detectors, for a running connector
*RunnersApi* | [**cliRunnerControllerQueryFindings**](docs/RunnersApi.md#clirunnercontrollerqueryfindings) | **POST** /runners/{runnerId}/findings/query | Read findings of this namespace, for a running connector
*RunnersApi* | [**cliRunnerControllerQuerySources**](docs/RunnersApi.md#clirunnercontrollerquerysources) | **POST** /runners/{runnerId}/sources/query | List sources of this namespace, for a running connector
*RunnersApi* | [**cliRunnerControllerRegisterDiscoveredAssets**](docs/RunnersApi.md#clirunnercontrollerregisterdiscoveredassets) | **POST** /runners/{runnerId}/assets/discover | Register discovered asset hashes for a runner
*RunnersApi* | [**cliRunnerControllerSearchRunnerLogs**](docs/RunnersApi.md#clirunnercontrollersearchrunnerlogs) | **POST** /runners/{runnerId}/logs | Search runner logs with server-side filtering, full-text search, and sort
*RunnersApi* | [**cliRunnerControllerStartRunner**](docs/RunnersApi.md#clirunnercontrollerstartrunner) | **POST** /sources/{sourceId}/run | Start CLI runner for source
*RunnersApi* | [**cliRunnerControllerStopRunner**](docs/RunnersApi.md#clirunnercontrollerstoprunner) | **PATCH** /runners/{runnerId}/stop | Stop a running scan or cancel a queued one
*RunnersApi* | [**cliRunnerControllerUpdateRunnerAssetStatuses**](docs/RunnersApi.md#clirunnercontrollerupdaterunnerassetstatuses) | **PATCH** /runners/{runnerId}/assets/status | Update processing status of runner assets
*RunnersApi* | [**cliRunnerControllerUpdateRunnerStatus**](docs/RunnersApi.md#clirunnercontrollerupdaterunnerstatusoperation) | **PATCH** /runners/{runnerId}/status | Update runner status
*RunnersApi* | [**searchRunnersControllerExportRunnerAssets**](docs/RunnersApi.md#searchrunnerscontrollerexportrunnerassets) | **GET** /search/runner-assets/export | Export runner assets as CSV
*RunnersApi* | [**searchRunnersControllerSearchRunnerAssets**](docs/RunnersApi.md#searchrunnerscontrollersearchrunnerassets) | **POST** /search/runner-assets | Search runner assets
*RunnersApi* | [**searchRunnersControllerSearchRunners**](docs/RunnersApi.md#searchrunnerscontrollersearchrunners) | **POST** /search/runners | Search runners
*RunnersApi* | [**searchRunnersControllerSearchRunnersCharts**](docs/RunnersApi.md#searchrunnerscontrollersearchrunnerscharts) | **POST** /search/runners/charts | Runners charts overview
*SQLConnectionsApi* | [**dataConnectionControllerAll**](docs/SQLConnectionsApi.md#dataconnectioncontrollerall) | **GET** /data-connections/all | Everyone’s SQL connections (data.connection.manage)
*SQLConnectionsApi* | [**dataConnectionControllerBlock**](docs/SQLConnectionsApi.md#dataconnectioncontrollerblock) | **POST** /data-connections/{id}/blocks | Close a table or source you govern to this connection
*SQLConnectionsApi* | [**dataConnectionControllerCreate**](docs/SQLConnectionsApi.md#dataconnectioncontrollercreate) | **POST** /data-connections | Create a SQL connection of your own; the password is shown once
*SQLConnectionsApi* | [**dataConnectionControllerEndpoint**](docs/SQLConnectionsApi.md#dataconnectioncontrollerendpoint) | **GET** /data-connections/endpoint | Where tools connect: host, port, database, TLS
*SQLConnectionsApi* | [**dataConnectionControllerExposeAsset**](docs/SQLConnectionsApi.md#dataconnectioncontrollerexposeasset) | **PUT** /assets/{id}/data-connections/exposure | Open or close a table to SQL connections
*SQLConnectionsApi* | [**dataConnectionControllerExposeSource**](docs/SQLConnectionsApi.md#dataconnectioncontrollerexposesource) | **PUT** /sources/{id}/data-connections/exposure | Open or close a source to SQL connections
*SQLConnectionsApi* | [**dataConnectionControllerExposures**](docs/SQLConnectionsApi.md#dataconnectioncontrollerexposures) | **GET** /data-connections/exposures | Sources and tables open to SQL connections
*SQLConnectionsApi* | [**dataConnectionControllerForAsset**](docs/SQLConnectionsApi.md#dataconnectioncontrollerforasset) | **GET** /assets/{id}/data-connections | SQL connections that read, name or are blocked on a table
*SQLConnectionsApi* | [**dataConnectionControllerForSource**](docs/SQLConnectionsApi.md#dataconnectioncontrollerforsource) | **GET** /sources/{id}/data-connections | SQL connections that read, name or are blocked on a source
*SQLConnectionsApi* | [**dataConnectionControllerIssue**](docs/SQLConnectionsApi.md#dataconnectioncontrollerissue) | **POST** /data-connections/issue | Give someone a SQL connection; they reveal its password themselves
*SQLConnectionsApi* | [**dataConnectionControllerMine**](docs/SQLConnectionsApi.md#dataconnectioncontrollermine) | **GET** /data-connections | Your SQL connections
*SQLConnectionsApi* | [**dataConnectionControllerPassword**](docs/SQLConnectionsApi.md#dataconnectioncontrollerpassword) | **POST** /data-connections/{id}/password | Reveal (first time) or replace the password of your own connection
*SQLConnectionsApi* | [**dataConnectionControllerReachable**](docs/SQLConnectionsApi.md#dataconnectioncontrollerreachable) | **GET** /data-connections/reachable | Sources and tables you may put in a connection: readable by you and open to SQL connections
*SQLConnectionsApi* | [**dataConnectionControllerRevoke**](docs/SQLConnectionsApi.md#dataconnectioncontrollerrevoke) | **POST** /data-connections/{id}/revoke | Revoke a SQL connection (its person or a manager)
*SQLConnectionsApi* | [**dataConnectionControllerUnblock**](docs/SQLConnectionsApi.md#dataconnectioncontrollerunblock) | **DELETE** /data-connections/{id}/blocks/{blockId} | Lift a block
*SemanticApi* | [**semanticControllerApproveBinding**](docs/SemanticApi.md#semanticcontrollerapprovebinding) | **POST** /semantic/bindings/{id}/approve | 
*SemanticApi* | [**semanticControllerAssetMeaning**](docs/SemanticApi.md#semanticcontrollerassetmeaning) | **GET** /semantic/assets/{assetId}/meaning | An asset\&#39;s current links, grouped by term; GONE links with history&#x3D;true
*SemanticApi* | [**semanticControllerAssetTermEvidence**](docs/SemanticApi.md#semanticcontrollerassettermevidence) | **GET** /semantic/assets/{assetId}/terms/{termId}/evidence | Why this asset is about this term
*SemanticApi* | [**semanticControllerCaseLinks**](docs/SemanticApi.md#semanticcontrollercaselinks) | **GET** /semantic/cases/{caseId}/links | Terms an incident is about (incident ABOUT links)
*SemanticApi* | [**semanticControllerCoverage**](docs/SemanticApi.md#semanticcontrollercoverage) | **GET** /semantic/coverage | Semantic coverage: the share of open findings that carry a meaning
*SemanticApi* | [**semanticControllerCreateBinding**](docs/SemanticApi.md#semanticcontrollercreatebinding) | **POST** /semantic/bindings | Create a binding (APPROVED for operators unless status DRAFT)
*SemanticApi* | [**semanticControllerDeleteBinding**](docs/SemanticApi.md#semanticcontrollerdeletebinding) | **DELETE** /semantic/bindings/{id} | Delete a DRAFT or DISABLED binding
*SemanticApi* | [**semanticControllerDisableBinding**](docs/SemanticApi.md#semanticcontrollerdisablebinding) | **POST** /semantic/bindings/{id}/disable | 
*SemanticApi* | [**semanticControllerEnableBinding**](docs/SemanticApi.md#semanticcontrollerenablebinding) | **POST** /semantic/bindings/{id}/enable | 
*SemanticApi* | [**semanticControllerFindingMeaning**](docs/SemanticApi.md#semanticcontrollerfindingmeaning) | **GET** /semantic/findings/{findingId}/meaning | What a finding means: bindings evaluated, manual links, broader concepts (C11)
*SemanticApi* | [**semanticControllerGetBinding**](docs/SemanticApi.md#semanticcontrollergetbinding) | **GET** /semantic/bindings/{id} | 
*SemanticApi* | [**semanticControllerInstallPack**](docs/SemanticApi.md#semanticcontrollerinstallpack) | **POST** /semantic/packs/install | Install a pack (dry run by default)
*SemanticApi* | [**semanticControllerLink**](docs/SemanticApi.md#semanticcontrollerlink) | **POST** /semantic/links | Link a finding, asset or case to a term (MANUAL)
*SemanticApi* | [**semanticControllerLinkerJobs**](docs/SemanticApi.md#semanticcontrollerlinkerjobs) | **GET** /semantic/linker/jobs | Recent linker jobs with progress
*SemanticApi* | [**semanticControllerListBindings**](docs/SemanticApi.md#semanticcontrollerlistbindings) | **GET** /semantic/bindings | List bindings
*SemanticApi* | [**semanticControllerListPacks**](docs/SemanticApi.md#semanticcontrollerlistpacks) | **GET** /semantic/packs | Installed packs and the bundled starter packs
*SemanticApi* | [**semanticControllerMapTerm**](docs/SemanticApi.md#semanticcontrollermapterm) | **GET** /semantic/map/terms/{termId} | The map rail for one concept
*SemanticApi* | [**semanticControllerPreview**](docs/SemanticApi.md#semanticcontrollerpreview) | **POST** /semantic/bindings/preview | Preview a binding: counts, samples, the lookup table, warnings
*SemanticApi* | [**semanticControllerRebuild**](docs/SemanticApi.md#semanticcontrollerrebuild) | **POST** /semantic/linker/rebuild | Rebuild every semantic link (backfill over all bindings)
*SemanticApi* | [**semanticControllerRebuildMap**](docs/SemanticApi.md#semanticcontrollerrebuildmap) | **POST** /semantic/map/rebuild | 
*SemanticApi* | [**semanticControllerReconcile**](docs/SemanticApi.md#semanticcontrollerreconcile) | **POST** /semantic/linker/reconcile | Compare a sample of the rollup with a recomputation and repair drift
*SemanticApi* | [**semanticControllerRefreshSuggestions**](docs/SemanticApi.md#semanticcontrollerrefreshsuggestions) | **POST** /semantic/suggestions/refresh | Run the suggestion generators (queued)
*SemanticApi* | [**semanticControllerRetargetBinding**](docs/SemanticApi.md#semanticcontrollerretargetbinding) | **POST** /semantic/bindings/{id}/retarget | Aim a binding at its deprecated concept\&#39;s successor
*SemanticApi* | [**semanticControllerSemanticMap**](docs/SemanticApi.md#semanticcontrollersemanticmap) | **GET** /semantic/map | The semantic map: concepts, relations, co-occurrence, overlay
*SemanticApi* | [**semanticControllerSuggestionSettings**](docs/SemanticApi.md#semanticcontrollersuggestionsettings) | **GET** /semantic/suggestions/settings | 
*SemanticApi* | [**semanticControllerSuggestionStats**](docs/SemanticApi.md#semanticcontrollersuggestionstats) | **GET** /semantic/suggestions/stats | Acceptance rate per generator and score band
*SemanticApi* | [**semanticControllerTermEvidence**](docs/SemanticApi.md#semanticcontrollertermevidence) | **GET** /semantic/terms/{termId}/evidence | Assets linked to a term, by severity then support
*SemanticApi* | [**semanticControllerTermRefs**](docs/SemanticApi.md#semanticcontrollertermrefs) | **GET** /semantic/term-refs | Unknown term references declared by connectors
*SemanticApi* | [**semanticControllerTermSummary**](docs/SemanticApi.md#semanticcontrollertermsummary) | **GET** /semantic/terms/{termId}/summary | Counts by method, source and severity, and a weekly trend
*SemanticApi* | [**semanticControllerTermUsage**](docs/SemanticApi.md#semanticcontrollertermusage) | **GET** /semantic/terms/{termId}/usage | Incidents and watches that use a term
*SemanticApi* | [**semanticControllerUninstallPack**](docs/SemanticApi.md#semanticcontrolleruninstallpack) | **DELETE** /semantic/packs/{key} | Uninstall a pack: untouched items go, edited ones are detached
*SemanticApi* | [**semanticControllerUnlink**](docs/SemanticApi.md#semanticcontrollerunlink) | **DELETE** /semantic/links/{referenceId} | 
*SemanticApi* | [**semanticControllerUpdateBinding**](docs/SemanticApi.md#semanticcontrollerupdatebinding) | **PATCH** /semantic/bindings/{id} | Edit a DRAFT binding
*SemanticApi* | [**semanticControllerUpdateSuggestionSettings**](docs/SemanticApi.md#semanticcontrollerupdatesuggestionsettings) | **PATCH** /semantic/suggestions/settings | 
*SemanticApi* | [**semanticControllerUpgradePack**](docs/SemanticApi.md#semanticcontrollerupgradepack) | **POST** /semantic/packs/{key}/upgrade | 
*SemanticApi* | [**semanticControllerVocabularyList**](docs/SemanticApi.md#semanticcontrollervocabularylist) | **GET** /semantic/vocabulary | The observed vocabulary: detector outputs and metadata fields, with counts and bindings
*SemanticApi* | [**semanticControllerVocabularyRefresh**](docs/SemanticApi.md#semanticcontrollervocabularyrefresh) | **POST** /semantic/vocabulary/refresh | Queue a vocabulary refresh (one source, or all)
*SemanticApi* | [**semanticControllerVocabularyValues**](docs/SemanticApi.md#semanticcontrollervocabularyvalues) | **GET** /semantic/vocabulary/values | Top observed values with counts, for the binding dialog
*SettingsApi* | [**deploymentSettingsControllerGet**](docs/SettingsApi.md#deploymentsettingscontrollerget) | **GET** /runner-limits | Scan limits of this workspace: what is saved in Settings and what the chart or image sets
*SettingsApi* | [**deploymentSettingsControllerUpdate**](docs/SettingsApi.md#deploymentsettingscontrollerupdate) | **PUT** /runner-limits | Set scan limits for this workspace; null hands a limit back to the chart or image. Scans at once can only be held below the installation-wide ceiling
*SitemapApi* | [**sitemapControllerGetEntries**](docs/SitemapApi.md#sitemapcontrollergetentries) | **GET** /sitemap/entries | One chunk of detail-page ids + last-modified dates
*SitemapApi* | [**sitemapControllerGetIndex**](docs/SitemapApi.md#sitemapcontrollergetindex) | **GET** /sitemap | Sitemap index: per-entity chunk counts and last-modified dates
*SourcesApi* | [**cohortControllerPreview**](docs/SourcesApi.md#cohortcontrollerpreview) | **GET** /sources/{id}/cohort-weights | Preview the band split of a source\&#39;s cohorts for its next run
*SourcesApi* | [**searchSourcesControllerSearchSources**](docs/SourcesApi.md#searchsourcescontrollersearchsources) | **POST** /search/sources | Search data sources
*SourcesApi* | [**sourceAssetsControllerBulkIngest**](docs/SourcesApi.md#sourceassetscontrollerbulkingest) | **POST** /sources/{sourceId}/assets/bulk | Bulk ingest assets
*SourcesApi* | [**sourceAssetsControllerFinalizeIngest**](docs/SourcesApi.md#sourceassetscontrollerfinalizeingest) | **POST** /sources/{sourceId}/assets/finalize | Finalize ingest run
*SourcesApi* | [**sourceAssetsControllerListSourceAssets**](docs/SourcesApi.md#sourceassetscontrollerlistsourceassets) | **GET** /sources/{sourceId}/assets | List assets for a source
*SourcesApi* | [**sourceFilesControllerContent**](docs/SourcesApi.md#sourcefilescontrollercontent) | **GET** /sources/{sourceId}/files/{fileId}/content | Stream uploaded source file bytes
*SourcesApi* | [**sourceFilesControllerDelete**](docs/SourcesApi.md#sourcefilescontrollerdelete) | **DELETE** /sources/{sourceId}/files/{fileId} | Delete an uploaded source file
*SourcesApi* | [**sourceFilesControllerList**](docs/SourcesApi.md#sourcefilescontrollerlist) | **GET** /sources/{sourceId}/files | List uploaded files for a source
*SourcesApi* | [**sourceFilesControllerUpload**](docs/SourcesApi.md#sourcefilescontrollerupload) | **POST** /sources/{sourceId}/files | Upload one file to a source
*SourcesApi* | [**sourcesControllerBulkRunSources**](docs/SourcesApi.md#sourcescontrollerbulkrunsources) | **POST** /sources/bulk-run | Start a scan for many data sources at once
*SourcesApi* | [**sourcesControllerBulkUpdateSources**](docs/SourcesApi.md#sourcescontrollerbulkupdatesources) | **POST** /sources/bulk-update | Bulk update data sources
*SourcesApi* | [**sourcesControllerCancelConnectionTest**](docs/SourcesApi.md#sourcescontrollercancelconnectiontest) | **POST** /sources/{id}/test/cancel | Hard-stop a running source connection test
*SourcesApi* | [**sourcesControllerCreateSource**](docs/SourcesApi.md#sourcescontrollercreatesource) | **POST** /sources | Create a new data source
*SourcesApi* | [**sourcesControllerDeleteSource**](docs/SourcesApi.md#sourcescontrollerdeletesource) | **DELETE** /sources/{id} | Delete a data source
*SourcesApi* | [**sourcesControllerGetConnectionTest**](docs/SourcesApi.md#sourcescontrollergetconnectiontest) | **GET** /sources/{id}/test | The result of the last connection test
*SourcesApi* | [**sourcesControllerGetSchedule**](docs/SourcesApi.md#sourcescontrollergetschedule) | **GET** /sources/{id}/schedule | Get source schedule
*SourcesApi* | [**sourcesControllerGetSource**](docs/SourcesApi.md#sourcescontrollergetsource) | **GET** /sources/{id} | Get source by ID
*SourcesApi* | [**sourcesControllerListSources**](docs/SourcesApi.md#sourcescontrollerlistsources) | **GET** /sources | List all data sources
*SourcesApi* | [**sourcesControllerPurgeAssets**](docs/SourcesApi.md#sourcescontrollerpurgeassets) | **DELETE** /sources/{id}/assets | Retire a source\&#39;s assets — all of them, or a named subset
*SourcesApi* | [**sourcesControllerPurgeFindings**](docs/SourcesApi.md#sourcescontrollerpurgefindings) | **DELETE** /sources/{id}/findings | Purge all findings of a data source
*SourcesApi* | [**sourcesControllerStartConnectionTest**](docs/SourcesApi.md#sourcescontrollerstartconnectiontest) | **POST** /sources/{id}/test/async | Start a source connection test without waiting for it
*SourcesApi* | [**sourcesControllerStartRun**](docs/SourcesApi.md#sourcescontrollerstartrun) | **POST** /sources/{id}/runs | Start a new ingestion run
*SourcesApi* | [**sourcesControllerTestConnection**](docs/SourcesApi.md#sourcescontrollertestconnection) | **POST** /sources/{id}/test | Test source connection
*SourcesApi* | [**sourcesControllerUpdateSource**](docs/SourcesApi.md#sourcescontrollerupdatesource) | **PUT** /sources/{id} | Update a data source
*SourcesApi* | [**sourcesControllerUpdateStatus**](docs/SourcesApi.md#sourcescontrollerupdatestatusoperation) | **PATCH** /sources/{id}/status | Update runner status
*StorageApi* | [**storageControllerCancel**](docs/StorageApi.md#storagecontrollercancel) | **POST** /storage/places/{id}/test/cancel | Stop the test of a place
*StorageApi* | [**storageControllerGet**](docs/StorageApi.md#storagecontrollerget) | **GET** /storage/places/{id} | A place files or results are kept in, and its last test
*StorageApi* | [**storageControllerOfSource**](docs/StorageApi.md#storagecontrollerofsource) | **GET** /sources/{id}/storage | What keeps files or results in a source
*StorageApi* | [**storageControllerOptions**](docs/StorageApi.md#storagecontrolleroptions) | **GET** /storage/options | Where the person asking may keep files
*StorageApi* | [**storageControllerSetWorkflowStorage**](docs/StorageApi.md#storagecontrollersetworkflowstorage) | **PUT** /sources/{id}/workflow-storage | Let workflows keep results in a source, or stop it
*StorageApi* | [**storageControllerTest**](docs/StorageApi.md#storagecontrollertest) | **POST** /storage/places | Test a bucket, database or catalog of a source, writing included
*TagsApi* | [**tagsControllerAllowScan**](docs/TagsApi.md#tagscontrollerallowscan) | **POST** /tags/{id}/assignments/allow-scan | Let the value of the scan count again
*TagsApi* | [**tagsControllerList**](docs/TagsApi.md#tagscontrollerlist) | **GET** /tags | All tags
*TagsApi* | [**tagsControllerOn**](docs/TagsApi.md#tagscontrolleron) | **GET** /tags/on | The tags on one place
*TagsApi* | [**tagsControllerRemove**](docs/TagsApi.md#tagscontrollerremove) | **DELETE** /tags/{id}/assignments | Remove a tag
*TagsApi* | [**tagsControllerSet**](docs/TagsApi.md#tagscontrollerset) | **PUT** /tags/{id}/assignments | Set a tag
*ThreadsApi* | [**caseThreadsControllerAddEntry**](docs/ThreadsApi.md#casethreadscontrolleraddentry) | **POST** /threads/{id}/entries | Add a note, statement revision, or status entry to a thread
*ThreadsApi* | [**caseThreadsControllerCreate**](docs/ThreadsApi.md#casethreadscontrollercreate) | **POST** /cases/{caseId}/threads | Create a thread (hypothesis or discussion)
*ThreadsApi* | [**caseThreadsControllerGetEntries**](docs/ThreadsApi.md#casethreadscontrollergetentries) | **GET** /threads/{id}/entries | Paginated thread entry history
*ThreadsApi* | [**caseThreadsControllerLinkSupport**](docs/ThreadsApi.md#casethreadscontrollerlinksupport) | **POST** /threads/{id}/support | Link evidence or finding to a thread
*ThreadsApi* | [**caseThreadsControllerList**](docs/ThreadsApi.md#casethreadscontrollerlist) | **GET** /cases/{caseId}/threads | List threads (hypothesis + discussion) for an incident
*ThreadsApi* | [**caseThreadsControllerRemovalPreview**](docs/ThreadsApi.md#casethreadscontrollerremovalpreview) | **GET** /threads/{id}/removal-preview | What deleting a hypothesis together with its evidence would take out of the incident (writes nothing)
*ThreadsApi* | [**caseThreadsControllerRemove**](docs/ThreadsApi.md#casethreadscontrollerremove) | **DELETE** /threads/{id} | Delete a thread. With evidence&#x3D;remove, the findings and assets linked to a hypothesis leave the incident with it, except what another hypothesis is linked to and what carries a note. Default: they stay in the incident and on the board.
*ThreadsApi* | [**caseThreadsControllerUnlinkSupport**](docs/ThreadsApi.md#casethreadscontrollerunlinksupport) | **DELETE** /threads/{id}/support/{linkId} | Unlink evidence or finding from a thread
*ThreadsApi* | [**caseThreadsControllerUpdate**](docs/ThreadsApi.md#casethreadscontrollerupdate) | **PATCH** /threads/{id} | Update thread title / status / confidence / color
*WebhooksApi* | [**tenantWebhooksControllerCreate**](docs/WebhooksApi.md#tenantwebhookscontrollercreate) | **POST** /tenant/webhooks | Create a webhook; its signing secret is in the answer
*WebhooksApi* | [**tenantWebhooksControllerDeliveries**](docs/WebhooksApi.md#tenantwebhookscontrollerdeliveries) | **GET** /tenant/webhooks/{id}/deliveries | The delivery log of a webhook, newest first: the deliveries of workspaces and event types the caller may see
*WebhooksApi* | [**tenantWebhooksControllerDelivery**](docs/WebhooksApi.md#tenantwebhookscontrollerdelivery) | **GET** /tenant/webhooks/{id}/deliveries/{deliveryId} | One delivery: its body and every try, with what came back
*WebhooksApi* | [**tenantWebhooksControllerGet**](docs/WebhooksApi.md#tenantwebhookscontrollerget) | **GET** /tenant/webhooks/{id} | One webhook
*WebhooksApi* | [**tenantWebhooksControllerList**](docs/WebhooksApi.md#tenantwebhookscontrollerlist) | **GET** /tenant/webhooks | The webhooks the caller can see
*WebhooksApi* | [**tenantWebhooksControllerOptions**](docs/WebhooksApi.md#tenantwebhookscontrolleroptions) | **GET** /tenant/webhooks/options | Event types, and the workspaces and events the caller may send to a webhook
*WebhooksApi* | [**tenantWebhooksControllerPause**](docs/WebhooksApi.md#tenantwebhookscontrollerpause) | **POST** /tenant/webhooks/{id}/pause | Pause a webhook: events are kept for it and sent when it is resumed
*WebhooksApi* | [**tenantWebhooksControllerRemove**](docs/WebhooksApi.md#tenantwebhookscontrollerremove) | **DELETE** /tenant/webhooks/{id} | Delete a webhook; nothing more is sent to it
*WebhooksApi* | [**tenantWebhooksControllerReplay**](docs/WebhooksApi.md#tenantwebhookscontrollerreplay) | **POST** /tenant/webhooks/{id}/replay | Resend, once each, the events not received since a moment (after an outage); only to an active webhook
*WebhooksApi* | [**tenantWebhooksControllerResend**](docs/WebhooksApi.md#tenantwebhookscontrollerresend) | **POST** /tenant/webhooks/{id}/deliveries/{deliveryId}/resend | Send a delivery again, as a new delivery with the same body and webhook-id
*WebhooksApi* | [**tenantWebhooksControllerResume**](docs/WebhooksApi.md#tenantwebhookscontrollerresume) | **POST** /tenant/webhooks/{id}/resume | Resume a paused webhook, or re-enable a disabled one (its failure count starts over)
*WebhooksApi* | [**tenantWebhooksControllerRevealSecret**](docs/WebhooksApi.md#tenantwebhookscontrollerrevealsecret) | **POST** /tenant/webhooks/{id}/secret/reveal | Show the signing secret (recorded in the tenant activity)
*WebhooksApi* | [**tenantWebhooksControllerRotateSecret**](docs/WebhooksApi.md#tenantwebhookscontrollerrotatesecret) | **POST** /tenant/webhooks/{id}/secret/rotate | Replace the signing secret; the old one keeps signing during the grace period
*WebhooksApi* | [**tenantWebhooksControllerTest**](docs/WebhooksApi.md#tenantwebhookscontrollertest) | **POST** /tenant/webhooks/{id}/test | Send an example event, marked \&quot;test\&quot;: true; it is tried once and shows in the delivery log
*WebhooksApi* | [**tenantWebhooksControllerUpdate**](docs/WebhooksApi.md#tenantwebhookscontrollerupdate) | **PATCH** /tenant/webhooks/{id} | Rename a webhook, or change its URL, workspaces or events
*WorkerQueuesApi* | [**workerQueuesControllerOverview**](docs/WorkerQueuesApi.md#workerqueuescontrolleroverview) | **GET** /worker-queues | List background queues with live worker state and backlog
*WorkerQueuesApi* | [**workerQueuesControllerPurgeQueued**](docs/WorkerQueuesApi.md#workerqueuescontrollerpurgequeued) | **POST** /worker-queues/{queue}/purge | Drop a queue’s waiting backlog
*WorkerQueuesApi* | [**workerQueuesControllerSetPaused**](docs/WorkerQueuesApi.md#workerqueuescontrollersetpaused) | **PUT** /worker-queues/{queue}/paused | Pause or resume a background queue
*WorkflowsApi* | [**workflowsControllerAgentAccess**](docs/WorkflowsApi.md#workflowscontrolleragentaccess) | **PUT** /workflows/{id}/agent-access | Let agents connected over MCP change and run your workflow
*WorkflowsApi* | [**workflowsControllerAnnotate**](docs/WorkflowsApi.md#workflowscontrollerannotate) | **PATCH** /workflows/{id}/versions/{revision} | Say what a version was for
*WorkflowsApi* | [**workflowsControllerCancel**](docs/WorkflowsApi.md#workflowscontrollercancel) | **POST** /workflow-runs/{runId}/cancel | Stop a run
*WorkflowsApi* | [**workflowsControllerCreate**](docs/WorkflowsApi.md#workflowscontrollercreate) | **POST** /workflows | Create a workflow
*WorkflowsApi* | [**workflowsControllerGet**](docs/WorkflowsApi.md#workflowscontrollerget) | **GET** /workflows/{id} | One workflow with its code
*WorkflowsApi* | [**workflowsControllerList**](docs/WorkflowsApi.md#workflowscontrollerlist) | **GET** /workflows | Workflows of this workspace
*WorkflowsApi* | [**workflowsControllerListEngines**](docs/WorkflowsApi.md#workflowscontrollerlistengines) | **GET** /workflow-engines | Spark sources you may run workflows on
*WorkflowsApi* | [**workflowsControllerRemove**](docs/WorkflowsApi.md#workflowscontrollerremove) | **DELETE** /workflows/{id} | Delete your workflow and its results
*WorkflowsApi* | [**workflowsControllerRestore**](docs/WorkflowsApi.md#workflowscontrollerrestore) | **POST** /workflows/{id}/versions/{revision}/restore | Put back an earlier version, as a new one
*WorkflowsApi* | [**workflowsControllerRun**](docs/WorkflowsApi.md#workflowscontrollerrun) | **GET** /workflow-runs/{runId} | One run
*WorkflowsApi* | [**workflowsControllerRuns**](docs/WorkflowsApi.md#workflowscontrollerruns) | **GET** /workflows/{id}/runs | Runs of a workflow, newest first
*WorkflowsApi* | [**workflowsControllerSaveScanSettings**](docs/WorkflowsApi.md#workflowscontrollersavescansettings) | **PUT** /workflows/{id}/scan | Choose the detectors that read the results of your workflow
*WorkflowsApi* | [**workflowsControllerScanResults**](docs/WorkflowsApi.md#workflowscontrollerscanresults) | **POST** /workflows/{id}/scan | Scan the published results of your workflow again
*WorkflowsApi* | [**workflowsControllerScanSettings**](docs/WorkflowsApi.md#workflowscontrollerscansettings) | **GET** /workflows/{id}/scan | How the results of a workflow are scanned
*WorkflowsApi* | [**workflowsControllerStart**](docs/WorkflowsApi.md#workflowscontrollerstart) | **POST** /workflows/{id}/runs | Run your workflow, test it, or run one cell
*WorkflowsApi* | [**workflowsControllerState**](docs/WorkflowsApi.md#workflowscontrollerstate) | **GET** /workflows/{id}/state | Its latest version and run, for an open page
*WorkflowsApi* | [**workflowsControllerTakeOver**](docs/WorkflowsApi.md#workflowscontrollertakeover) | **POST** /workflows/{id}/take-over | Become the owner of a workflow
*WorkflowsApi* | [**workflowsControllerUpdate**](docs/WorkflowsApi.md#workflowscontrollerupdate) | **PATCH** /workflows/{id} | Change your workflow
*WorkflowsApi* | [**workflowsControllerVersion**](docs/WorkflowsApi.md#workflowscontrollerversion) | **GET** /workflows/{id}/versions/{revision} | One version, with the one before it
*WorkflowsApi* | [**workflowsControllerVersions**](docs/WorkflowsApi.md#workflowscontrollerversions) | **GET** /workflows/{id}/versions | Every saved version, newest first


### Models

- [AccessRequestDeciderDto](docs/AccessRequestDeciderDto.md)
- [AccessRequestDto](docs/AccessRequestDto.md)
- [AccessRequestGroupDto](docs/AccessRequestGroupDto.md)
- [AccessRequestOptionsDto](docs/AccessRequestOptionsDto.md)
- [AccessRequestTargetDto](docs/AccessRequestTargetDto.md)
- [AddCaseFindingFiltersDto](docs/AddCaseFindingFiltersDto.md)
- [AddCaseHypothesisRuleDto](docs/AddCaseHypothesisRuleDto.md)
- [AddCaseSubjectsDto](docs/AddCaseSubjectsDto.md)
- [AddEvidenceDto](docs/AddEvidenceDto.md)
- [AddExclusionDto](docs/AddExclusionDto.md)
- [AddFindingDto](docs/AddFindingDto.md)
- [AddOutputPortDto](docs/AddOutputPortDto.md)
- [AddThreadEntryDto](docs/AddThreadEntryDto.md)
- [AgentActionGroupDto](docs/AgentActionGroupDto.md)
- [AgentDetailDto](docs/AgentDetailDto.md)
- [AgentDto](docs/AgentDto.md)
- [AgentOwnerDto](docs/AgentOwnerDto.md)
- [AgentReviewItemDto](docs/AgentReviewItemDto.md)
- [AgentTemplateDto](docs/AgentTemplateDto.md)
- [AgentTemplatesResponseDto](docs/AgentTemplatesResponseDto.md)
- [AgentTriggerEventDto](docs/AgentTriggerEventDto.md)
- [AgentUsageByAgentDto](docs/AgentUsageByAgentDto.md)
- [AgentUsageByDayDto](docs/AgentUsageByDayDto.md)
- [AgentUsageRecordDto](docs/AgentUsageRecordDto.md)
- [AgentUsageResponseDto](docs/AgentUsageResponseDto.md)
- [AiCompleteRequestDto](docs/AiCompleteRequestDto.md)
- [AiCompleteResponseDto](docs/AiCompleteResponseDto.md)
- [AiMessageDto](docs/AiMessageDto.md)
- [AiProviderConfigResponseDto](docs/AiProviderConfigResponseDto.md)
- [AiProviderConfigTestResultDto](docs/AiProviderConfigTestResultDto.md)
- [AppliedBoardOpDto](docs/AppliedBoardOpDto.md)
- [ApplyBoardOpsDto](docs/ApplyBoardOpsDto.md)
- [ApplyBoardOpsResponseDto](docs/ApplyBoardOpsResponseDto.md)
- [ApplyMetricsProposalDto](docs/ApplyMetricsProposalDto.md)
- [ApproveAccessRequestDto](docs/ApproveAccessRequestDto.md)
- [AssetChunkDto](docs/AssetChunkDto.md)
- [AssetColumnDto](docs/AssetColumnDto.md)
- [AssetColumnsDto](docs/AssetColumnsDto.md)
- [AssetFindingDetectorCountDto](docs/AssetFindingDetectorCountDto.md)
- [AssetFindingSeverityCountDto](docs/AssetFindingSeverityCountDto.md)
- [AssetFindingStatusCountDto](docs/AssetFindingStatusCountDto.md)
- [AssetFindingSummaryDto](docs/AssetFindingSummaryDto.md)
- [AssetFindingSummaryListResponseDto](docs/AssetFindingSummaryListResponseDto.md)
- [AssetFindingTypeCountDto](docs/AssetFindingTypeCountDto.md)
- [AssetGovernanceDto](docs/AssetGovernanceDto.md)
- [AssetListItemDto](docs/AssetListItemDto.md)
- [AssetListResponseDto](docs/AssetListResponseDto.md)
- [AssetMediaChunkDto](docs/AssetMediaChunkDto.md)
- [AssetPairFieldDto](docs/AssetPairFieldDto.md)
- [AssetPairLineageDto](docs/AssetPairLineageDto.md)
- [AssetPairMemberDto](docs/AssetPairMemberDto.md)
- [AssetPairResponseDto](docs/AssetPairResponseDto.md)
- [AssetPairSharedValueDto](docs/AssetPairSharedValueDto.md)
- [AssetQualityDto](docs/AssetQualityDto.md)
- [AssetResponseDto](docs/AssetResponseDto.md)
- [AssetRowRuleDto](docs/AssetRowRuleDto.md)
- [AssetRowsDto](docs/AssetRowsDto.md)
- [AssetSchemaOptionDto](docs/AssetSchemaOptionDto.md)
- [AssetSeverityCountsItemDto](docs/AssetSeverityCountsItemDto.md)
- [AssetSeverityCountsRequestDto](docs/AssetSeverityCountsRequestDto.md)
- [AssetSeverityCountsResponseDto](docs/AssetSeverityCountsResponseDto.md)
- [AssetSimilarityDto](docs/AssetSimilarityDto.md)
- [AssetType](docs/AssetType.md)
- [AssetUsageDto](docs/AssetUsageDto.md)
- [AssetsOverviewDataProductsDto](docs/AssetsOverviewDataProductsDto.md)
- [AssetsOverviewDto](docs/AssetsOverviewDto.md)
- [AssetsOverviewGovernanceDto](docs/AssetsOverviewGovernanceDto.md)
- [AssetsOverviewRawDto](docs/AssetsOverviewRawDto.md)
- [AssignGovernanceRoleDto](docs/AssignGovernanceRoleDto.md)
- [AssistantChatDto](docs/AssistantChatDto.md)
- [AssistantControllerRespondRequest](docs/AssistantControllerRespondRequest.md)
- [AssistantControllerRespondRequestMessagesInner](docs/AssistantControllerRespondRequestMessagesInner.md)
- [AttachFindingsDto](docs/AttachFindingsDto.md)
- [AttachFindingsResponseDto](docs/AttachFindingsResponseDto.md)
- [AuditChangeDto](docs/AuditChangeDto.md)
- [AuditEventDto](docs/AuditEventDto.md)
- [AuditEventsResponseDto](docs/AuditEventsResponseDto.md)
- [BlockDataConnectionDto](docs/BlockDataConnectionDto.md)
- [BlockDataProductInputDto](docs/BlockDataProductInputDto.md)
- [BoardAffectedLineDto](docs/BoardAffectedLineDto.md)
- [BoardEndpointDto](docs/BoardEndpointDto.md)
- [BoardItemDto](docs/BoardItemDto.md)
- [BoardLinkCertainty](docs/BoardLinkCertainty.md)
- [BoardLinkDto](docs/BoardLinkDto.md)
- [BoardNeighboursDto](docs/BoardNeighboursDto.md)
- [BoardSupportDto](docs/BoardSupportDto.md)
- [BoardThreadSummaryDto](docs/BoardThreadSummaryDto.md)
- [BoardThumbnailStateDto](docs/BoardThumbnailStateDto.md)
- [BoardTraceDirection](docs/BoardTraceDirection.md)
- [BoardTraceEdgeDto](docs/BoardTraceEdgeDto.md)
- [BoardTraceKind](docs/BoardTraceKind.md)
- [BoardTraceNodeDto](docs/BoardTraceNodeDto.md)
- [BoardTraceRequestDto](docs/BoardTraceRequestDto.md)
- [BoardTraceResponseDto](docs/BoardTraceResponseDto.md)
- [BoardTraceSide](docs/BoardTraceSide.md)
- [BoilerplateClusterDto](docs/BoilerplateClusterDto.md)
- [BreakingSchemaChangeDto](docs/BreakingSchemaChangeDto.md)
- [BrokenLinkDto](docs/BrokenLinkDto.md)
- [BrokenMetricDto](docs/BrokenMetricDto.md)
- [BulkDeleteRunnersDto](docs/BulkDeleteRunnersDto.md)
- [BulkDeleteRunnersResponseDto](docs/BulkDeleteRunnersResponseDto.md)
- [BulkIngestAssetsDto](docs/BulkIngestAssetsDto.md)
- [BulkIngestEdgesDto](docs/BulkIngestEdgesDto.md)
- [BulkIngestEdgesResponseDto](docs/BulkIngestEdgesResponseDto.md)
- [BulkRerunScansDto](docs/BulkRerunScansDto.md)
- [BulkRerunScansResponseDto](docs/BulkRerunScansResponseDto.md)
- [BulkRunSourcesDto](docs/BulkRunSourcesDto.md)
- [BulkRunSourcesResponseDto](docs/BulkRunSourcesResponseDto.md)
- [BulkRunSourcesSkippedDto](docs/BulkRunSourcesSkippedDto.md)
- [BulkRunnersSkippedDto](docs/BulkRunnersSkippedDto.md)
- [BulkStopRunnersDto](docs/BulkStopRunnersDto.md)
- [BulkStopRunnersResponseDto](docs/BulkStopRunnersResponseDto.md)
- [BulkUpdateFindingsDto](docs/BulkUpdateFindingsDto.md)
- [BulkUpdateFindingsResponseDto](docs/BulkUpdateFindingsResponseDto.md)
- [BulkUpdateGlossaryFiltersDto](docs/BulkUpdateGlossaryFiltersDto.md)
- [BulkUpdateGlossaryTermsDto](docs/BulkUpdateGlossaryTermsDto.md)
- [BulkUpdateGlossaryTermsResponseDto](docs/BulkUpdateGlossaryTermsResponseDto.md)
- [BulkUpdateSourcesDto](docs/BulkUpdateSourcesDto.md)
- [BulkUpdateSourcesResponseDto](docs/BulkUpdateSourcesResponseDto.md)
- [BulkUpdateSourcesSamplingDto](docs/BulkUpdateSourcesSamplingDto.md)
- [BulkUpdateSourcesScheduleDto](docs/BulkUpdateSourcesScheduleDto.md)
- [CaseActionRequestDto](docs/CaseActionRequestDto.md)
- [CaseActionResponseDto](docs/CaseActionResponseDto.md)
- [CaseActivityDto](docs/CaseActivityDto.md)
- [CaseBoardItemKind](docs/CaseBoardItemKind.md)
- [CaseBoardMetaDto](docs/CaseBoardMetaDto.md)
- [CaseBoardResponseDto](docs/CaseBoardResponseDto.md)
- [CaseBoardSnapshotDto](docs/CaseBoardSnapshotDto.md)
- [CaseBoardSnapshotSummaryDto](docs/CaseBoardSnapshotSummaryDto.md)
- [CaseCleanupItemDto](docs/CaseCleanupItemDto.md)
- [CaseCleanupPreviewDto](docs/CaseCleanupPreviewDto.md)
- [CaseCleanupResultDto](docs/CaseCleanupResultDto.md)
- [CaseCleanupRulesDto](docs/CaseCleanupRulesDto.md)
- [CaseDependentDto](docs/CaseDependentDto.md)
- [CaseEventDto](docs/CaseEventDto.md)
- [CaseEvidenceDto](docs/CaseEvidenceDto.md)
- [CaseFindingDto](docs/CaseFindingDto.md)
- [CaseFindingFilterDto](docs/CaseFindingFilterDto.md)
- [CaseFindingFilterOptionsDto](docs/CaseFindingFilterOptionsDto.md)
- [CaseFindingFilterRuleDto](docs/CaseFindingFilterRuleDto.md)
- [CaseFindingFiltersChangeResponseDto](docs/CaseFindingFiltersChangeResponseDto.md)
- [CaseFindingFiltersPreviewDto](docs/CaseFindingFiltersPreviewDto.md)
- [CaseFindingTypeOptionDto](docs/CaseFindingTypeOptionDto.md)
- [CaseHypothesisRuleDto](docs/CaseHypothesisRuleDto.md)
- [CaseHypothesisRuleRemovalResponseDto](docs/CaseHypothesisRuleRemovalResponseDto.md)
- [CaseHypothesisRulesChangeResponseDto](docs/CaseHypothesisRulesChangeResponseDto.md)
- [CaseLeadDto](docs/CaseLeadDto.md)
- [CaseLinkedInquiryDto](docs/CaseLinkedInquiryDto.md)
- [CaseListResponseDto](docs/CaseListResponseDto.md)
- [CaseResponseDto](docs/CaseResponseDto.md)
- [CaseSignalDto](docs/CaseSignalDto.md)
- [CaseSubjectDto](docs/CaseSubjectDto.md)
- [CaseSubjectRefDto](docs/CaseSubjectRefDto.md)
- [CaseThreadKind](docs/CaseThreadKind.md)
- [CaseThumbnailDto](docs/CaseThumbnailDto.md)
- [CaseTimelineResponseDto](docs/CaseTimelineResponseDto.md)
- [CaseworkCaseDto](docs/CaseworkCaseDto.md)
- [CaseworkCaseStatusBreakdownDto](docs/CaseworkCaseStatusBreakdownDto.md)
- [CaseworkCasesDto](docs/CaseworkCasesDto.md)
- [CaseworkInquiriesDto](docs/CaseworkInquiriesDto.md)
- [CaseworkInquiryDto](docs/CaseworkInquiryDto.md)
- [CaseworkInquiryStatusBreakdownDto](docs/CaseworkInquiryStatusBreakdownDto.md)
- [CaseworkLeadsDto](docs/CaseworkLeadsDto.md)
- [CaseworkSummaryDto](docs/CaseworkSummaryDto.md)
- [CertificationGateCheckDto](docs/CertificationGateCheckDto.md)
- [CertificationGateDto](docs/CertificationGateDto.md)
- [CheckedGroupDto](docs/CheckedGroupDto.md)
- [CheckedLinkDto](docs/CheckedLinkDto.md)
- [CheckedMetricDto](docs/CheckedMetricDto.md)
- [CheckedMetricDtoValue](docs/CheckedMetricDtoValue.md)
- [CheckedTableDto](docs/CheckedTableDto.md)
- [ClaimDataProductDto](docs/ClaimDataProductDto.md)
- [ClearCaseEscalationsDto](docs/ClearCaseEscalationsDto.md)
- [ClearCaseEscalationsResponseDto](docs/ClearCaseEscalationsResponseDto.md)
- [CliRunnerControllerUpdateRunnerStatusRequest](docs/CliRunnerControllerUpdateRunnerStatusRequest.md)
- [CloseCaseDto](docs/CloseCaseDto.md)
- [CloseCaseResponseDto](docs/CloseCaseResponseDto.md)
- [CohortRunYieldDto](docs/CohortRunYieldDto.md)
- [CohortWeightsPreviewDto](docs/CohortWeightsPreviewDto.md)
- [ColumnAccessDto](docs/ColumnAccessDto.md)
- [ColumnFindingGroupDto](docs/ColumnFindingGroupDto.md)
- [ColumnLineageDto](docs/ColumnLineageDto.md)
- [ColumnLineageResponseDto](docs/ColumnLineageResponseDto.md)
- [ColumnLineageStepDto](docs/ColumnLineageStepDto.md)
- [ColumnTermDto](docs/ColumnTermDto.md)
- [ConnectionTestStatusDto](docs/ConnectionTestStatusDto.md)
- [ConsumingDataProductUseDto](docs/ConsumingDataProductUseDto.md)
- [ContractAppliedDto](docs/ContractAppliedDto.md)
- [ContractImportResultDto](docs/ContractImportResultDto.md)
- [ContractSkippedDto](docs/ContractSkippedDto.md)
- [CorrelationConfigResponseDto](docs/CorrelationConfigResponseDto.md)
- [CorrelationGraphResponseDto](docs/CorrelationGraphResponseDto.md)
- [CorrelationLabelWeightDto](docs/CorrelationLabelWeightDto.md)
- [CorrelationRecomputeNoteDto](docs/CorrelationRecomputeNoteDto.md)
- [CorrelationStatusResponseDto](docs/CorrelationStatusResponseDto.md)
- [CreateAccessRequestDto](docs/CreateAccessRequestDto.md)
- [CreateAgentDto](docs/CreateAgentDto.md)
- [CreateAiProviderConfigDto](docs/CreateAiProviderConfigDto.md)
- [CreateCaseDto](docs/CreateCaseDto.md)
- [CreateCaseEventDto](docs/CreateCaseEventDto.md)
- [CreateCustomDetectorDto](docs/CreateCustomDetectorDto.md)
- [CreateDataConnectionDto](docs/CreateDataConnectionDto.md)
- [CreateDataProductAccessRequestDto](docs/CreateDataProductAccessRequestDto.md)
- [CreateDataProductDomainDto](docs/CreateDataProductDomainDto.md)
- [CreateDataProductDto](docs/CreateDataProductDto.md)
- [CreateDataProductGrantDto](docs/CreateDataProductGrantDto.md)
- [CreateDetectorNotebookExecutionDto](docs/CreateDetectorNotebookExecutionDto.md)
- [CreateExternalRunnerDto](docs/CreateExternalRunnerDto.md)
- [CreateFindingDto](docs/CreateFindingDto.md)
- [CreateGlossaryPropertyDto](docs/CreateGlossaryPropertyDto.md)
- [CreateGlossaryRelationDto](docs/CreateGlossaryRelationDto.md)
- [CreateGrantDto](docs/CreateGrantDto.md)
- [CreateInquiryDto](docs/CreateInquiryDto.md)
- [CreateManualEdgeDto](docs/CreateManualEdgeDto.md)
- [CreateNotebookExecutionDto](docs/CreateNotebookExecutionDto.md)
- [CreateQueryRunDto](docs/CreateQueryRunDto.md)
- [CreateSourceDto](docs/CreateSourceDto.md)
- [CreateTenantMcpTokenDto](docs/CreateTenantMcpTokenDto.md)
- [CreateTenantWebhookDto](docs/CreateTenantWebhookDto.md)
- [CreateThreadDto](docs/CreateThreadDto.md)
- [CreateWorkflowDto](docs/CreateWorkflowDto.md)
- [CustomDetectorExampleDto](docs/CustomDetectorExampleDto.md)
- [CustomDetectorFileDto](docs/CustomDetectorFileDto.md)
- [CustomDetectorResponseDto](docs/CustomDetectorResponseDto.md)
- [CustomDetectorResponseDtoSourcesUsingInner](docs/CustomDetectorResponseDtoSourcesUsingInner.md)
- [CustomDetectorTrainingRunDto](docs/CustomDetectorTrainingRunDto.md)
- [DashboardFailingAssetDto](docs/DashboardFailingAssetDto.md)
- [DashboardIncompleteAssetDto](docs/DashboardIncompleteAssetDto.md)
- [DashboardQualityDto](docs/DashboardQualityDto.md)
- [DashboardTotalsDto](docs/DashboardTotalsDto.md)
- [DataConnectionBlockDto](docs/DataConnectionBlockDto.md)
- [DataConnectionDto](docs/DataConnectionDto.md)
- [DataConnectionEndpointDto](docs/DataConnectionEndpointDto.md)
- [DataConnectionExposureDto](docs/DataConnectionExposureDto.md)
- [DataConnectionExposureItemDto](docs/DataConnectionExposureItemDto.md)
- [DataConnectionExposureOverrideDto](docs/DataConnectionExposureOverrideDto.md)
- [DataConnectionListDto](docs/DataConnectionListDto.md)
- [DataConnectionReachableSourceDto](docs/DataConnectionReachableSourceDto.md)
- [DataConnectionReachableTableDto](docs/DataConnectionReachableTableDto.md)
- [DataConnectionReadsDto](docs/DataConnectionReadsDto.md)
- [DataConnectionScopeItemDto](docs/DataConnectionScopeItemDto.md)
- [DataConnectionSecretDto](docs/DataConnectionSecretDto.md)
- [DataProductAccessRequestDto](docs/DataProductAccessRequestDto.md)
- [DataProductActorDto](docs/DataProductActorDto.md)
- [DataProductAgentReadDto](docs/DataProductAgentReadDto.md)
- [DataProductAudienceInputDto](docs/DataProductAudienceInputDto.md)
- [DataProductCertificationDto](docs/DataProductCertificationDto.md)
- [DataProductColumnDto](docs/DataProductColumnDto.md)
- [DataProductConnectionUseDto](docs/DataProductConnectionUseDto.md)
- [DataProductConsentChangeDto](docs/DataProductConsentChangeDto.md)
- [DataProductConsentColumnDto](docs/DataProductConsentColumnDto.md)
- [DataProductConsentReaderGroupDto](docs/DataProductConsentReaderGroupDto.md)
- [DataProductConsentRequestDto](docs/DataProductConsentRequestDto.md)
- [DataProductConsentUsageDto](docs/DataProductConsentUsageDto.md)
- [DataProductConsumersDto](docs/DataProductConsumersDto.md)
- [DataProductContextDto](docs/DataProductContextDto.md)
- [DataProductDownstreamDto](docs/DataProductDownstreamDto.md)
- [DataProductDto](docs/DataProductDto.md)
- [DataProductExistingOptionDto](docs/DataProductExistingOptionDto.md)
- [DataProductGlossaryTermDto](docs/DataProductGlossaryTermDto.md)
- [DataProductGrantDto](docs/DataProductGrantDto.md)
- [DataProductGroupDto](docs/DataProductGroupDto.md)
- [DataProductHealthCauseDto](docs/DataProductHealthCauseDto.md)
- [DataProductHealthSummaryDto](docs/DataProductHealthSummaryDto.md)
- [DataProductInputConsentDto](docs/DataProductInputConsentDto.md)
- [DataProductInputOptionDto](docs/DataProductInputOptionDto.md)
- [DataProductInputPortDto](docs/DataProductInputPortDto.md)
- [DataProductInputSuggestionDto](docs/DataProductInputSuggestionDto.md)
- [DataProductInputSuggestionReasonDto](docs/DataProductInputSuggestionReasonDto.md)
- [DataProductInputSuggestionsDto](docs/DataProductInputSuggestionsDto.md)
- [DataProductOptionsDto](docs/DataProductOptionsDto.md)
- [DataProductOutputPortDto](docs/DataProductOutputPortDto.md)
- [DataProductPendingDecisionsDto](docs/DataProductPendingDecisionsDto.md)
- [DataProductProposalDto](docs/DataProductProposalDto.md)
- [DataProductReplacementDto](docs/DataProductReplacementDto.md)
- [DataProductSlaMetadataDto](docs/DataProductSlaMetadataDto.md)
- [DataProductSummaryDto](docs/DataProductSummaryDto.md)
- [DataProductSunsetDto](docs/DataProductSunsetDto.md)
- [DataProductUpstreamColumnDto](docs/DataProductUpstreamColumnDto.md)
- [DataProductUsageDto](docs/DataProductUsageDto.md)
- [DataProductVersionColumnDto](docs/DataProductVersionColumnDto.md)
- [DataProductVersionDto](docs/DataProductVersionDto.md)
- [DataProductVersionInputDto](docs/DataProductVersionInputDto.md)
- [DataProductVersionPortDto](docs/DataProductVersionPortDto.md)
- [DataQuerySettingsDto](docs/DataQuerySettingsDto.md)
- [DecideDataProductAccessRequestDto](docs/DecideDataProductAccessRequestDto.md)
- [DecideInputConsentDto](docs/DecideInputConsentDto.md)
- [DeleteGlossaryTermResponseDto](docs/DeleteGlossaryTermResponseDto.md)
- [DeleteRunnerResponseDto](docs/DeleteRunnerResponseDto.md)
- [DenyAccessRequestDto](docs/DenyAccessRequestDto.md)
- [DeprecateGlossaryTermDto](docs/DeprecateGlossaryTermDto.md)
- [DetectorColumnClassification](docs/DetectorColumnClassification.md)
- [DiscoveryRecentRunDto](docs/DiscoveryRecentRunDto.md)
- [DiscoveryRunSourceDto](docs/DiscoveryRunSourceDto.md)
- [DisplaySettingsDto](docs/DisplaySettingsDto.md)
- [EdgeClass](docs/EdgeClass.md)
- [EdgeDetailDto](docs/EdgeDetailDto.md)
- [EmbeddingAiProviderOptionDto](docs/EmbeddingAiProviderOptionDto.md)
- [EmbeddingCollectionMediaDto](docs/EmbeddingCollectionMediaDto.md)
- [EmbeddingCollectionPlanDto](docs/EmbeddingCollectionPlanDto.md)
- [EmbeddingLocalModelDownloadDto](docs/EmbeddingLocalModelDownloadDto.md)
- [EmbeddingLocalModelDto](docs/EmbeddingLocalModelDto.md)
- [EmbeddingProviderHealthDto](docs/EmbeddingProviderHealthDto.md)
- [EmbeddingRebuildResponseDto](docs/EmbeddingRebuildResponseDto.md)
- [EmbeddingRecalibrateResponseDto](docs/EmbeddingRecalibrateResponseDto.md)
- [EmbeddingReindexResponseDto](docs/EmbeddingReindexResponseDto.md)
- [EmbeddingSettingValueDto](docs/EmbeddingSettingValueDto.md)
- [EmbeddingSettingsResponseDto](docs/EmbeddingSettingsResponseDto.md)
- [EmbeddingSpaceStatsDto](docs/EmbeddingSpaceStatsDto.md)
- [EmbeddingStatsDto](docs/EmbeddingStatsDto.md)
- [EmbeddingStatusResponseDto](docs/EmbeddingStatusResponseDto.md)
- [EngineConnectionDto](docs/EngineConnectionDto.md)
- [EvidenceEntityDto](docs/EvidenceEntityDto.md)
- [EvidenceStance](docs/EvidenceStance.md)
- [ExclusionRuleDto](docs/ExclusionRuleDto.md)
- [ExpandGraphDto](docs/ExpandGraphDto.md)
- [ExploreAssetColumnsDto](docs/ExploreAssetColumnsDto.md)
- [ExploreAssetRefDto](docs/ExploreAssetRefDto.md)
- [ExploreColumnDto](docs/ExploreColumnDto.md)
- [ExploreColumnEdgeDto](docs/ExploreColumnEdgeDto.md)
- [ExploreColumnsRequestDto](docs/ExploreColumnsRequestDto.md)
- [ExploreColumnsResponseDto](docs/ExploreColumnsResponseDto.md)
- [ExploreDuplicatesFilterDto](docs/ExploreDuplicatesFilterDto.md)
- [ExploreEdgeDto](docs/ExploreEdgeDto.md)
- [ExploreFieldMappingDto](docs/ExploreFieldMappingDto.md)
- [ExploreFindHitDto](docs/ExploreFindHitDto.md)
- [ExploreFindRequestDto](docs/ExploreFindRequestDto.md)
- [ExploreFindResponseDto](docs/ExploreFindResponseDto.md)
- [ExploreGroupStarterDto](docs/ExploreGroupStarterDto.md)
- [ExploreKind](docs/ExploreKind.md)
- [ExploreLineageStarterDto](docs/ExploreLineageStarterDto.md)
- [ExploreLinkStarterDto](docs/ExploreLinkStarterDto.md)
- [ExploreMarkDto](docs/ExploreMarkDto.md)
- [ExploreNeighbourhoodRequestDto](docs/ExploreNeighbourhoodRequestDto.md)
- [ExploreNeighbourhoodResponseDto](docs/ExploreNeighbourhoodResponseDto.md)
- [ExploreNodeDto](docs/ExploreNodeDto.md)
- [ExploreOverlayDuplicateDto](docs/ExploreOverlayDuplicateDto.md)
- [ExploreOverlayMarkDto](docs/ExploreOverlayMarkDto.md)
- [ExploreOverlayRequestDto](docs/ExploreOverlayRequestDto.md)
- [ExploreOverlayResponseDto](docs/ExploreOverlayResponseDto.md)
- [ExploreOverlayTermDto](docs/ExploreOverlayTermDto.md)
- [ExploreOverviewCountsDto](docs/ExploreOverviewCountsDto.md)
- [ExploreOverviewEdgeDto](docs/ExploreOverviewEdgeDto.md)
- [ExploreOverviewNodeDto](docs/ExploreOverviewNodeDto.md)
- [ExploreOverviewRequestDto](docs/ExploreOverviewRequestDto.md)
- [ExploreOverviewResponseDto](docs/ExploreOverviewResponseDto.md)
- [ExploreOverviewStepDto](docs/ExploreOverviewStepDto.md)
- [ExplorePositionDto](docs/ExplorePositionDto.md)
- [ExploreStartersResponseDto](docs/ExploreStartersResponseDto.md)
- [ExploreTermDto](docs/ExploreTermDto.md)
- [ExploreViewDto](docs/ExploreViewDto.md)
- [ExternalPortSpecDto](docs/ExternalPortSpecDto.md)
- [ExternalPortUpstreamDto](docs/ExternalPortUpstreamDto.md)
- [ExternalPortViewDto](docs/ExternalPortViewDto.md)
- [ExternalTargetColumnDto](docs/ExternalTargetColumnDto.md)
- [ExternalTargetDto](docs/ExternalTargetDto.md)
- [FieldMappingDto](docs/FieldMappingDto.md)
- [FinalizeIngestRunDto](docs/FinalizeIngestRunDto.md)
- [FindingBulkOperationDto](docs/FindingBulkOperationDto.md)
- [FindingEvidenceAnalysisDto](docs/FindingEvidenceAnalysisDto.md)
- [FindingHistoryEntryDto](docs/FindingHistoryEntryDto.md)
- [FindingLocationDto](docs/FindingLocationDto.md)
- [FindingRankReasonDto](docs/FindingRankReasonDto.md)
- [FindingResponseDto](docs/FindingResponseDto.md)
- [FindingSearchRankingDto](docs/FindingSearchRankingDto.md)
- [FindingsBySeverityDto](docs/FindingsBySeverityDto.md)
- [FindingsChartsTimelineBucketDto](docs/FindingsChartsTimelineBucketDto.md)
- [FindingsChartsTopAssetDto](docs/FindingsChartsTopAssetDto.md)
- [FindingsChartsTotalsDto](docs/FindingsChartsTotalsDto.md)
- [FindingsDiscoveryActivityDto](docs/FindingsDiscoveryActivityDto.md)
- [FindingsDiscoveryRefreshResponseDto](docs/FindingsDiscoveryRefreshResponseDto.md)
- [FindingsDiscoveryResponseDto](docs/FindingsDiscoveryResponseDto.md)
- [FindingsDiscoverySeverityBreakdownDto](docs/FindingsDiscoverySeverityBreakdownDto.md)
- [FindingsDiscoveryStatsDto](docs/FindingsDiscoveryStatsDto.md)
- [FindingsDiscoveryStatusBreakdownDto](docs/FindingsDiscoveryStatusBreakdownDto.md)
- [FindingsDiscoveryStatusMixDto](docs/FindingsDiscoveryStatusMixDto.md)
- [FindingsDiscoveryTopAssetDto](docs/FindingsDiscoveryTopAssetDto.md)
- [FindingsDiscoveryTotalsDto](docs/FindingsDiscoveryTotalsDto.md)
- [FindingsRankingDto](docs/FindingsRankingDto.md)
- [FollowLevel](docs/FollowLevel.md)
- [FollowableType](docs/FollowableType.md)
- [GenerateCaseLeadsResponseDto](docs/GenerateCaseLeadsResponseDto.md)
- [GlossaryBaseType](docs/GlossaryBaseType.md)
- [GlossaryImportDto](docs/GlossaryImportDto.md)
- [GlossaryListResponseDto](docs/GlossaryListResponseDto.md)
- [GlossaryListedTermDto](docs/GlossaryListedTermDto.md)
- [GlossaryLookupHitDto](docs/GlossaryLookupHitDto.md)
- [GlossaryModelDto](docs/GlossaryModelDto.md)
- [GlossaryModelKind](docs/GlossaryModelKind.md)
- [GlossaryMultiplicity](docs/GlossaryMultiplicity.md)
- [GlossaryPropertyDto](docs/GlossaryPropertyDto.md)
- [GlossarySchemeDto](docs/GlossarySchemeDto.md)
- [GlossarySchemeRefDto](docs/GlossarySchemeRefDto.md)
- [GlossaryTermDto](docs/GlossaryTermDto.md)
- [GlossaryTermUsageDto](docs/GlossaryTermUsageDto.md)
- [GovernFirstDto](docs/GovernFirstDto.md)
- [GovernanceChecklistItemDto](docs/GovernanceChecklistItemDto.md)
- [GovernanceDashboardDto](docs/GovernanceDashboardDto.md)
- [GovernanceMeaningDto](docs/GovernanceMeaningDto.md)
- [GovernanceMeaningSuggestionDto](docs/GovernanceMeaningSuggestionDto.md)
- [GovernanceMeaningTermDto](docs/GovernanceMeaningTermDto.md)
- [GovernancePrincipalDto](docs/GovernancePrincipalDto.md)
- [GovernanceRoleDto](docs/GovernanceRoleDto.md)
- [GovernanceUsageDto](docs/GovernanceUsageDto.md)
- [GrantDto](docs/GrantDto.md)
- [GraphEdgeDto](docs/GraphEdgeDto.md)
- [GraphNodeDto](docs/GraphNodeDto.md)
- [GraphResponseDto](docs/GraphResponseDto.md)
- [HealthControllerGetHealth200Response](docs/HealthControllerGetHealth200Response.md)
- [HeldInProductDto](docs/HeldInProductDto.md)
- [HeldInTableDto](docs/HeldInTableDto.md)
- [HeldObjectDto](docs/HeldObjectDto.md)
- [HeldPropertyDto](docs/HeldPropertyDto.md)
- [HoldsDto](docs/HoldsDto.md)
- [HypothesisStatus](docs/HypothesisStatus.md)
- [ImportContractDto](docs/ImportContractDto.md)
- [ImportItemDto](docs/ImportItemDto.md)
- [ImportNoteDto](docs/ImportNoteDto.md)
- [ImportOdpsDto](docs/ImportOdpsDto.md)
- [ImportOdpsResultDto](docs/ImportOdpsResultDto.md)
- [ImportedFileDto](docs/ImportedFileDto.md)
- [ImportedTableDto](docs/ImportedTableDto.md)
- [IncidentRulesDto](docs/IncidentRulesDto.md)
- [IngestEdgeDto](docs/IngestEdgeDto.md)
- [InheritedColumnDto](docs/InheritedColumnDto.md)
- [InheritedColumnSourceDto](docs/InheritedColumnSourceDto.md)
- [InitialOutputPortInputDto](docs/InitialOutputPortInputDto.md)
- [InquiryActivityDto](docs/InquiryActivityDto.md)
- [InquiryLinkedCaseDto](docs/InquiryLinkedCaseDto.md)
- [InquiryListResponseDto](docs/InquiryListResponseDto.md)
- [InquiryMatchDto](docs/InquiryMatchDto.md)
- [InquiryMatchListResponseDto](docs/InquiryMatchListResponseDto.md)
- [InquiryResponseDto](docs/InquiryResponseDto.md)
- [InquiryTimelineResponseDto](docs/InquiryTimelineResponseDto.md)
- [InstanceSettingsResponseDto](docs/InstanceSettingsResponseDto.md)
- [IssueDataConnectionDto](docs/IssueDataConnectionDto.md)
- [LatestRunnerSummaryDto](docs/LatestRunnerSummaryDto.md)
- [LineageGraphDto](docs/LineageGraphDto.md)
- [LinkGovernanceTermDto](docs/LinkGovernanceTermDto.md)
- [LinkInquiriesDto](docs/LinkInquiriesDto.md)
- [LinkThreadSupportDto](docs/LinkThreadSupportDto.md)
- [ListRunnersResponseDto](docs/ListRunnersResponseDto.md)
- [LocationDto](docs/LocationDto.md)
- [MakeMainVersionDto](docs/MakeMainVersionDto.md)
- [MarkAllReadDto](docs/MarkAllReadDto.md)
- [MatchOptionCustomDetectorDto](docs/MatchOptionCustomDetectorDto.md)
- [MatchOptionFindingTypeDto](docs/MatchOptionFindingTypeDto.md)
- [MatchOptionSourceDto](docs/MatchOptionSourceDto.md)
- [MatchOptionsResponseDto](docs/MatchOptionsResponseDto.md)
- [MatchWaterfallDto](docs/MatchWaterfallDto.md)
- [MatchWaterfallRowDto](docs/MatchWaterfallRowDto.md)
- [McpCapabilityGroupDto](docs/McpCapabilityGroupDto.md)
- [McpConnectionRoleDto](docs/McpConnectionRoleDto.md)
- [McpOverviewResponseDto](docs/McpOverviewResponseDto.md)
- [McpPromptSummaryDto](docs/McpPromptSummaryDto.md)
- [McpToolParameterDto](docs/McpToolParameterDto.md)
- [McpToolSummaryDto](docs/McpToolSummaryDto.md)
- [MeActorDto](docs/MeActorDto.md)
- [MeResponseDto](docs/MeResponseDto.md)
- [MeaningTermRefDto](docs/MeaningTermRefDto.md)
- [MetricBetterWhen](docs/MetricBetterWhen.md)
- [MetricFilterDto](docs/MetricFilterDto.md)
- [MetricFilterOp](docs/MetricFilterOp.md)
- [MetricFormat](docs/MetricFormat.md)
- [MetricGrain](docs/MetricGrain.md)
- [MetricGroupDto](docs/MetricGroupDto.md)
- [MetricLinkCardinality](docs/MetricLinkCardinality.md)
- [MetricLinkDto](docs/MetricLinkDto.md)
- [MetricOrderDto](docs/MetricOrderDto.md)
- [MetricQueryDto](docs/MetricQueryDto.md)
- [MetricReadinessDto](docs/MetricReadinessDto.md)
- [MetricReadinessState](docs/MetricReadinessState.md)
- [MetricRunDto](docs/MetricRunDto.md)
- [MetricTableColumnDto](docs/MetricTableColumnDto.md)
- [MetricTableDto](docs/MetricTableDto.md)
- [ModelObjectDto](docs/ModelObjectDto.md)
- [ModelTermRefDto](docs/ModelTermRefDto.md)
- [ModelValueTypeDto](docs/ModelValueTypeDto.md)
- [MoveAssetColumnDto](docs/MoveAssetColumnDto.md)
- [NewGlossaryPropertyDto](docs/NewGlossaryPropertyDto.md)
- [NextVersionDto](docs/NextVersionDto.md)
- [NextVersionPortDto](docs/NextVersionPortDto.md)
- [NotebookCellDto](docs/NotebookCellDto.md)
- [NotebookDto](docs/NotebookDto.md)
- [NotebookExecutionDto](docs/NotebookExecutionDto.md)
- [NotebookScaffoldDto](docs/NotebookScaffoldDto.md)
- [NotebookTemplateDto](docs/NotebookTemplateDto.md)
- [NotificationFollowDto](docs/NotificationFollowDto.md)
- [NotificationFollowStateDto](docs/NotificationFollowStateDto.md)
- [NotificationKind](docs/NotificationKind.md)
- [NotificationKindPreferenceDto](docs/NotificationKindPreferenceDto.md)
- [NotificationListResponseDto](docs/NotificationListResponseDto.md)
- [NotificationPreferencesDto](docs/NotificationPreferencesDto.md)
- [NotificationReason](docs/NotificationReason.md)
- [NotificationResponseDto](docs/NotificationResponseDto.md)
- [NotificationTopic](docs/NotificationTopic.md)
- [NotificationsControllerDeleteNotification200Response](docs/NotificationsControllerDeleteNotification200Response.md)
- [NotificationsControllerMarkAllRead200Response](docs/NotificationsControllerMarkAllRead200Response.md)
- [OdpsExportDto](docs/OdpsExportDto.md)
- [OssieDiagnosticDto](docs/OssieDiagnosticDto.md)
- [OssieExportDto](docs/OssieExportDto.md)
- [OssieFileDto](docs/OssieFileDto.md)
- [OssieFileKind](docs/OssieFileKind.md)
- [OssieFormat](docs/OssieFormat.md)
- [OssieImportDto](docs/OssieImportDto.md)
- [OssieImportReportDto](docs/OssieImportReportDto.md)
- [OssieLeftOutDto](docs/OssieLeftOutDto.md)
- [OssieModelLeftOutDto](docs/OssieModelLeftOutDto.md)
- [OssieModelListDto](docs/OssieModelListDto.md)
- [OssieModelSummaryDto](docs/OssieModelSummaryDto.md)
- [OssieServerConfigDto](docs/OssieServerConfigDto.md)
- [OssieValidationDto](docs/OssieValidationDto.md)
- [OutputPortDraftDto](docs/OutputPortDraftDto.md)
- [OutputPortPreviewDto](docs/OutputPortPreviewDto.md)
- [OutputPortSampleQueryDto](docs/OutputPortSampleQueryDto.md)
- [ParseTrainingExamplesResponseDto](docs/ParseTrainingExamplesResponseDto.md)
- [ParseTrainingExamplesSkippedReasonsDto](docs/ParseTrainingExamplesSkippedReasonsDto.md)
- [ParsedTrainingExampleDto](docs/ParsedTrainingExampleDto.md)
- [PivotGraphDto](docs/PivotGraphDto.md)
- [PlatformMeDto](docs/PlatformMeDto.md)
- [PlatformTenantDto](docs/PlatformTenantDto.md)
- [PortWorkflowDto](docs/PortWorkflowDto.md)
- [PreviewCaseFindingFiltersDto](docs/PreviewCaseFindingFiltersDto.md)
- [PreviewDiagnosticDto](docs/PreviewDiagnosticDto.md)
- [PreviewInquiryDto](docs/PreviewInquiryDto.md)
- [PreviewOutputPortDto](docs/PreviewOutputPortDto.md)
- [PreviewResponseDto](docs/PreviewResponseDto.md)
- [ProductMetricDto](docs/ProductMetricDto.md)
- [ProductMetricsDto](docs/ProductMetricsDto.md)
- [ProposeCaseLeadDto](docs/ProposeCaseLeadDto.md)
- [PublishDataProductVersionDto](docs/PublishDataProductVersionDto.md)
- [PublishOutputPortResultDto](docs/PublishOutputPortResultDto.md)
- [PublishSemanticsDto](docs/PublishSemanticsDto.md)
- [PullFromInquiryDto](docs/PullFromInquiryDto.md)
- [PullFromInquiryResponseDto](docs/PullFromInquiryResponseDto.md)
- [PurgeQueuedJobsResponseDto](docs/PurgeQueuedJobsResponseDto.md)
- [PurgeSourceAssetsResponseDto](docs/PurgeSourceAssetsResponseDto.md)
- [PutAssetChunksDto](docs/PutAssetChunksDto.md)
- [PutBoardThumbnailDto](docs/PutBoardThumbnailDto.md)
- [QualityDayDto](docs/QualityDayDto.md)
- [QualityDimensionDto](docs/QualityDimensionDto.md)
- [QualityDimensionScoreDto](docs/QualityDimensionScoreDto.md)
- [QualityOptionColumnDto](docs/QualityOptionColumnDto.md)
- [QualityOptionCountDto](docs/QualityOptionCountDto.md)
- [QualityOptionsDto](docs/QualityOptionsDto.md)
- [QualityResultDto](docs/QualityResultDto.md)
- [QualityRuleArgumentsDto](docs/QualityRuleArgumentsDto.md)
- [QualityRuleArgumentsDtoMissingValuesInner](docs/QualityRuleArgumentsDtoMissingValuesInner.md)
- [QualityRuleDto](docs/QualityRuleDto.md)
- [QualityRuleDtoThreshold](docs/QualityRuleDtoThreshold.md)
- [QualityTestResultDto](docs/QualityTestResultDto.md)
- [QueryCatalogDto](docs/QueryCatalogDto.md)
- [QueryCatalogRelationDto](docs/QueryCatalogRelationDto.md)
- [QueryCatalogSourceDto](docs/QueryCatalogSourceDto.md)
- [QueryCatalogTableDto](docs/QueryCatalogTableDto.md)
- [QueryColumnDto](docs/QueryColumnDto.md)
- [QueryLimitsDto](docs/QueryLimitsDto.md)
- [QueryRunDto](docs/QueryRunDto.md)
- [QueryRunErrorDto](docs/QueryRunErrorDto.md)
- [QueryRunMaskDto](docs/QueryRunMaskDto.md)
- [QueryRunRowFilterDto](docs/QueryRunRowFilterDto.md)
- [QueryRunScanDto](docs/QueryRunScanDto.md)
- [QueryTermDto](docs/QueryTermDto.md)
- [QuickSearchAssetDto](docs/QuickSearchAssetDto.md)
- [QuickSearchFindingDto](docs/QuickSearchFindingDto.md)
- [QuickSearchRequestDto](docs/QuickSearchRequestDto.md)
- [QuickSearchResponseDto](docs/QuickSearchResponseDto.md)
- [QuickSearchSeverityCountsDto](docs/QuickSearchSeverityCountsDto.md)
- [QuickSearchTermDto](docs/QuickSearchTermDto.md)
- [ReaderWithoutRowsDto](docs/ReaderWithoutRowsDto.md)
- [RebuildEdgesResponseDto](docs/RebuildEdgesResponseDto.md)
- [RecomputeCorrelationResponseDto](docs/RecomputeCorrelationResponseDto.md)
- [ReferencingFindingDto](docs/ReferencingFindingDto.md)
- [ReferencingFindingsResponseDto](docs/ReferencingFindingsResponseDto.md)
- [RegisterDiscoveredAssetsDto](docs/RegisterDiscoveredAssetsDto.md)
- [RegisterDiscoveredAssetsResponseDto](docs/RegisterDiscoveredAssetsResponseDto.md)
- [RejectedBoardOpDto](docs/RejectedBoardOpDto.md)
- [RelationTypeDto](docs/RelationTypeDto.md)
- [RelationTypesResponseDto](docs/RelationTypesResponseDto.md)
- [RematchResponseDto](docs/RematchResponseDto.md)
- [ReplayTenantWebhookDto](docs/ReplayTenantWebhookDto.md)
- [RequestInputConsentDto](docs/RequestInputConsentDto.md)
- [ResolvedActorDto](docs/ResolvedActorDto.md)
- [RestoreWorkflowVersionDto](docs/RestoreWorkflowVersionDto.md)
- [ResultContractColumnDto](docs/ResultContractColumnDto.md)
- [RetireOutOfScopeFindingsDto](docs/RetireOutOfScopeFindingsDto.md)
- [RetypedColumnDto](docs/RetypedColumnDto.md)
- [ReviewCaseLeadDto](docs/ReviewCaseLeadDto.md)
- [ReviewCaseLeadsDto](docs/ReviewCaseLeadsDto.md)
- [ReviewCaseLeadsResponseDto](docs/ReviewCaseLeadsResponseDto.md)
- [RevokeDataConnectionDto](docs/RevokeDataConnectionDto.md)
- [RoleDto](docs/RoleDto.md)
- [RotateTenantWebhookSecretDto](docs/RotateTenantWebhookSecretDto.md)
- [RowConditionDto](docs/RowConditionDto.md)
- [RowConditionDtoValuesInner](docs/RowConditionDtoValuesInner.md)
- [RowFilterDto](docs/RowFilterDto.md)
- [RowRuleInputDto](docs/RowRuleInputDto.md)
- [RunnerAssetFindingSummaryDto](docs/RunnerAssetFindingSummaryDto.md)
- [RunnerAssetItemDto](docs/RunnerAssetItemDto.md)
- [RunnerAssetProgressDto](docs/RunnerAssetProgressDto.md)
- [RunnerAssetQueryDto](docs/RunnerAssetQueryDto.md)
- [RunnerAssetQueryItemDto](docs/RunnerAssetQueryItemDto.md)
- [RunnerAssetQueryResponseDto](docs/RunnerAssetQueryResponseDto.md)
- [RunnerAssetStatusUpdateItem](docs/RunnerAssetStatusUpdateItem.md)
- [RunnerAugmentationEdgeDto](docs/RunnerAugmentationEdgeDto.md)
- [RunnerAugmentationEdgesDto](docs/RunnerAugmentationEdgesDto.md)
- [RunnerAugmentationFinishDto](docs/RunnerAugmentationFinishDto.md)
- [RunnerAugmentationResultDto](docs/RunnerAugmentationResultDto.md)
- [RunnerAugmentationTagDto](docs/RunnerAugmentationTagDto.md)
- [RunnerAugmentationTagsDto](docs/RunnerAugmentationTagsDto.md)
- [RunnerDetectorItemDto](docs/RunnerDetectorItemDto.md)
- [RunnerDetectorQueryDto](docs/RunnerDetectorQueryDto.md)
- [RunnerDetectorQueryResponseDto](docs/RunnerDetectorQueryResponseDto.md)
- [RunnerDto](docs/RunnerDto.md)
- [RunnerFindingItemDto](docs/RunnerFindingItemDto.md)
- [RunnerFindingQueryDto](docs/RunnerFindingQueryDto.md)
- [RunnerFindingQueryResponseDto](docs/RunnerFindingQueryResponseDto.md)
- [RunnerLimitDto](docs/RunnerLimitDto.md)
- [RunnerLimitsDto](docs/RunnerLimitsDto.md)
- [RunnerLogEntryDto](docs/RunnerLogEntryDto.md)
- [RunnerLogsResponseDto](docs/RunnerLogsResponseDto.md)
- [RunnerQueuePositionDto](docs/RunnerQueuePositionDto.md)
- [RunnerSourceItemDto](docs/RunnerSourceItemDto.md)
- [RunnerSourceQueryDto](docs/RunnerSourceQueryDto.md)
- [RunnerSourceQueryResponseDto](docs/RunnerSourceQueryResponseDto.md)
- [RunnerTagProblemDto](docs/RunnerTagProblemDto.md)
- [RunnersChartsTimelineBucketDto](docs/RunnersChartsTimelineBucketDto.md)
- [RunnersChartsTopSourceDto](docs/RunnersChartsTopSourceDto.md)
- [RunnersChartsTotalsDto](docs/RunnersChartsTotalsDto.md)
- [SaveAssistantChatDto](docs/SaveAssistantChatDto.md)
- [SaveExploreViewDto](docs/SaveExploreViewDto.md)
- [SaveOutputPortDraftDto](docs/SaveOutputPortDraftDto.md)
- [SaveQualityRuleDto](docs/SaveQualityRuleDto.md)
- [SaveQualityRuleDtoThreshold](docs/SaveQualityRuleDtoThreshold.md)
- [SaveSavedQueryDto](docs/SaveSavedQueryDto.md)
- [SaveSemanticsDraftDto](docs/SaveSemanticsDraftDto.md)
- [SaveTrainingExamplesDto](docs/SaveTrainingExamplesDto.md)
- [SavedOutputPortDraftDto](docs/SavedOutputPortDraftDto.md)
- [SavedQueryDto](docs/SavedQueryDto.md)
- [ScanCacheEntryDto](docs/ScanCacheEntryDto.md)
- [ScheduleCorrelationResponseDto](docs/ScheduleCorrelationResponseDto.md)
- [SearchAssetFindingDto](docs/SearchAssetFindingDto.md)
- [SearchAssetGovernanceDetailDto](docs/SearchAssetGovernanceDetailDto.md)
- [SearchAssetGovernanceDto](docs/SearchAssetGovernanceDto.md)
- [SearchAssetItemDto](docs/SearchAssetItemDto.md)
- [SearchAssetMatchDto](docs/SearchAssetMatchDto.md)
- [SearchAssetQualityDto](docs/SearchAssetQualityDto.md)
- [SearchAssetsChartsOptionsDto](docs/SearchAssetsChartsOptionsDto.md)
- [SearchAssetsChartsRequestDto](docs/SearchAssetsChartsRequestDto.md)
- [SearchAssetsChartsResponseDto](docs/SearchAssetsChartsResponseDto.md)
- [SearchAssetsChartsTopAssetDto](docs/SearchAssetsChartsTopAssetDto.md)
- [SearchAssetsChartsTopSourceDto](docs/SearchAssetsChartsTopSourceDto.md)
- [SearchAssetsChartsTotalsDto](docs/SearchAssetsChartsTotalsDto.md)
- [SearchAssetsFiltersDto](docs/SearchAssetsFiltersDto.md)
- [SearchAssetsOptionsDto](docs/SearchAssetsOptionsDto.md)
- [SearchAssetsPageDto](docs/SearchAssetsPageDto.md)
- [SearchAssetsRequestDto](docs/SearchAssetsRequestDto.md)
- [SearchAssetsResponseDto](docs/SearchAssetsResponseDto.md)
- [SearchFindingsChartsOptionsDto](docs/SearchFindingsChartsOptionsDto.md)
- [SearchFindingsChartsRequestDto](docs/SearchFindingsChartsRequestDto.md)
- [SearchFindingsChartsResponseDto](docs/SearchFindingsChartsResponseDto.md)
- [SearchFindingsCustomDetectorOptionDto](docs/SearchFindingsCustomDetectorOptionDto.md)
- [SearchFindingsFiltersDto](docs/SearchFindingsFiltersDto.md)
- [SearchFindingsFiltersInputDto](docs/SearchFindingsFiltersInputDto.md)
- [SearchFindingsPageDto](docs/SearchFindingsPageDto.md)
- [SearchFindingsRankingMetadataDto](docs/SearchFindingsRankingMetadataDto.md)
- [SearchFindingsRequestDto](docs/SearchFindingsRequestDto.md)
- [SearchFindingsResponseDto](docs/SearchFindingsResponseDto.md)
- [SearchRunnerItemDto](docs/SearchRunnerItemDto.md)
- [SearchRunnerLogsBodyDto](docs/SearchRunnerLogsBodyDto.md)
- [SearchRunnersAssetsFiltersInputDto](docs/SearchRunnersAssetsFiltersInputDto.md)
- [SearchRunnersAssetsPageDto](docs/SearchRunnersAssetsPageDto.md)
- [SearchRunnersAssetsRequestDto](docs/SearchRunnersAssetsRequestDto.md)
- [SearchRunnersAssetsResponseDto](docs/SearchRunnersAssetsResponseDto.md)
- [SearchRunnersChartsOptionsDto](docs/SearchRunnersChartsOptionsDto.md)
- [SearchRunnersChartsRequestDto](docs/SearchRunnersChartsRequestDto.md)
- [SearchRunnersChartsResponseDto](docs/SearchRunnersChartsResponseDto.md)
- [SearchRunnersFiltersInputDto](docs/SearchRunnersFiltersInputDto.md)
- [SearchRunnersPageDto](docs/SearchRunnersPageDto.md)
- [SearchRunnersRequestDto](docs/SearchRunnersRequestDto.md)
- [SearchRunnersResponseDto](docs/SearchRunnersResponseDto.md)
- [SearchSourceItemDto](docs/SearchSourceItemDto.md)
- [SearchSourcesFiltersDto](docs/SearchSourcesFiltersDto.md)
- [SearchSourcesPageDto](docs/SearchSourcesPageDto.md)
- [SearchSourcesRequestDto](docs/SearchSourcesRequestDto.md)
- [SearchSourcesResponseDto](docs/SearchSourcesResponseDto.md)
- [SearchSourcesTotalsDto](docs/SearchSourcesTotalsDto.md)
- [SemanticChangeDto](docs/SemanticChangeDto.md)
- [SemanticColumnDto](docs/SemanticColumnDto.md)
- [SemanticFindingsSearchDto](docs/SemanticFindingsSearchDto.md)
- [SemanticPortDto](docs/SemanticPortDto.md)
- [SemanticProblemCode](docs/SemanticProblemCode.md)
- [SemanticProblemDto](docs/SemanticProblemDto.md)
- [SemanticsCheckDto](docs/SemanticsCheckDto.md)
- [SemanticsDraftDto](docs/SemanticsDraftDto.md)
- [SemanticsDraftVersionDto](docs/SemanticsDraftVersionDto.md)
- [SemanticsNextDto](docs/SemanticsNextDto.md)
- [SemanticsSuggestionsDto](docs/SemanticsSuggestionsDto.md)
- [SendTenantWebhookTestDto](docs/SendTenantWebhookTestDto.md)
- [SetDataConnectionExposureDto](docs/SetDataConnectionExposureDto.md)
- [SetInquiryAutoPullDto](docs/SetInquiryAutoPullDto.md)
- [SetTagDto](docs/SetTagDto.md)
- [SetWorkerQueuePausedDto](docs/SetWorkerQueuePausedDto.md)
- [SetWorkflowStorageDto](docs/SetWorkflowStorageDto.md)
- [SimilarFindingAssetDto](docs/SimilarFindingAssetDto.md)
- [SimilarFindingDto](docs/SimilarFindingDto.md)
- [SimilarFindingEvidenceAnalysisDto](docs/SimilarFindingEvidenceAnalysisDto.md)
- [SimilarFindingSourceDto](docs/SimilarFindingSourceDto.md)
- [SitemapChunkDto](docs/SitemapChunkDto.md)
- [SitemapEntriesDto](docs/SitemapEntriesDto.md)
- [SitemapEntryDto](docs/SitemapEntryDto.md)
- [SitemapIndexDto](docs/SitemapIndexDto.md)
- [SitemapSectionDto](docs/SitemapSectionDto.md)
- [SourceAssetsControllerBulkIngest201Response](docs/SourceAssetsControllerBulkIngest201Response.md)
- [SourceCoverageDto](docs/SourceCoverageDto.md)
- [SourceGovernanceCoverageDto](docs/SourceGovernanceCoverageDto.md)
- [SourceGovernanceDto](docs/SourceGovernanceDto.md)
- [SourceInfoDto](docs/SourceInfoDto.md)
- [SourceResponseDto](docs/SourceResponseDto.md)
- [SourceStorageDto](docs/SourceStorageDto.md)
- [SourcesControllerGetSchedule200Response](docs/SourcesControllerGetSchedule200Response.md)
- [SourcesControllerUpdateStatusRequest](docs/SourcesControllerUpdateStatusRequest.md)
- [StartRunnerDto](docs/StartRunnerDto.md)
- [StartWorkflowRunDto](docs/StartWorkflowRunDto.md)
- [StopRunnerResponseDto](docs/StopRunnerResponseDto.md)
- [StorageOptionsDto](docs/StorageOptionsDto.md)
- [StoragePlaceDetailDto](docs/StoragePlaceDetailDto.md)
- [StoragePlaceDto](docs/StoragePlaceDto.md)
- [StorageSourceDto](docs/StorageSourceDto.md)
- [StorageUserDto](docs/StorageUserDto.md)
- [SuggestDataProductInputsDto](docs/SuggestDataProductInputsDto.md)
- [SuggestedHoldsDto](docs/SuggestedHoldsDto.md)
- [SuggestedKeyDto](docs/SuggestedKeyDto.md)
- [SuggestedLinkDto](docs/SuggestedLinkDto.md)
- [SuggestedMetricDto](docs/SuggestedMetricDto.md)
- [TagListItemDto](docs/TagListItemDto.md)
- [TagOnDto](docs/TagOnDto.md)
- [TagPersonDto](docs/TagPersonDto.md)
- [TagPlace](docs/TagPlace.md)
- [TagSaidDto](docs/TagSaidDto.md)
- [TagSaidDtoValue](docs/TagSaidDtoValue.md)
- [TagSourceDto](docs/TagSourceDto.md)
- [TagSummaryDto](docs/TagSummaryDto.md)
- [TagTargetDto](docs/TagTargetDto.md)
- [TagUsesDto](docs/TagUsesDto.md)
- [TagsOnDto](docs/TagsOnDto.md)
- [TenantAdminDto](docs/TenantAdminDto.md)
- [TenantDto](docs/TenantDto.md)
- [TenantEventDto](docs/TenantEventDto.md)
- [TenantEventsResponseDto](docs/TenantEventsResponseDto.md)
- [TenantGroupDto](docs/TenantGroupDto.md)
- [TenantMcpTokenCreatedDto](docs/TenantMcpTokenCreatedDto.md)
- [TenantMcpTokenDto](docs/TenantMcpTokenDto.md)
- [TenantMcpWorkspaceDto](docs/TenantMcpWorkspaceDto.md)
- [TenantMembershipDto](docs/TenantMembershipDto.md)
- [TenantWebhookAttemptDto](docs/TenantWebhookAttemptDto.md)
- [TenantWebhookCategoryDto](docs/TenantWebhookCategoryDto.md)
- [TenantWebhookCreatedDto](docs/TenantWebhookCreatedDto.md)
- [TenantWebhookCredentialDto](docs/TenantWebhookCredentialDto.md)
- [TenantWebhookDeliveriesDto](docs/TenantWebhookDeliveriesDto.md)
- [TenantWebhookDeliveryDetailDto](docs/TenantWebhookDeliveryDetailDto.md)
- [TenantWebhookDeliveryDto](docs/TenantWebhookDeliveryDto.md)
- [TenantWebhookDestinationDto](docs/TenantWebhookDestinationDto.md)
- [TenantWebhookDestinationFieldDto](docs/TenantWebhookDestinationFieldDto.md)
- [TenantWebhookDto](docs/TenantWebhookDto.md)
- [TenantWebhookEventTypeDto](docs/TenantWebhookEventTypeDto.md)
- [TenantWebhookFieldType](docs/TenantWebhookFieldType.md)
- [TenantWebhookHealthDto](docs/TenantWebhookHealthDto.md)
- [TenantWebhookKind](docs/TenantWebhookKind.md)
- [TenantWebhookOptionsDto](docs/TenantWebhookOptionsDto.md)
- [TenantWebhookProvider](docs/TenantWebhookProvider.md)
- [TenantWebhookReplayResultDto](docs/TenantWebhookReplayResultDto.md)
- [TenantWebhookSecretDto](docs/TenantWebhookSecretDto.md)
- [TenantWebhookWorkspaceDto](docs/TenantWebhookWorkspaceDto.md)
- [TenantWebhookWorkspaceOptionDto](docs/TenantWebhookWorkspaceOptionDto.md)
- [TermPropertiesDto](docs/TermPropertiesDto.md)
- [TestAgentDto](docs/TestAgentDto.md)
- [TestAgentResultDto](docs/TestAgentResultDto.md)
- [TestAgentToolCallDto](docs/TestAgentToolCallDto.md)
- [TestConnectionResponseDto](docs/TestConnectionResponseDto.md)
- [TestStoragePlaceDto](docs/TestStoragePlaceDto.md)
- [TextCoverageDto](docs/TextCoverageDto.md)
- [ThreadEntriesResponseDto](docs/ThreadEntriesResponseDto.md)
- [ThreadEntryDto](docs/ThreadEntryDto.md)
- [ThreadRemovalPreviewDto](docs/ThreadRemovalPreviewDto.md)
- [ThreadRemovalResultDto](docs/ThreadRemovalResultDto.md)
- [ThreadResponseDto](docs/ThreadResponseDto.md)
- [ThreadSupportLinkDto](docs/ThreadSupportLinkDto.md)
- [TrainCustomDetectorDto](docs/TrainCustomDetectorDto.md)
- [TrainingExampleDto](docs/TrainingExampleDto.md)
- [TrainingExampleItemDto](docs/TrainingExampleItemDto.md)
- [TrainingExamplesStatsDto](docs/TrainingExamplesStatsDto.md)
- [TrainingExamplesStatsDtoByLabelValue](docs/TrainingExamplesStatsDtoByLabelValue.md)
- [TransitionDataProductLifecycleDto](docs/TransitionDataProductLifecycleDto.md)
- [UpdateAgentDto](docs/UpdateAgentDto.md)
- [UpdateAgentScopeDto](docs/UpdateAgentScopeDto.md)
- [UpdateAiProviderConfigDto](docs/UpdateAiProviderConfigDto.md)
- [UpdateAssetColumnDto](docs/UpdateAssetColumnDto.md)
- [UpdateAssetGovernanceDto](docs/UpdateAssetGovernanceDto.md)
- [UpdateAssetRowsDto](docs/UpdateAssetRowsDto.md)
- [UpdateCaseDto](docs/UpdateCaseDto.md)
- [UpdateCaseEventDto](docs/UpdateCaseEventDto.md)
- [UpdateCaseFindingFilterDto](docs/UpdateCaseFindingFilterDto.md)
- [UpdateCaseFindingNoteDto](docs/UpdateCaseFindingNoteDto.md)
- [UpdateCaseHypothesisRuleDto](docs/UpdateCaseHypothesisRuleDto.md)
- [UpdateCorrelationConfigDto](docs/UpdateCorrelationConfigDto.md)
- [UpdateCustomDetectorDto](docs/UpdateCustomDetectorDto.md)
- [UpdateDataProductDto](docs/UpdateDataProductDto.md)
- [UpdateDataQuerySettingsDto](docs/UpdateDataQuerySettingsDto.md)
- [UpdateEdgeDto](docs/UpdateEdgeDto.md)
- [UpdateEmbeddingSettingsDto](docs/UpdateEmbeddingSettingsDto.md)
- [UpdateEmbeddingSettingsResponseDto](docs/UpdateEmbeddingSettingsResponseDto.md)
- [UpdateEvidenceNoteDto](docs/UpdateEvidenceNoteDto.md)
- [UpdateFindingDto](docs/UpdateFindingDto.md)
- [UpdateGlossaryPropertyDto](docs/UpdateGlossaryPropertyDto.md)
- [UpdateIncidentRulesDto](docs/UpdateIncidentRulesDto.md)
- [UpdateInquiryDto](docs/UpdateInquiryDto.md)
- [UpdateInstanceSettingsDto](docs/UpdateInstanceSettingsDto.md)
- [UpdateNotebookDto](docs/UpdateNotebookDto.md)
- [UpdateNotebookResponseDto](docs/UpdateNotebookResponseDto.md)
- [UpdateNotificationFollowDto](docs/UpdateNotificationFollowDto.md)
- [UpdateNotificationImportanceDto](docs/UpdateNotificationImportanceDto.md)
- [UpdateNotificationKindDto](docs/UpdateNotificationKindDto.md)
- [UpdateOutputPortDto](docs/UpdateOutputPortDto.md)
- [UpdateRunnerAssetStatusDto](docs/UpdateRunnerAssetStatusDto.md)
- [UpdateRunnerLimitsDto](docs/UpdateRunnerLimitsDto.md)
- [UpdateSourceDto](docs/UpdateSourceDto.md)
- [UpdateTenantMcpTokenDto](docs/UpdateTenantMcpTokenDto.md)
- [UpdateTenantWebhookDto](docs/UpdateTenantWebhookDto.md)
- [UpdateThreadDto](docs/UpdateThreadDto.md)
- [UpdateWorkflowDto](docs/UpdateWorkflowDto.md)
- [UploadedSourceFileDto](docs/UploadedSourceFileDto.md)
- [UpsertGlossarySchemeDto](docs/UpsertGlossarySchemeDto.md)
- [UpsertGlossaryTermDto](docs/UpsertGlossaryTermDto.md)
- [UpsertGlossaryTermResponseDto](docs/UpsertGlossaryTermResponseDto.md)
- [UsageChannelDto](docs/UsageChannelDto.md)
- [UsageDayDto](docs/UsageDayDto.md)
- [UsageFormatDto](docs/UsageFormatDto.md)
- [UsageReaderDto](docs/UsageReaderDto.md)
- [UsageTopAssetDto](docs/UsageTopAssetDto.md)
- [ValueOccurrenceAssetDto](docs/ValueOccurrenceAssetDto.md)
- [ValueOccurrencesResponseDto](docs/ValueOccurrencesResponseDto.md)
- [WorkerOverviewDto](docs/WorkerOverviewDto.md)
- [WorkerQueueDto](docs/WorkerQueueDto.md)
- [WorkerQueueInstanceDto](docs/WorkerQueueInstanceDto.md)
- [WorkflowAgentAccessDto](docs/WorkflowAgentAccessDto.md)
- [WorkflowCellDto](docs/WorkflowCellDto.md)
- [WorkflowChangeDto](docs/WorkflowChangeDto.md)
- [WorkflowDataProductDto](docs/WorkflowDataProductDto.md)
- [WorkflowDetailDto](docs/WorkflowDetailDto.md)
- [WorkflowDraftDto](docs/WorkflowDraftDto.md)
- [WorkflowDto](docs/WorkflowDto.md)
- [WorkflowEngineDto](docs/WorkflowEngineDto.md)
- [WorkflowInputDto](docs/WorkflowInputDto.md)
- [WorkflowLatestRunDto](docs/WorkflowLatestRunDto.md)
- [WorkflowOutputColumnDto](docs/WorkflowOutputColumnDto.md)
- [WorkflowOutputDto](docs/WorkflowOutputDto.md)
- [WorkflowOwnerDto](docs/WorkflowOwnerDto.md)
- [WorkflowPortSpecDto](docs/WorkflowPortSpecDto.md)
- [WorkflowProductDto](docs/WorkflowProductDto.md)
- [WorkflowResultTableDto](docs/WorkflowResultTableDto.md)
- [WorkflowRunDetailDto](docs/WorkflowRunDetailDto.md)
- [WorkflowRunDto](docs/WorkflowRunDto.md)
- [WorkflowRunErrorDto](docs/WorkflowRunErrorDto.md)
- [WorkflowRunKind](docs/WorkflowRunKind.md)
- [WorkflowRunOutputDto](docs/WorkflowRunOutputDto.md)
- [WorkflowRunStatus](docs/WorkflowRunStatus.md)
- [WorkflowScanDto](docs/WorkflowScanDto.md)
- [WorkflowScanSettingsDto](docs/WorkflowScanSettingsDto.md)
- [WorkflowScanStartedDto](docs/WorkflowScanStartedDto.md)
- [WorkflowSnapshotDto](docs/WorkflowSnapshotDto.md)
- [WorkflowSnapshotScheduleDto](docs/WorkflowSnapshotScheduleDto.md)
- [WorkflowStateDto](docs/WorkflowStateDto.md)
- [WorkflowStorageDetectorsDto](docs/WorkflowStorageDetectorsDto.md)
- [WorkflowVersionDetailDto](docs/WorkflowVersionDetailDto.md)
- [WorkflowVersionDto](docs/WorkflowVersionDto.md)
- [WorkflowVersionNoteDto](docs/WorkflowVersionNoteDto.md)
- [WorkspaceMcpConnectionDto](docs/WorkspaceMcpConnectionDto.md)
- [WorkspaceMcpConnectionsDto](docs/WorkspaceMcpConnectionsDto.md)

### Authorization

Endpoints do not require authorization.


## About

This TypeScript SDK client supports the [Fetch API](https://fetch.spec.whatwg.org/)
and is automatically generated by the
[OpenAPI Generator](https://openapi-generator.tech) project:

- API version: `1.0.0`
- Package version: `0.0.1`
- Generator version: `7.19.0`
- Build package: `org.openapitools.codegen.languages.TypeScriptFetchClientCodegen`

The generated npm module supports the following:

- Environments
  * Node.js
  * Webpack
  * Browserify
- Language levels
  * ES5 - you must have a Promises/A+ library installed
  * ES6
- Module systems
  * CommonJS
  * ES6 module system

For more information, please visit [https://github.com/classifyre/classifyre](https://github.com/classifyre/classifyre)

## Development

### Building

To build the TypeScript source code, you need to have Node.js and npm installed.
After cloning the repository, navigate to the project directory and run:

```bash
npm install
npm run build
```

### Publishing

Once you've built the package, you can publish it to npm:

```bash
npm publish
```

## License

[MIT](https://opensource.org/licenses/MIT)
