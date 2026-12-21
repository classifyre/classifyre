# SourcesApi

All URIs are relative to *http://localhost*

| Method | HTTP request | Description |
|------------- | ------------- | -------------|
| [**cohortControllerPreview**](SourcesApi.md#cohortcontrollerpreview) | **GET** /sources/{id}/cohort-weights | Preview the band split of a source\&#39;s cohorts for its next run |
| [**searchSourcesControllerSearchSources**](SourcesApi.md#searchsourcescontrollersearchsources) | **POST** /search/sources | Search data sources |
| [**sourceAssetsControllerBulkIngest**](SourcesApi.md#sourceassetscontrollerbulkingest) | **POST** /sources/{sourceId}/assets/bulk | Bulk ingest assets |
| [**sourceAssetsControllerFinalizeIngest**](SourcesApi.md#sourceassetscontrollerfinalizeingest) | **POST** /sources/{sourceId}/assets/finalize | Finalize ingest run |
| [**sourceAssetsControllerListSourceAssets**](SourcesApi.md#sourceassetscontrollerlistsourceassets) | **GET** /sources/{sourceId}/assets | List assets for a source |
| [**sourceFilesControllerContent**](SourcesApi.md#sourcefilescontrollercontent) | **GET** /sources/{sourceId}/files/{fileId}/content | Stream uploaded source file bytes |
| [**sourceFilesControllerDelete**](SourcesApi.md#sourcefilescontrollerdelete) | **DELETE** /sources/{sourceId}/files/{fileId} | Delete an uploaded source file |
| [**sourceFilesControllerList**](SourcesApi.md#sourcefilescontrollerlist) | **GET** /sources/{sourceId}/files | List uploaded files for a source |
| [**sourceFilesControllerUpload**](SourcesApi.md#sourcefilescontrollerupload) | **POST** /sources/{sourceId}/files | Upload one file to a source |
| [**sourcesControllerBulkRunSources**](SourcesApi.md#sourcescontrollerbulkrunsources) | **POST** /sources/bulk-run | Start a scan for many data sources at once |
| [**sourcesControllerBulkUpdateSources**](SourcesApi.md#sourcescontrollerbulkupdatesources) | **POST** /sources/bulk-update | Bulk update data sources |
| [**sourcesControllerCancelConnectionTest**](SourcesApi.md#sourcescontrollercancelconnectiontest) | **POST** /sources/{id}/test/cancel | Hard-stop a running source connection test |
| [**sourcesControllerCreateSource**](SourcesApi.md#sourcescontrollercreatesource) | **POST** /sources | Create a new data source |
| [**sourcesControllerDeleteSource**](SourcesApi.md#sourcescontrollerdeletesource) | **DELETE** /sources/{id} | Delete a data source |
| [**sourcesControllerGetConnectionTest**](SourcesApi.md#sourcescontrollergetconnectiontest) | **GET** /sources/{id}/test | The result of the last connection test |
| [**sourcesControllerGetSchedule**](SourcesApi.md#sourcescontrollergetschedule) | **GET** /sources/{id}/schedule | Get source schedule |
| [**sourcesControllerGetSource**](SourcesApi.md#sourcescontrollergetsource) | **GET** /sources/{id} | Get source by ID |
| [**sourcesControllerListSources**](SourcesApi.md#sourcescontrollerlistsources) | **GET** /sources | List all data sources |
| [**sourcesControllerPurgeAssets**](SourcesApi.md#sourcescontrollerpurgeassets) | **DELETE** /sources/{id}/assets | Retire a source\&#39;s assets — all of them, or a named subset |
| [**sourcesControllerPurgeFindings**](SourcesApi.md#sourcescontrollerpurgefindings) | **DELETE** /sources/{id}/findings | Purge all findings of a data source |
| [**sourcesControllerStartConnectionTest**](SourcesApi.md#sourcescontrollerstartconnectiontest) | **POST** /sources/{id}/test/async | Start a source connection test without waiting for it |
| [**sourcesControllerStartRun**](SourcesApi.md#sourcescontrollerstartrun) | **POST** /sources/{id}/runs | Start a new ingestion run |
| [**sourcesControllerTestConnection**](SourcesApi.md#sourcescontrollertestconnection) | **POST** /sources/{id}/test | Test source connection |
| [**sourcesControllerUpdateSource**](SourcesApi.md#sourcescontrollerupdatesource) | **PUT** /sources/{id} | Update a data source |
| [**sourcesControllerUpdateStatus**](SourcesApi.md#sourcescontrollerupdatestatusoperation) | **PATCH** /sources/{id}/status | Update runner status |



## cohortControllerPreview

> Array&lt;CohortWeightsPreviewDto&gt; cohortControllerPreview(id)

Preview the band split of a source\&#39;s cohorts for its next run

For each ctx.cohort() the source walks: the weights its next run would use, why (no_history, cold_start, measured or fixed), the per-band rates they came from, and the yield of recent runs.

### Example

```ts
import {
  Configuration,
  SourcesApi,
} from '@workspace/api-client';
import type { CohortControllerPreviewRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new SourcesApi();

  const body = {
    // string | Source UUID
    id: id_example,
  } satisfies CohortControllerPreviewRequest;

  try {
    const data = await api.cohortControllerPreview(body);
    console.log(data);
  } catch (error) {
    console.error(error);
  }
}

// Run the test
example().catch(console.error);
```

### Parameters


| Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **id** | `string` | Source UUID | [Defaults to `undefined`] |

### Return type

[**Array&lt;CohortWeightsPreviewDto&gt;**](CohortWeightsPreviewDto.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** |  |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## searchSourcesControllerSearchSources

> SearchSourcesResponseDto searchSourcesControllerSearchSources(searchSourcesRequestDto)

Search data sources

Paginated search over data sources with optional filters. Returns source details with the latest runner summary and aggregate totals (total, healthy, errors, running).

### Example

```ts
import {
  Configuration,
  SourcesApi,
} from '@workspace/api-client';
import type { SearchSourcesControllerSearchSourcesRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new SourcesApi();

  const body = {
    // SearchSourcesRequestDto
    searchSourcesRequestDto: ...,
  } satisfies SearchSourcesControllerSearchSourcesRequest;

  try {
    const data = await api.searchSourcesControllerSearchSources(body);
    console.log(data);
  } catch (error) {
    console.error(error);
  }
}

// Run the test
example().catch(console.error);
```

### Parameters


| Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **searchSourcesRequestDto** | [SearchSourcesRequestDto](SearchSourcesRequestDto.md) |  | |

### Return type

[**SearchSourcesResponseDto**](SearchSourcesResponseDto.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: `application/json`
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | Paginated list of sources with totals |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## sourceAssetsControllerBulkIngest

> SourceAssetsControllerBulkIngest201Response sourceAssetsControllerBulkIngest(sourceId, bulkIngestAssetsDto)

Bulk ingest assets

Ingest multiple assets at once for a specific source and run. Assets are upserted based on deterministic IDs.

### Example

```ts
import {
  Configuration,
  SourcesApi,
} from '@workspace/api-client';
import type { SourceAssetsControllerBulkIngestRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new SourcesApi();

  const body = {
    // string | Source unique identifier
    sourceId: a1b2c3d4-e5f6-7890-abcd-ef1234567890,
    // BulkIngestAssetsDto
    bulkIngestAssetsDto: {"runId":"run_2026-01-31T10:00:00.000Z","assets":[{"hash":"Q09ORkxVRU5DRV8jX2h0dHBzOi8vYWNtZS5hdGxhc3NpYW4ubmV0XyNfcGFnZXNfMTIz","external_url":"https://acme.atlassian.net/wiki/spaces/ENG/pages/123/Team-Onboarding","name":"Team Onboarding","checksum":"a4963c49961afb237b424cf89f69899c335dd77ec4681e9402c0040cd05b17c0","links":[],"asset_type":"TXT","created_at":"2026-01-30T15:30:00.000Z","updated_at":"2026-01-30T15:30:00.000Z"},{"hash":"Q09ORkxVRU5DRV8jX2h0dHBzOi8vYWNtZS5hdGxhc3NpYW4ubmV0XyNfcGFnZXNfNDU2","external_url":"https://acme.atlassian.net/wiki/spaces/ENG/pages/456/Development-Guidelines","name":"Development Guidelines","checksum":"a54bfd9a103907567c51f9e20bc74f69906225aa87914411a9bfe58bff5b69f7","links":[],"asset_type":"TXT","created_at":"2026-01-31T09:15:00.000Z","updated_at":"2026-01-31T09:15:00.000Z"}]},
  } satisfies SourceAssetsControllerBulkIngestRequest;

  try {
    const data = await api.sourceAssetsControllerBulkIngest(body);
    console.log(data);
  } catch (error) {
    console.error(error);
  }
}

// Run the test
example().catch(console.error);
```

### Parameters


| Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **sourceId** | `string` | Source unique identifier | [Defaults to `undefined`] |
| **bulkIngestAssetsDto** | [BulkIngestAssetsDto](BulkIngestAssetsDto.md) |  | |

### Return type

[**SourceAssetsControllerBulkIngest201Response**](SourceAssetsControllerBulkIngest201Response.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: `application/json`
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **201** | Assets ingested successfully |  -  |
| **400** | Invalid request - validation failed |  -  |
| **404** | Source not found |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## sourceAssetsControllerFinalizeIngest

> sourceAssetsControllerFinalizeIngest(sourceId, finalizeIngestRunDto)

Finalize ingest run

Finalizes ingest run. For sources with sampling strategy ALL, or a run that declares discoveryComplete, marks assets absent from seenHashes as DELETED and auto-resolves their open findings. For other RANDOM/LATEST runs this is a no-op since absence does not imply deletion.

### Example

```ts
import {
  Configuration,
  SourcesApi,
} from '@workspace/api-client';
import type { SourceAssetsControllerFinalizeIngestRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new SourcesApi();

  const body = {
    // string | Source unique identifier
    sourceId: a1b2c3d4-e5f6-7890-abcd-ef1234567890,
    // FinalizeIngestRunDto
    finalizeIngestRunDto: ...,
  } satisfies SourceAssetsControllerFinalizeIngestRequest;

  try {
    const data = await api.sourceAssetsControllerFinalizeIngest(body);
    console.log(data);
  } catch (error) {
    console.error(error);
  }
}

// Run the test
example().catch(console.error);
```

### Parameters


| Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **sourceId** | `string` | Source unique identifier | [Defaults to `undefined`] |
| **finalizeIngestRunDto** | [FinalizeIngestRunDto](FinalizeIngestRunDto.md) |  | |

### Return type

`void` (Empty response body)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: `application/json`
- **Accept**: Not defined


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **201** |  |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## sourceAssetsControllerListSourceAssets

> AssetListResponseDto sourceAssetsControllerListSourceAssets(sourceId, search, sourceId2, runnerId, status, sourceTypes, skip, limit)

List assets for a source

Retrieve all assets belonging to a specific data source

### Example

```ts
import {
  Configuration,
  SourcesApi,
} from '@workspace/api-client';
import type { SourceAssetsControllerListSourceAssetsRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new SourcesApi();

  const body = {
    // string | Source unique identifier
    sourceId: a1b2c3d4-e5f6-7890-abcd-ef1234567890,
    // string | Search by asset name (optional)
    search: search_example,
    // string | Filter by source ID (optional)
    sourceId2: sourceId_example,
    // string | Filter by runner ID (optional)
    runnerId: runnerId_example,
    // Array<'NEW' | 'UPDATED' | 'UNCHANGED' | 'DELETED'> | Filter by one or more asset statuses (optional)
    status: ...,
    // Array<'JIRA' | 'CONFLUENCE' | 'CROWD' | 'BITBUCKET' | 'SERVICEDESK' | 'XRAY' | 'GOOGLE_DRIVE' | 'GOOGLE_SHEETS' | 'GOOGLE_DOCS' | 'GOOGLE_SLIDES' | 'S3_COMPATIBLE_STORAGE' | 'AZURE_BLOB_STORAGE' | 'GOOGLE_CLOUD_STORAGE' | 'POSTGRESQL' | 'MYSQL' | 'MSSQL' | 'ORACLE' | 'HIVE' | 'DATABRICKS' | 'SNOWFLAKE' | 'DREMIO' | 'MONGODB' | 'NEO4J' | 'POWERBI' | 'TABLEAU' | 'KAFKA' | 'ELASTICSEARCH' | 'OPENSEARCH' | 'MEILISEARCH' | 'LOCAL_FOLDER' | 'MICROSOFT_365' | 'GOOGLE_WORKSPACE' | 'DROPBOX' | 'HUGGING_FACE' | 'GIT' | 'SANDBOX' | 'ICEBERG_REST' | 'DUCKLAKE' | 'TRINO' | 'ODBC' | 'ATHENA' | 'BIGQUERY' | 'REDSHIFT' | 'CUSTOM' | 'SALESFORCE' | 'HUBSPOT' | 'DYNAMICS_365' | 'ATTIO' | 'DELTA_SHARING' | 'SHARED_DATASET'> | Filter by one or more source types (optional)
    sourceTypes: ...,
    // number (optional)
    skip: 8.14,
    // number (optional)
    limit: 8.14,
  } satisfies SourceAssetsControllerListSourceAssetsRequest;

  try {
    const data = await api.sourceAssetsControllerListSourceAssets(body);
    console.log(data);
  } catch (error) {
    console.error(error);
  }
}

// Run the test
example().catch(console.error);
```

### Parameters


| Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **sourceId** | `string` | Source unique identifier | [Defaults to `undefined`] |
| **search** | `string` | Search by asset name | [Optional] [Defaults to `undefined`] |
| **sourceId2** | `string` | Filter by source ID | [Optional] [Defaults to `undefined`] |
| **runnerId** | `string` | Filter by runner ID | [Optional] [Defaults to `undefined`] |
| **status** | `NEW`, `UPDATED`, `UNCHANGED`, `DELETED` | Filter by one or more asset statuses | [Optional] [Enum: NEW, UPDATED, UNCHANGED, DELETED] |
| **sourceTypes** | `JIRA`, `CONFLUENCE`, `CROWD`, `BITBUCKET`, `SERVICEDESK`, `XRAY`, `GOOGLE_DRIVE`, `GOOGLE_SHEETS`, `GOOGLE_DOCS`, `GOOGLE_SLIDES`, `S3_COMPATIBLE_STORAGE`, `AZURE_BLOB_STORAGE`, `GOOGLE_CLOUD_STORAGE`, `POSTGRESQL`, `MYSQL`, `MSSQL`, `ORACLE`, `HIVE`, `DATABRICKS`, `SNOWFLAKE`, `DREMIO`, `MONGODB`, `NEO4J`, `POWERBI`, `TABLEAU`, `KAFKA`, `ELASTICSEARCH`, `OPENSEARCH`, `MEILISEARCH`, `LOCAL_FOLDER`, `MICROSOFT_365`, `GOOGLE_WORKSPACE`, `DROPBOX`, `HUGGING_FACE`, `GIT`, `SANDBOX`, `ICEBERG_REST`, `DUCKLAKE`, `TRINO`, `ODBC`, `ATHENA`, `BIGQUERY`, `REDSHIFT`, `CUSTOM`, `SALESFORCE`, `HUBSPOT`, `DYNAMICS_365`, `ATTIO`, `DELTA_SHARING`, `SHARED_DATASET` | Filter by one or more source types | [Optional] [Enum: JIRA, CONFLUENCE, CROWD, BITBUCKET, SERVICEDESK, XRAY, GOOGLE_DRIVE, GOOGLE_SHEETS, GOOGLE_DOCS, GOOGLE_SLIDES, S3_COMPATIBLE_STORAGE, AZURE_BLOB_STORAGE, GOOGLE_CLOUD_STORAGE, POSTGRESQL, MYSQL, MSSQL, ORACLE, HIVE, DATABRICKS, SNOWFLAKE, DREMIO, MONGODB, NEO4J, POWERBI, TABLEAU, KAFKA, ELASTICSEARCH, OPENSEARCH, MEILISEARCH, LOCAL_FOLDER, MICROSOFT_365, GOOGLE_WORKSPACE, DROPBOX, HUGGING_FACE, GIT, SANDBOX, ICEBERG_REST, DUCKLAKE, TRINO, ODBC, ATHENA, BIGQUERY, REDSHIFT, CUSTOM, SALESFORCE, HUBSPOT, DYNAMICS_365, ATTIO, DELTA_SHARING, SHARED_DATASET] |
| **skip** | `number` |  | [Optional] [Defaults to `0`] |
| **limit** | `number` |  | [Optional] [Defaults to `50`] |

### Return type

[**AssetListResponseDto**](AssetListResponseDto.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | List of assets for the source |  -  |
| **404** | Source not found |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## sourceFilesControllerContent

> sourceFilesControllerContent(sourceId, fileId)

Stream uploaded source file bytes

### Example

```ts
import {
  Configuration,
  SourcesApi,
} from '@workspace/api-client';
import type { SourceFilesControllerContentRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new SourcesApi();

  const body = {
    // string
    sourceId: sourceId_example,
    // string
    fileId: fileId_example,
  } satisfies SourceFilesControllerContentRequest;

  try {
    const data = await api.sourceFilesControllerContent(body);
    console.log(data);
  } catch (error) {
    console.error(error);
  }
}

// Run the test
example().catch(console.error);
```

### Parameters


| Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **sourceId** | `string` |  | [Defaults to `undefined`] |
| **fileId** | `string` |  | [Defaults to `undefined`] |

### Return type

`void` (Empty response body)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: Not defined


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** |  |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## sourceFilesControllerDelete

> sourceFilesControllerDelete(sourceId, fileId)

Delete an uploaded source file

### Example

```ts
import {
  Configuration,
  SourcesApi,
} from '@workspace/api-client';
import type { SourceFilesControllerDeleteRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new SourcesApi();

  const body = {
    // string
    sourceId: sourceId_example,
    // string
    fileId: fileId_example,
  } satisfies SourceFilesControllerDeleteRequest;

  try {
    const data = await api.sourceFilesControllerDelete(body);
    console.log(data);
  } catch (error) {
    console.error(error);
  }
}

// Run the test
example().catch(console.error);
```

### Parameters


| Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **sourceId** | `string` |  | [Defaults to `undefined`] |
| **fileId** | `string` |  | [Defaults to `undefined`] |

### Return type

`void` (Empty response body)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: Not defined


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **204** |  |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## sourceFilesControllerList

> Array&lt;UploadedSourceFileDto&gt; sourceFilesControllerList(sourceId)

List uploaded files for a source

### Example

```ts
import {
  Configuration,
  SourcesApi,
} from '@workspace/api-client';
import type { SourceFilesControllerListRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new SourcesApi();

  const body = {
    // string
    sourceId: sourceId_example,
  } satisfies SourceFilesControllerListRequest;

  try {
    const data = await api.sourceFilesControllerList(body);
    console.log(data);
  } catch (error) {
    console.error(error);
  }
}

// Run the test
example().catch(console.error);
```

### Parameters


| Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **sourceId** | `string` |  | [Defaults to `undefined`] |

### Return type

[**Array&lt;UploadedSourceFileDto&gt;**](UploadedSourceFileDto.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** |  |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## sourceFilesControllerUpload

> UploadedSourceFileDto sourceFilesControllerUpload(sourceId, file)

Upload one file to a source

### Example

```ts
import {
  Configuration,
  SourcesApi,
} from '@workspace/api-client';
import type { SourceFilesControllerUploadRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new SourcesApi();

  const body = {
    // string
    sourceId: sourceId_example,
    // Blob
    file: BINARY_DATA_HERE,
  } satisfies SourceFilesControllerUploadRequest;

  try {
    const data = await api.sourceFilesControllerUpload(body);
    console.log(data);
  } catch (error) {
    console.error(error);
  }
}

// Run the test
example().catch(console.error);
```

### Parameters


| Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **sourceId** | `string` |  | [Defaults to `undefined`] |
| **file** | `Blob` |  | [Defaults to `undefined`] |

### Return type

[**UploadedSourceFileDto**](UploadedSourceFileDto.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: `multipart/form-data`
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **201** |  |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## sourcesControllerBulkRunSources

> BulkRunSourcesResponseDto sourcesControllerBulkRunSources(bulkRunSourcesDto)

Start a scan for many data sources at once

Queues a manual run for explicit source IDs or every source matching a filter snapshot. Runs beyond the configured concurrency limit stay PENDING until a slot frees up; sources that are already in flight are reported as skipped.

### Example

```ts
import {
  Configuration,
  SourcesApi,
} from '@workspace/api-client';
import type { SourcesControllerBulkRunSourcesRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new SourcesApi();

  const body = {
    // BulkRunSourcesDto
    bulkRunSourcesDto: ...,
  } satisfies SourcesControllerBulkRunSourcesRequest;

  try {
    const data = await api.sourcesControllerBulkRunSources(body);
    console.log(data);
  } catch (error) {
    console.error(error);
  }
}

// Run the test
example().catch(console.error);
```

### Parameters


| Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **bulkRunSourcesDto** | [BulkRunSourcesDto](BulkRunSourcesDto.md) |  | |

### Return type

[**BulkRunSourcesResponseDto**](BulkRunSourcesResponseDto.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: `application/json`
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | Runs queued |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## sourcesControllerBulkUpdateSources

> BulkUpdateSourcesResponseDto sourcesControllerBulkUpdateSources(bulkUpdateSourcesDto)

Bulk update data sources

Update scheduling and/or sampling for explicit source IDs or every source matching a filter snapshot. Omitted sections and all other source fields are preserved.

### Example

```ts
import {
  Configuration,
  SourcesApi,
} from '@workspace/api-client';
import type { SourcesControllerBulkUpdateSourcesRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new SourcesApi();

  const body = {
    // BulkUpdateSourcesDto
    bulkUpdateSourcesDto: ...,
  } satisfies SourcesControllerBulkUpdateSourcesRequest;

  try {
    const data = await api.sourcesControllerBulkUpdateSources(body);
    console.log(data);
  } catch (error) {
    console.error(error);
  }
}

// Run the test
example().catch(console.error);
```

### Parameters


| Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **bulkUpdateSourcesDto** | [BulkUpdateSourcesDto](BulkUpdateSourcesDto.md) |  | |

### Return type

[**BulkUpdateSourcesResponseDto**](BulkUpdateSourcesResponseDto.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: `application/json`
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | Sources updated successfully |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## sourcesControllerCancelConnectionTest

> ConnectionTestStatusDto sourcesControllerCancelConnectionTest(id)

Hard-stop a running source connection test

Kills the local CLI process or deletes the Kubernetes test Job for an in-flight connection test and records status CANCELLED.

### Example

```ts
import {
  Configuration,
  SourcesApi,
} from '@workspace/api-client';
import type { SourcesControllerCancelConnectionTestRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new SourcesApi();

  const body = {
    // string | Source unique identifier
    id: id_example,
  } satisfies SourcesControllerCancelConnectionTestRequest;

  try {
    const data = await api.sourcesControllerCancelConnectionTest(body);
    console.log(data);
  } catch (error) {
    console.error(error);
  }
}

// Run the test
example().catch(console.error);
```

### Parameters


| Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **id** | `string` | Source unique identifier | [Defaults to `undefined`] |

### Return type

[**ConnectionTestStatusDto**](ConnectionTestStatusDto.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | Connection test cancelled (or already finished) |  -  |
| **404** | Source not found |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## sourcesControllerCreateSource

> SourceResponseDto sourcesControllerCreateSource(createSourceDto)

Create a new data source

Register a new data source for metadata ingestion (S3-Compatible Storage, Azure Blob Storage, Google Cloud Storage, PostgreSQL, MySQL, MSSQL, Oracle, Hive, Databricks, Snowflake, Dremio, Trino/Starburst, ODBC, Amazon Athena, Google BigQuery, Amazon Redshift, Iceberg REST catalogs, DuckLake, Delta Sharing, MongoDB, PowerBI, Tableau, Confluence, Jira, Service Desk, Salesforce, HubSpot, Microsoft Dynamics 365, Attio).

### Example

```ts
import {
  Configuration,
  SourcesApi,
} from '@workspace/api-client';
import type { SourcesControllerCreateSourceRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new SourcesApi();

  const body = {
    // CreateSourceDto
    createSourceDto: {"type":"S3_COMPATIBLE_STORAGE","name":"S3-compatible exports","config":{"type":"S3_COMPATIBLE_STORAGE","required":{"bucket":"customer-exports"},"masked":{"aws_access_key_id":"access-key","aws_secret_access_key":"secret-key"},"optional":{"connection":{"endpoint_url":"https://storage.example.internal"},"scope":{"prefix":"daily/","include_extensions":[".csv",".pdf"]}},"sampling":{"strategy":"LATEST","limit":100}}},
  } satisfies SourcesControllerCreateSourceRequest;

  try {
    const data = await api.sourcesControllerCreateSource(body);
    console.log(data);
  } catch (error) {
    console.error(error);
  }
}

// Run the test
example().catch(console.error);
```

### Parameters


| Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **createSourceDto** | [CreateSourceDto](CreateSourceDto.md) |  | |

### Return type

[**SourceResponseDto**](SourceResponseDto.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: `application/json`
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **201** | Source successfully created |  -  |
| **400** | Invalid request - validation failed |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## sourcesControllerDeleteSource

> sourcesControllerDeleteSource(id)

Delete a data source

Permanently delete a data source and all its associated data. Refused for a governed source: one with an owner, or with assets that have one.

### Example

```ts
import {
  Configuration,
  SourcesApi,
} from '@workspace/api-client';
import type { SourcesControllerDeleteSourceRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new SourcesApi();

  const body = {
    // string | Source unique identifier
    id: a1b2c3d4-e5f6-7890-abcd-ef1234567890,
  } satisfies SourcesControllerDeleteSourceRequest;

  try {
    const data = await api.sourcesControllerDeleteSource(body);
    console.log(data);
  } catch (error) {
    console.error(error);
  }
}

// Run the test
example().catch(console.error);
```

### Parameters


| Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **id** | `string` | Source unique identifier | [Defaults to `undefined`] |

### Return type

`void` (Empty response body)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: Not defined


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **204** | Source successfully deleted |  -  |
| **404** | Source not found |  -  |
| **409** | The source or some of its assets have an owner (governed) |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## sourcesControllerGetConnectionTest

> ConnectionTestStatusDto sourcesControllerGetConnectionTest(id)

The result of the last connection test

RUNNING while a test started by POST /sources/{id}/test/async is still going. Includes live log lines while running. Null when the source has never been tested.

### Example

```ts
import {
  Configuration,
  SourcesApi,
} from '@workspace/api-client';
import type { SourcesControllerGetConnectionTestRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new SourcesApi();

  const body = {
    // string | Source unique identifier
    id: id_example,
  } satisfies SourcesControllerGetConnectionTestRequest;

  try {
    const data = await api.sourcesControllerGetConnectionTest(body);
    console.log(data);
  } catch (error) {
    console.error(error);
  }
}

// Run the test
example().catch(console.error);
```

### Parameters


| Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **id** | `string` | Source unique identifier | [Defaults to `undefined`] |

### Return type

[**ConnectionTestStatusDto**](ConnectionTestStatusDto.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | The last connection test, or null |  -  |
| **404** | Source not found |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## sourcesControllerGetSchedule

> SourcesControllerGetSchedule200Response sourcesControllerGetSchedule(id)

Get source schedule

Retrieve the current cron schedule settings for a data source.

### Example

```ts
import {
  Configuration,
  SourcesApi,
} from '@workspace/api-client';
import type { SourcesControllerGetScheduleRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new SourcesApi();

  const body = {
    // string | Source unique identifier
    id: a1b2c3d4-e5f6-7890-abcd-ef1234567890,
  } satisfies SourcesControllerGetScheduleRequest;

  try {
    const data = await api.sourcesControllerGetSchedule(body);
    console.log(data);
  } catch (error) {
    console.error(error);
  }
}

// Run the test
example().catch(console.error);
```

### Parameters


| Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **id** | `string` | Source unique identifier | [Defaults to `undefined`] |

### Return type

[**SourcesControllerGetSchedule200Response**](SourcesControllerGetSchedule200Response.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | Schedule details |  -  |
| **404** | Source not found |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## sourcesControllerGetSource

> SourceResponseDto sourcesControllerGetSource(id, include)

Get source by ID

Retrieve detailed information about a specific data source.  A CUSTOM source\&#39;s notebook cells are NOT inlined by default: the whole program is many kilobytes and blows a response budget for a caller that wanted the variables. &#x60;config.required.notebook&#x60; comes back as &#x60;{ revision, cellCount, cellsOmitted: true }&#x60;. Pass &#x60;?include&#x3D;notebook&#x60; for the cells, or use GET /sources/{id}/notebook, which is what the editor uses.

### Example

```ts
import {
  Configuration,
  SourcesApi,
} from '@workspace/api-client';
import type { SourcesControllerGetSourceRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new SourcesApi();

  const body = {
    // string | Source unique identifier
    id: a1b2c3d4-e5f6-7890-abcd-ef1234567890,
    // string | Comma-separated extras to inline. Only \'notebook\' is recognised. (optional)
    include: notebook,
  } satisfies SourcesControllerGetSourceRequest;

  try {
    const data = await api.sourcesControllerGetSource(body);
    console.log(data);
  } catch (error) {
    console.error(error);
  }
}

// Run the test
example().catch(console.error);
```

### Parameters


| Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **id** | `string` | Source unique identifier | [Defaults to `undefined`] |
| **include** | `string` | Comma-separated extras to inline. Only \&#39;notebook\&#39; is recognised. | [Optional] [Defaults to `undefined`] |

### Return type

[**SourceResponseDto**](SourceResponseDto.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | Source details |  -  |
| **404** | Source not found |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## sourcesControllerListSources

> Array&lt;SourceResponseDto&gt; sourcesControllerListSources()

List all data sources

Retrieve a list of all registered data sources

### Example

```ts
import {
  Configuration,
  SourcesApi,
} from '@workspace/api-client';
import type { SourcesControllerListSourcesRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new SourcesApi();

  try {
    const data = await api.sourcesControllerListSources();
    console.log(data);
  } catch (error) {
    console.error(error);
  }
}

// Run the test
example().catch(console.error);
```

### Parameters

This endpoint does not need any parameter.

### Return type

[**Array&lt;SourceResponseDto&gt;**](SourceResponseDto.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | List of sources |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## sourcesControllerPurgeAssets

> PurgeSourceAssetsResponseDto sourcesControllerPurgeAssets(id, dryRun, notScannedSince, urnPrefix, namePrefix, assetKind, externalIdPrefix)

Retire a source\&#39;s assets — all of them, or a named subset

Permanently delete assets of the source, along with their findings, extractions, correlation values, signatures and chunks (all cascade via FK). Correlation fingerprints are recomputed in the background. Irreversible. Governed assets (an owner on them or their source) are never purged: they are kept and counted in keptGoverned.  With no query parameters this deletes EVERY asset of the source. The optional predicate exists for the case a scan can never resolve on its own: when a connector narrows its scope (one source split into two), the assets it used to produce stay behind forever, because retirement requires a run that covered the whole scope and found them gone — and a rotating-sample connector never has one. Pass dryRun&#x3D;true first to see what a predicate would take with it.

### Example

```ts
import {
  Configuration,
  SourcesApi,
} from '@workspace/api-client';
import type { SourcesControllerPurgeAssetsRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new SourcesApi();

  const body = {
    // string | Source unique identifier
    id: a1b2c3d4-e5f6-7890-abcd-ef1234567890,
    // any | Report what matches and delete nothing. (optional)
    dryRun: ...,
    // any | ISO-8601 timestamp; matches assets last discovered before it (falling back to lastScannedAt when lastDiscoveredAt is empty). (optional)
    notScannedSince: ...,
    // any (optional)
    urnPrefix: ...,
    // any (optional)
    namePrefix: ...,
    // any | Catalog kind: record | document | page | file | table. (optional)
    assetKind: ...,
    // any | Connector-assigned id prefix (metadata.external_id), e.g. \'fin-\'. (optional)
    externalIdPrefix: ...,
  } satisfies SourcesControllerPurgeAssetsRequest;

  try {
    const data = await api.sourcesControllerPurgeAssets(body);
    console.log(data);
  } catch (error) {
    console.error(error);
  }
}

// Run the test
example().catch(console.error);
```

### Parameters


| Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **id** | `string` | Source unique identifier | [Defaults to `undefined`] |
| **dryRun** | `any` | Report what matches and delete nothing. | [Optional] [Defaults to `undefined`] |
| **notScannedSince** | `any` | ISO-8601 timestamp; matches assets last discovered before it (falling back to lastScannedAt when lastDiscoveredAt is empty). | [Optional] [Defaults to `undefined`] |
| **urnPrefix** | `any` |  | [Optional] [Defaults to `undefined`] |
| **namePrefix** | `any` |  | [Optional] [Defaults to `undefined`] |
| **assetKind** | `any` | Catalog kind: record | document | page | file | table. | [Optional] [Defaults to `undefined`] |
| **externalIdPrefix** | `any` | Connector-assigned id prefix (metadata.external_id), e.g. \&#39;fin-\&#39;. | [Optional] [Defaults to `undefined`] |

### Return type

[**PurgeSourceAssetsResponseDto**](PurgeSourceAssetsResponseDto.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | What was deleted (or would be), plus the predicate the server understood |  -  |
| **404** | Source not found |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## sourcesControllerPurgeFindings

> sourcesControllerPurgeFindings(id)

Purge all findings of a data source

Permanently delete every finding of the source (all statuses, including resolved and false-positive). Case evidence snapshots survive; correlation fingerprints are recomputed in the background. Irreversible.

### Example

```ts
import {
  Configuration,
  SourcesApi,
} from '@workspace/api-client';
import type { SourcesControllerPurgeFindingsRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new SourcesApi();

  const body = {
    // string | Source unique identifier
    id: a1b2c3d4-e5f6-7890-abcd-ef1234567890,
  } satisfies SourcesControllerPurgeFindingsRequest;

  try {
    const data = await api.sourcesControllerPurgeFindings(body);
    console.log(data);
  } catch (error) {
    console.error(error);
  }
}

// Run the test
example().catch(console.error);
```

### Parameters


| Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **id** | `string` | Source unique identifier | [Defaults to `undefined`] |

### Return type

`void` (Empty response body)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: Not defined


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | Findings purged; returns the number of deleted findings |  -  |
| **404** | Source not found |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## sourcesControllerStartConnectionTest

> ConnectionTestStatusDto sourcesControllerStartConnectionTest(id)

Start a source connection test without waiting for it

Returns immediately with status RUNNING; poll GET /sources/{id}/test for the answer. Use this rather than POST /sources/{id}/test wherever the test may be slow to start: on Kubernetes the test pod queues behind running scans, and one measured test returned after 422.5 s of which 3 s was the test itself. A second call while a test is already running joins that test instead of starting another.

### Example

```ts
import {
  Configuration,
  SourcesApi,
} from '@workspace/api-client';
import type { SourcesControllerStartConnectionTestRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new SourcesApi();

  const body = {
    // string | Source unique identifier
    id: id_example,
  } satisfies SourcesControllerStartConnectionTestRequest;

  try {
    const data = await api.sourcesControllerStartConnectionTest(body);
    console.log(data);
  } catch (error) {
    console.error(error);
  }
}

// Run the test
example().catch(console.error);
```

### Parameters


| Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **id** | `string` | Source unique identifier | [Defaults to `undefined`] |

### Return type

[**ConnectionTestStatusDto**](ConnectionTestStatusDto.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **202** | Connection test started (or already running) |  -  |
| **404** | Source not found |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## sourcesControllerStartRun

> SourceResponseDto sourcesControllerStartRun(id)

Start a new ingestion run

Initiate a new data ingestion run for the specified source. This creates a new run ID and sets the runner status to PENDING.

### Example

```ts
import {
  Configuration,
  SourcesApi,
} from '@workspace/api-client';
import type { SourcesControllerStartRunRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new SourcesApi();

  const body = {
    // string | Source unique identifier
    id: a1b2c3d4-e5f6-7890-abcd-ef1234567890,
  } satisfies SourcesControllerStartRunRequest;

  try {
    const data = await api.sourcesControllerStartRun(body);
    console.log(data);
  } catch (error) {
    console.error(error);
  }
}

// Run the test
example().catch(console.error);
```

### Parameters


| Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **id** | `string` | Source unique identifier | [Defaults to `undefined`] |

### Return type

[**SourceResponseDto**](SourceResponseDto.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | Run started successfully |  -  |
| **404** | Source not found |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## sourcesControllerTestConnection

> TestConnectionResponseDto sourcesControllerTestConnection(id)

Test source connection

Runs a lightweight CLI connection test for the specified source.

### Example

```ts
import {
  Configuration,
  SourcesApi,
} from '@workspace/api-client';
import type { SourcesControllerTestConnectionRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new SourcesApi();

  const body = {
    // string | Source unique identifier
    id: a1b2c3d4-e5f6-7890-abcd-ef1234567890,
  } satisfies SourcesControllerTestConnectionRequest;

  try {
    const data = await api.sourcesControllerTestConnection(body);
    console.log(data);
  } catch (error) {
    console.error(error);
  }
}

// Run the test
example().catch(console.error);
```

### Parameters


| Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **id** | `string` | Source unique identifier | [Defaults to `undefined`] |

### Return type

[**TestConnectionResponseDto**](TestConnectionResponseDto.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | Connection test completed |  -  |
| **404** | Source not found |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## sourcesControllerUpdateSource

> SourceResponseDto sourcesControllerUpdateSource(id, updateSourceDto)

Update a data source

Update the configuration and/or name of an existing data source

### Example

```ts
import {
  Configuration,
  SourcesApi,
} from '@workspace/api-client';
import type { SourcesControllerUpdateSourceRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new SourcesApi();

  const body = {
    // string | Source unique identifier
    id: a1b2c3d4-e5f6-7890-abcd-ef1234567890,
    // UpdateSourceDto
    updateSourceDto: {"config":{"type":"CONFLUENCE","required":{"base_url":"https://updated-domain.atlassian.net","account_email":"bot@your-company.com"},"masked":{"api_token":"updated-api-token"},"optional":{"content":{"include_attachments":false}},"sampling":{"strategy":"RANDOM","limit":25}}},
  } satisfies SourcesControllerUpdateSourceRequest;

  try {
    const data = await api.sourcesControllerUpdateSource(body);
    console.log(data);
  } catch (error) {
    console.error(error);
  }
}

// Run the test
example().catch(console.error);
```

### Parameters


| Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **id** | `string` | Source unique identifier | [Defaults to `undefined`] |
| **updateSourceDto** | [UpdateSourceDto](UpdateSourceDto.md) |  | |

### Return type

[**SourceResponseDto**](SourceResponseDto.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: `application/json`
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | Source successfully updated |  -  |
| **400** | Invalid request - validation failed |  -  |
| **404** | Source not found |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## sourcesControllerUpdateStatus

> SourceResponseDto sourcesControllerUpdateStatus(id, sourcesControllerUpdateStatusRequest)

Update runner status

Compatibility wrapper that updates the current runner for a source. Only terminal statuses are allowed.

### Example

```ts
import {
  Configuration,
  SourcesApi,
} from '@workspace/api-client';
import type { SourcesControllerUpdateStatusOperationRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new SourcesApi();

  const body = {
    // string | Source unique identifier
    id: a1b2c3d4-e5f6-7890-abcd-ef1234567890,
    // SourcesControllerUpdateStatusRequest
    sourcesControllerUpdateStatusRequest: {"status":"RUNNING"},
  } satisfies SourcesControllerUpdateStatusOperationRequest;

  try {
    const data = await api.sourcesControllerUpdateStatus(body);
    console.log(data);
  } catch (error) {
    console.error(error);
  }
}

// Run the test
example().catch(console.error);
```

### Parameters


| Name | Type | Description  | Notes |
|------------- | ------------- | ------------- | -------------|
| **id** | `string` | Source unique identifier | [Defaults to `undefined`] |
| **sourcesControllerUpdateStatusRequest** | [SourcesControllerUpdateStatusRequest](SourcesControllerUpdateStatusRequest.md) |  | |

### Return type

[**SourceResponseDto**](SourceResponseDto.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: `application/json`
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | Status updated successfully |  -  |
| **400** | Invalid status value |  -  |
| **404** | Source not found |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)

