# AssetsApi

All URIs are relative to *http://localhost*

| Method | HTTP request | Description |
|------------- | ------------- | -------------|
| [**assetsControllerGetAsset**](AssetsApi.md#assetscontrollergetasset) | **GET** /assets/{id} | Get asset by ID |
| [**assetsControllerGetReferencingFindings**](AssetsApi.md#assetscontrollergetreferencingfindings) | **GET** /assets/{id}/referencing-findings | Findings recorded on assets that point at this one |
| [**searchAssetsControllerExportAssets**](AssetsApi.md#searchassetscontrollerexportassets) | **GET** /search/assets/export | Export assets (with findings) as CSV |
| [**searchAssetsControllerExportFindings**](AssetsApi.md#searchassetscontrollerexportfindings) | **GET** /search/findings/export | Export findings as CSV |
| [**searchAssetsControllerOverview**](AssetsApi.md#searchassetscontrolleroverview) | **GET** /search/assets/overview | The assets page cards |
| [**searchAssetsControllerQuickSearch**](AssetsApi.md#searchassetscontrollerquicksearch) | **POST** /search/quick | Search as you type |
| [**searchAssetsControllerSchemas**](AssetsApi.md#searchassetscontrollerschemas) | **GET** /search/assets/schemas | The schemas assets live in |
| [**searchAssetsControllerSearchAssets**](AssetsApi.md#searchassetscontrollersearchassets) | **POST** /search/assets | Search assets with findings |
| [**searchAssetsControllerSearchAssetsCharts**](AssetsApi.md#searchassetscontrollersearchassetscharts) | **POST** /search/assets/charts | Search assets charts overview |
| [**searchAssetsControllerSearchFindings**](AssetsApi.md#searchassetscontrollersearchfindings) | **POST** /search/findings | Search findings |
| [**searchAssetsControllerSearchFindingsCharts**](AssetsApi.md#searchassetscontrollersearchfindingscharts) | **POST** /search/findings/charts | Findings charts overview |
| [**searchAssetsControllerSearchFindingsCustomDetectors**](AssetsApi.md#searchassetscontrollersearchfindingscustomdetectors) | **POST** /search/findings/custom-detectors | List custom detector filter options |
| [**sourceAssetsControllerBulkIngest**](AssetsApi.md#sourceassetscontrollerbulkingest) | **POST** /sources/{sourceId}/assets/bulk | Bulk ingest assets |
| [**sourceAssetsControllerFinalizeIngest**](AssetsApi.md#sourceassetscontrollerfinalizeingest) | **POST** /sources/{sourceId}/assets/finalize | Finalize ingest run |
| [**sourceAssetsControllerListSourceAssets**](AssetsApi.md#sourceassetscontrollerlistsourceassets) | **GET** /sources/{sourceId}/assets | List assets for a source |



## assetsControllerGetAsset

> AssetListItemDto assetsControllerGetAsset(id)

Get asset by ID

Retrieve detailed information about a specific asset

### Example

```ts
import {
  Configuration,
  AssetsApi,
} from '@workspace/api-client';
import type { AssetsControllerGetAssetRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new AssetsApi();

  const body = {
    // string | Asset unique identifier (deterministic UUID)
    id: a1b2c3d4-e5f6-7890-abcd-ef1234567890,
  } satisfies AssetsControllerGetAssetRequest;

  try {
    const data = await api.assetsControllerGetAsset(body);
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
| **id** | `string` | Asset unique identifier (deterministic UUID) | [Defaults to `undefined`] |

### Return type

[**AssetListItemDto**](AssetListItemDto.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | Asset details |  -  |
| **404** | Asset not found |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## assetsControllerGetReferencingFindings

> ReferencingFindingsResponseDto assetsControllerGetReferencingFindings(id, limit)

Findings recorded on assets that point at this one

An integrity check or a derived profile is its own asset that references the thing it is about, so the subject\&#39;s own Findings tab can be empty while a finding points straight at it. Incoming asset-to-asset edges only, worst severity first, unresolved only.

### Example

```ts
import {
  Configuration,
  AssetsApi,
} from '@workspace/api-client';
import type { AssetsControllerGetReferencingFindingsRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new AssetsApi();

  const body = {
    // string | Asset unique identifier
    id: id_example,
    // number | Findings to return, 1–200. Defaults to 50. (optional)
    limit: 8.14,
  } satisfies AssetsControllerGetReferencingFindingsRequest;

  try {
    const data = await api.assetsControllerGetReferencingFindings(body);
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
| **id** | `string` | Asset unique identifier | [Defaults to `undefined`] |
| **limit** | `number` | Findings to return, 1–200. Defaults to 50. | [Optional] [Defaults to `undefined`] |

### Return type

[**ReferencingFindingsResponseDto**](ReferencingFindingsResponseDto.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** |  |  -  |
| **404** | Asset not found |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## searchAssetsControllerExportAssets

> Blob searchAssetsControllerExportAssets(assetSearch, assetSourceId, assetStatus, assetSourceType, findingDetectorType, findingSeverity, findingStatus, findingIncludeResolved, excludeFindings, includeAssetsWithoutFindings)

Export assets (with findings) as CSV

Streams assets matching the current filters as a CSV download. One row per asset-finding.

### Example

```ts
import {
  Configuration,
  AssetsApi,
} from '@workspace/api-client';
import type { SearchAssetsControllerExportAssetsRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new AssetsApi();

  const body = {
    // string | Search asset name / url / hash (optional)
    assetSearch: assetSearch_example,
    // string | Single source id filter (optional)
    assetSourceId: assetSourceId_example,
    // Array<'NEW' | 'UPDATED' | 'UNCHANGED' | 'DELETED'> (optional)
    assetStatus: ...,
    // Array<'JIRA' | 'CONFLUENCE' | 'CROWD' | 'BITBUCKET' | 'SERVICEDESK' | 'XRAY' | 'GOOGLE_DRIVE' | 'GOOGLE_SHEETS' | 'GOOGLE_DOCS' | 'GOOGLE_SLIDES' | 'S3_COMPATIBLE_STORAGE' | 'AZURE_BLOB_STORAGE' | 'GOOGLE_CLOUD_STORAGE' | 'POSTGRESQL' | 'MYSQL' | 'MSSQL' | 'ORACLE' | 'HIVE' | 'DATABRICKS' | 'SNOWFLAKE' | 'DREMIO' | 'MONGODB' | 'NEO4J' | 'POWERBI' | 'TABLEAU' | 'KAFKA' | 'ELASTICSEARCH' | 'OPENSEARCH' | 'MEILISEARCH' | 'LOCAL_FOLDER' | 'MICROSOFT_365' | 'GOOGLE_WORKSPACE' | 'DROPBOX' | 'HUGGING_FACE' | 'GIT' | 'SANDBOX' | 'ICEBERG_REST' | 'DUCKLAKE' | 'TRINO' | 'ODBC' | 'ATHENA' | 'BIGQUERY' | 'REDSHIFT' | 'CUSTOM' | 'SALESFORCE' | 'HUBSPOT' | 'DYNAMICS_365' | 'ATTIO' | 'DELTA_SHARING' | 'SHARED_DATASET'> (optional)
    assetSourceType: ...,
    // Array<'SECRETS' | 'PII' | 'YARA' | 'BROKEN_LINKS' | 'CODE_SECURITY' | 'CUSTOM' | 'QUALITY'> (optional)
    findingDetectorType: ...,
    // Array<'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFO'> (optional)
    findingSeverity: ...,
    // Array<'OPEN' | 'FALSE_POSITIVE' | 'RESOLVED' | 'IGNORED'> (optional)
    findingStatus: ...,
    // boolean (optional)
    findingIncludeResolved: true,
    // boolean (optional)
    excludeFindings: true,
    // boolean (optional)
    includeAssetsWithoutFindings: true,
  } satisfies SearchAssetsControllerExportAssetsRequest;

  try {
    const data = await api.searchAssetsControllerExportAssets(body);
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
| **assetSearch** | `string` | Search asset name / url / hash | [Optional] [Defaults to `undefined`] |
| **assetSourceId** | `string` | Single source id filter | [Optional] [Defaults to `undefined`] |
| **assetStatus** | `NEW`, `UPDATED`, `UNCHANGED`, `DELETED` |  | [Optional] [Enum: NEW, UPDATED, UNCHANGED, DELETED] |
| **assetSourceType** | `JIRA`, `CONFLUENCE`, `CROWD`, `BITBUCKET`, `SERVICEDESK`, `XRAY`, `GOOGLE_DRIVE`, `GOOGLE_SHEETS`, `GOOGLE_DOCS`, `GOOGLE_SLIDES`, `S3_COMPATIBLE_STORAGE`, `AZURE_BLOB_STORAGE`, `GOOGLE_CLOUD_STORAGE`, `POSTGRESQL`, `MYSQL`, `MSSQL`, `ORACLE`, `HIVE`, `DATABRICKS`, `SNOWFLAKE`, `DREMIO`, `MONGODB`, `NEO4J`, `POWERBI`, `TABLEAU`, `KAFKA`, `ELASTICSEARCH`, `OPENSEARCH`, `MEILISEARCH`, `LOCAL_FOLDER`, `MICROSOFT_365`, `GOOGLE_WORKSPACE`, `DROPBOX`, `HUGGING_FACE`, `GIT`, `SANDBOX`, `ICEBERG_REST`, `DUCKLAKE`, `TRINO`, `ODBC`, `ATHENA`, `BIGQUERY`, `REDSHIFT`, `CUSTOM`, `SALESFORCE`, `HUBSPOT`, `DYNAMICS_365`, `ATTIO`, `DELTA_SHARING`, `SHARED_DATASET` |  | [Optional] [Enum: JIRA, CONFLUENCE, CROWD, BITBUCKET, SERVICEDESK, XRAY, GOOGLE_DRIVE, GOOGLE_SHEETS, GOOGLE_DOCS, GOOGLE_SLIDES, S3_COMPATIBLE_STORAGE, AZURE_BLOB_STORAGE, GOOGLE_CLOUD_STORAGE, POSTGRESQL, MYSQL, MSSQL, ORACLE, HIVE, DATABRICKS, SNOWFLAKE, DREMIO, MONGODB, NEO4J, POWERBI, TABLEAU, KAFKA, ELASTICSEARCH, OPENSEARCH, MEILISEARCH, LOCAL_FOLDER, MICROSOFT_365, GOOGLE_WORKSPACE, DROPBOX, HUGGING_FACE, GIT, SANDBOX, ICEBERG_REST, DUCKLAKE, TRINO, ODBC, ATHENA, BIGQUERY, REDSHIFT, CUSTOM, SALESFORCE, HUBSPOT, DYNAMICS_365, ATTIO, DELTA_SHARING, SHARED_DATASET] |
| **findingDetectorType** | `SECRETS`, `PII`, `YARA`, `BROKEN_LINKS`, `CODE_SECURITY`, `CUSTOM`, `QUALITY` |  | [Optional] [Enum: SECRETS, PII, YARA, BROKEN_LINKS, CODE_SECURITY, CUSTOM, QUALITY] |
| **findingSeverity** | `CRITICAL`, `HIGH`, `MEDIUM`, `LOW`, `INFO` |  | [Optional] [Enum: CRITICAL, HIGH, MEDIUM, LOW, INFO] |
| **findingStatus** | `OPEN`, `FALSE_POSITIVE`, `RESOLVED`, `IGNORED` |  | [Optional] [Enum: OPEN, FALSE_POSITIVE, RESOLVED, IGNORED] |
| **findingIncludeResolved** | `boolean` |  | [Optional] [Defaults to `false`] |
| **excludeFindings** | `boolean` |  | [Optional] [Defaults to `false`] |
| **includeAssetsWithoutFindings** | `boolean` |  | [Optional] [Defaults to `false`] |

### Return type

**Blob**

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `text/csv`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | CSV stream of assets |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## searchAssetsControllerExportFindings

> Blob searchAssetsControllerExportFindings(search, sourceId, detectorType, customDetectorKey, findingType, category, severity, status, includeResolved)

Export findings as CSV

Streams all findings matching the current filters as a CSV download.

### Example

```ts
import {
  Configuration,
  AssetsApi,
} from '@workspace/api-client';
import type { SearchAssetsControllerExportFindingsRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new AssetsApi();

  const body = {
    // string (optional)
    search: search_example,
    // Array<string> (optional)
    sourceId: ...,
    // Array<'SECRETS' | 'PII' | 'YARA' | 'BROKEN_LINKS' | 'CODE_SECURITY' | 'CUSTOM' | 'QUALITY'> (optional)
    detectorType: ...,
    // Array<string> (optional)
    customDetectorKey: ...,
    // Array<string> (optional)
    findingType: ...,
    // Array<string> (optional)
    category: ...,
    // Array<'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFO'> (optional)
    severity: ...,
    // Array<'OPEN' | 'FALSE_POSITIVE' | 'RESOLVED' | 'IGNORED'> (optional)
    status: ...,
    // boolean (optional)
    includeResolved: true,
  } satisfies SearchAssetsControllerExportFindingsRequest;

  try {
    const data = await api.searchAssetsControllerExportFindings(body);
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
| **search** | `string` |  | [Optional] [Defaults to `undefined`] |
| **sourceId** | `Array<string>` |  | [Optional] |
| **detectorType** | `SECRETS`, `PII`, `YARA`, `BROKEN_LINKS`, `CODE_SECURITY`, `CUSTOM`, `QUALITY` |  | [Optional] [Enum: SECRETS, PII, YARA, BROKEN_LINKS, CODE_SECURITY, CUSTOM, QUALITY] |
| **customDetectorKey** | `Array<string>` |  | [Optional] |
| **findingType** | `Array<string>` |  | [Optional] |
| **category** | `Array<string>` |  | [Optional] |
| **severity** | `CRITICAL`, `HIGH`, `MEDIUM`, `LOW`, `INFO` |  | [Optional] [Enum: CRITICAL, HIGH, MEDIUM, LOW, INFO] |
| **status** | `OPEN`, `FALSE_POSITIVE`, `RESOLVED`, `IGNORED` |  | [Optional] [Enum: OPEN, FALSE_POSITIVE, RESOLVED, IGNORED] |
| **includeResolved** | `boolean` |  | [Optional] [Defaults to `false`] |

### Return type

**Blob**

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `text/csv`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | CSV stream of findings |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## searchAssetsControllerOverview

> AssetsOverviewDto searchAssetsControllerOverview()

The assets page cards

Raw scanned assets, governed ones (and the access requests waiting for you), shared datasets — the numbers of the three tabs, in one cheap read.

### Example

```ts
import {
  Configuration,
  AssetsApi,
} from '@workspace/api-client';
import type { SearchAssetsControllerOverviewRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new AssetsApi();

  try {
    const data = await api.searchAssetsControllerOverview();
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

[**AssetsOverviewDto**](AssetsOverviewDto.md)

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


## searchAssetsControllerQuickSearch

> QuickSearchResponseDto searchAssetsControllerQuickSearch(quickSearchRequestDto)

Search as you type

A few assets (by name) and findings (by content, whole words and their prefixes) for pickers and palettes. Bounded and cheap on large workspaces: no totals, a per-query time budget, and &#x60;truncated&#x60; when that budget ran out.

### Example

```ts
import {
  Configuration,
  AssetsApi,
} from '@workspace/api-client';
import type { SearchAssetsControllerQuickSearchRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new AssetsApi();

  const body = {
    // QuickSearchRequestDto
    quickSearchRequestDto: ...,
  } satisfies SearchAssetsControllerQuickSearchRequest;

  try {
    const data = await api.searchAssetsControllerQuickSearch(body);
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
| **quickSearchRequestDto** | [QuickSearchRequestDto](QuickSearchRequestDto.md) |  | |

### Return type

[**QuickSearchResponseDto**](QuickSearchResponseDto.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: `application/json`
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** |  |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## searchAssetsControllerSchemas

> Array&lt;AssetSchemaOptionDto&gt; searchAssetsControllerSchemas(sourceId)

The schemas assets live in

Each source\&#39;s schemas and how many scanned assets each holds (null: assets with no schema), for the asset list\&#39;s schema filter. Read from an index.

### Example

```ts
import {
  Configuration,
  AssetsApi,
} from '@workspace/api-client';
import type { SearchAssetsControllerSchemasRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new AssetsApi();

  const body = {
    // string (optional)
    sourceId: sourceId_example,
  } satisfies SearchAssetsControllerSchemasRequest;

  try {
    const data = await api.searchAssetsControllerSchemas(body);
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
| **sourceId** | `string` |  | [Optional] [Defaults to `undefined`] |

### Return type

[**Array&lt;AssetSchemaOptionDto&gt;**](AssetSchemaOptionDto.md)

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


## searchAssetsControllerSearchAssets

> SearchAssetsResponseDto searchAssetsControllerSearchAssets(searchAssetsRequestDto)

Search assets with findings

Search paginated assets and their matching findings with nested body filters.

### Example

```ts
import {
  Configuration,
  AssetsApi,
} from '@workspace/api-client';
import type { SearchAssetsControllerSearchAssetsRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new AssetsApi();

  const body = {
    // SearchAssetsRequestDto
    searchAssetsRequestDto: ...,
  } satisfies SearchAssetsControllerSearchAssetsRequest;

  try {
    const data = await api.searchAssetsControllerSearchAssets(body);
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
| **searchAssetsRequestDto** | [SearchAssetsRequestDto](SearchAssetsRequestDto.md) |  | |

### Return type

[**SearchAssetsResponseDto**](SearchAssetsResponseDto.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: `application/json`
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | Search results containing assets with findings |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## searchAssetsControllerSearchAssetsCharts

> SearchAssetsChartsResponseDto searchAssetsControllerSearchAssetsCharts(searchAssetsChartsRequestDto)

Search assets charts overview

Returns dashboard totals and chart datasets for assets in a single response.

### Example

```ts
import {
  Configuration,
  AssetsApi,
} from '@workspace/api-client';
import type { SearchAssetsControllerSearchAssetsChartsRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new AssetsApi();

  const body = {
    // SearchAssetsChartsRequestDto
    searchAssetsChartsRequestDto: ...,
  } satisfies SearchAssetsControllerSearchAssetsChartsRequest;

  try {
    const data = await api.searchAssetsControllerSearchAssetsCharts(body);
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
| **searchAssetsChartsRequestDto** | [SearchAssetsChartsRequestDto](SearchAssetsChartsRequestDto.md) |  | |

### Return type

[**SearchAssetsChartsResponseDto**](SearchAssetsChartsResponseDto.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: `application/json`
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | Chart overview containing totals and top lists |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## searchAssetsControllerSearchFindings

> SearchFindingsResponseDto searchAssetsControllerSearchFindings(searchFindingsRequestDto)

Search findings

Search paginated findings with nested body filters and server-side text search.

### Example

```ts
import {
  Configuration,
  AssetsApi,
} from '@workspace/api-client';
import type { SearchAssetsControllerSearchFindingsRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new AssetsApi();

  const body = {
    // SearchFindingsRequestDto
    searchFindingsRequestDto: ...,
  } satisfies SearchAssetsControllerSearchFindingsRequest;

  try {
    const data = await api.searchAssetsControllerSearchFindings(body);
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
| **searchFindingsRequestDto** | [SearchFindingsRequestDto](SearchFindingsRequestDto.md) |  | |

### Return type

[**SearchFindingsResponseDto**](SearchFindingsResponseDto.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: `application/json`
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | Search results containing findings |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## searchAssetsControllerSearchFindingsCharts

> SearchFindingsChartsResponseDto searchAssetsControllerSearchFindingsCharts(searchFindingsChartsRequestDto)

Findings charts overview

Returns totals, severity timeline, and top assets for findings in a single response.

### Example

```ts
import {
  Configuration,
  AssetsApi,
} from '@workspace/api-client';
import type { SearchAssetsControllerSearchFindingsChartsRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new AssetsApi();

  const body = {
    // SearchFindingsChartsRequestDto
    searchFindingsChartsRequestDto: ...,
  } satisfies SearchAssetsControllerSearchFindingsChartsRequest;

  try {
    const data = await api.searchAssetsControllerSearchFindingsCharts(body);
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
| **searchFindingsChartsRequestDto** | [SearchFindingsChartsRequestDto](SearchFindingsChartsRequestDto.md) |  | |

### Return type

[**SearchFindingsChartsResponseDto**](SearchFindingsChartsResponseDto.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: `application/json`
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | Chart overview containing totals, timeline and top assets |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## searchAssetsControllerSearchFindingsCustomDetectors

> Array&lt;SearchFindingsCustomDetectorOptionDto&gt; searchAssetsControllerSearchFindingsCustomDetectors(searchFindingsRequestDto)

List custom detector filter options

Returns custom detector key/name options with counts for findings filters.

### Example

```ts
import {
  Configuration,
  AssetsApi,
} from '@workspace/api-client';
import type { SearchAssetsControllerSearchFindingsCustomDetectorsRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new AssetsApi();

  const body = {
    // SearchFindingsRequestDto
    searchFindingsRequestDto: ...,
  } satisfies SearchAssetsControllerSearchFindingsCustomDetectorsRequest;

  try {
    const data = await api.searchAssetsControllerSearchFindingsCustomDetectors(body);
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
| **searchFindingsRequestDto** | [SearchFindingsRequestDto](SearchFindingsRequestDto.md) |  | |

### Return type

[**Array&lt;SearchFindingsCustomDetectorOptionDto&gt;**](SearchFindingsCustomDetectorOptionDto.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: `application/json`
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | Custom detector options |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## sourceAssetsControllerBulkIngest

> SourceAssetsControllerBulkIngest201Response sourceAssetsControllerBulkIngest(sourceId, bulkIngestAssetsDto)

Bulk ingest assets

Ingest multiple assets at once for a specific source and run. Assets are upserted based on deterministic IDs.

### Example

```ts
import {
  Configuration,
  AssetsApi,
} from '@workspace/api-client';
import type { SourceAssetsControllerBulkIngestRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new AssetsApi();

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
  AssetsApi,
} from '@workspace/api-client';
import type { SourceAssetsControllerFinalizeIngestRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new AssetsApi();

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
  AssetsApi,
} from '@workspace/api-client';
import type { SourceAssetsControllerListSourceAssetsRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new AssetsApi();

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

