# CorrelationApi

All URIs are relative to *http://localhost*

| Method | HTTP request | Description |
|------------- | ------------- | -------------|
| [**correlationControllerAddExclusion**](CorrelationApi.md#correlationcontrolleraddexclusion) | **POST** /correlation/exclusions | Add an exclusion rule (ignore noisy values) and recompute |
| [**correlationControllerCaseAction**](CorrelationApi.md#correlationcontrollercaseaction) | **POST** /correlation/case-action | Create an incident (or add to one) from assets selected in the fingerprints graph |
| [**correlationControllerGetConfig**](CorrelationApi.md#correlationcontrollergetconfig) | **GET** /correlation/config | Duplicate settings: what counts as a match, thresholds, label weights |
| [**correlationControllerGraph**](CorrelationApi.md#correlationcontrollergraph) | **GET** /correlation/graph | Correlation (\&quot;evidence fingerprints\&quot;) graph for ONE asset or ONE source |
| [**correlationControllerOccurrences**](CorrelationApi.md#correlationcontrolleroccurrences) | **GET** /findings/occurrences | Where else a normalized finding value appears (reverse index) |
| [**correlationControllerPair**](CorrelationApi.md#correlationcontrollerpair) | **GET** /correlation/pairs/{aId}/{bId} | Why two assets match: the score, its breakdown, their lineage |
| [**correlationControllerRecompute**](CorrelationApi.md#correlationcontrollerrecompute) | **POST** /assets/{id}/recompute-correlation | Recompute correlation for a single asset (on demand) |
| [**correlationControllerRecomputeAll**](CorrelationApi.md#correlationcontrollerrecomputeall) | **POST** /correlation/recompute | Check every asset for duplicates again, in the background |
| [**correlationControllerRemoveExclusion**](CorrelationApi.md#correlationcontrollerremoveexclusion) | **DELETE** /correlation/exclusions/{id} | Remove an exclusion rule and recompute |
| [**correlationControllerStatus**](CorrelationApi.md#correlationcontrollerstatus) | **GET** /correlation/status | How many duplicates there are and when they were last checked |
| [**correlationControllerUpdateConfig**](CorrelationApi.md#correlationcontrollerupdateconfig) | **PUT** /correlation/config | Update duplicate settings and schedule a full recompute |



## correlationControllerAddExclusion

> CorrelationConfigResponseDto correlationControllerAddExclusion(addExclusionDto)

Add an exclusion rule (ignore noisy values) and recompute

### Example

```ts
import {
  Configuration,
  CorrelationApi,
} from '@workspace/api-client';
import type { CorrelationControllerAddExclusionRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new CorrelationApi();

  const body = {
    // AddExclusionDto
    addExclusionDto: ...,
  } satisfies CorrelationControllerAddExclusionRequest;

  try {
    const data = await api.correlationControllerAddExclusion(body);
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
| **addExclusionDto** | [AddExclusionDto](AddExclusionDto.md) |  | |

### Return type

[**CorrelationConfigResponseDto**](CorrelationConfigResponseDto.md)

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


## correlationControllerCaseAction

> CaseActionResponseDto correlationControllerCaseAction(caseActionRequestDto)

Create an incident (or add to one) from assets selected in the fingerprints graph

### Example

```ts
import {
  Configuration,
  CorrelationApi,
} from '@workspace/api-client';
import type { CorrelationControllerCaseActionRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new CorrelationApi();

  const body = {
    // CaseActionRequestDto
    caseActionRequestDto: ...,
  } satisfies CorrelationControllerCaseActionRequest;

  try {
    const data = await api.correlationControllerCaseAction(body);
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
| **caseActionRequestDto** | [CaseActionRequestDto](CaseActionRequestDto.md) |  | |

### Return type

[**CaseActionResponseDto**](CaseActionResponseDto.md)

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


## correlationControllerGetConfig

> CorrelationConfigResponseDto correlationControllerGetConfig()

Duplicate settings: what counts as a match, thresholds, label weights

### Example

```ts
import {
  Configuration,
  CorrelationApi,
} from '@workspace/api-client';
import type { CorrelationControllerGetConfigRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new CorrelationApi();

  try {
    const data = await api.correlationControllerGetConfig();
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

[**CorrelationConfigResponseDto**](CorrelationConfigResponseDto.md)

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


## correlationControllerGraph

> CorrelationGraphResponseDto correlationControllerGraph(assetId, sourceId)

Correlation (\&quot;evidence fingerprints\&quot;) graph for ONE asset or ONE source

Always scoped. The unscoped whole-corpus graph was removed along with the canvas it fed: it assembled every cluster in the namespace on every request, which is what made the fingerprints page slow. Explore draws matching pairs across the workspace, bounded.

### Example

```ts
import {
  Configuration,
  CorrelationApi,
} from '@workspace/api-client';
import type { CorrelationControllerGraphRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new CorrelationApi();

  const body = {
    // string | Scope to one asset\'s identity cluster (optional)
    assetId: assetId_example,
    // string | Scope to clusters touching this source (external flagged) (optional)
    sourceId: sourceId_example,
  } satisfies CorrelationControllerGraphRequest;

  try {
    const data = await api.correlationControllerGraph(body);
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
| **assetId** | `string` | Scope to one asset\&#39;s identity cluster | [Optional] [Defaults to `undefined`] |
| **sourceId** | `string` | Scope to clusters touching this source (external flagged) | [Optional] [Defaults to `undefined`] |

### Return type

[**CorrelationGraphResponseDto**](CorrelationGraphResponseDto.md)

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


## correlationControllerOccurrences

> ValueOccurrencesResponseDto correlationControllerOccurrences(label, value, valueHash)

Where else a normalized finding value appears (reverse index)

### Example

```ts
import {
  Configuration,
  CorrelationApi,
} from '@workspace/api-client';
import type { CorrelationControllerOccurrencesRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new CorrelationApi();

  const body = {
    // string (optional)
    label: label_example,
    // string (optional)
    value: value_example,
    // string (optional)
    valueHash: valueHash_example,
  } satisfies CorrelationControllerOccurrencesRequest;

  try {
    const data = await api.correlationControllerOccurrences(body);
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
| **label** | `string` |  | [Optional] [Defaults to `undefined`] |
| **value** | `string` |  | [Optional] [Defaults to `undefined`] |
| **valueHash** | `string` |  | [Optional] [Defaults to `undefined`] |

### Return type

[**ValueOccurrencesResponseDto**](ValueOccurrencesResponseDto.md)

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


## correlationControllerPair

> AssetPairResponseDto correlationControllerPair(aId, bId)

Why two assets match: the score, its breakdown, their lineage

### Example

```ts
import {
  Configuration,
  CorrelationApi,
} from '@workspace/api-client';
import type { CorrelationControllerPairRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new CorrelationApi();

  const body = {
    // string
    aId: aId_example,
    // string
    bId: bId_example,
  } satisfies CorrelationControllerPairRequest;

  try {
    const data = await api.correlationControllerPair(body);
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
| **aId** | `string` |  | [Defaults to `undefined`] |
| **bId** | `string` |  | [Defaults to `undefined`] |

### Return type

[**AssetPairResponseDto**](AssetPairResponseDto.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** |  |  -  |
| **404** | The two assets do not match |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## correlationControllerRecompute

> RecomputeCorrelationResponseDto correlationControllerRecompute(id)

Recompute correlation for a single asset (on demand)

### Example

```ts
import {
  Configuration,
  CorrelationApi,
} from '@workspace/api-client';
import type { CorrelationControllerRecomputeRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new CorrelationApi();

  const body = {
    // string
    id: id_example,
  } satisfies CorrelationControllerRecomputeRequest;

  try {
    const data = await api.correlationControllerRecompute(body);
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
| **id** | `string` |  | [Defaults to `undefined`] |

### Return type

[**RecomputeCorrelationResponseDto**](RecomputeCorrelationResponseDto.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** |  |  -  |
| **409** | Duplicate detection is turned off for this workspace |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## correlationControllerRecomputeAll

> ScheduleCorrelationResponseDto correlationControllerRecomputeAll()

Check every asset for duplicates again, in the background

### Example

```ts
import {
  Configuration,
  CorrelationApi,
} from '@workspace/api-client';
import type { CorrelationControllerRecomputeAllRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new CorrelationApi();

  try {
    const data = await api.correlationControllerRecomputeAll();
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

[**ScheduleCorrelationResponseDto**](ScheduleCorrelationResponseDto.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** |  |  -  |
| **409** | Duplicate detection is turned off for this workspace |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## correlationControllerRemoveExclusion

> CorrelationConfigResponseDto correlationControllerRemoveExclusion(id)

Remove an exclusion rule and recompute

### Example

```ts
import {
  Configuration,
  CorrelationApi,
} from '@workspace/api-client';
import type { CorrelationControllerRemoveExclusionRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new CorrelationApi();

  const body = {
    // string
    id: id_example,
  } satisfies CorrelationControllerRemoveExclusionRequest;

  try {
    const data = await api.correlationControllerRemoveExclusion(body);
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
| **id** | `string` |  | [Defaults to `undefined`] |

### Return type

[**CorrelationConfigResponseDto**](CorrelationConfigResponseDto.md)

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


## correlationControllerStatus

> CorrelationStatusResponseDto correlationControllerStatus()

How many duplicates there are and when they were last checked

### Example

```ts
import {
  Configuration,
  CorrelationApi,
} from '@workspace/api-client';
import type { CorrelationControllerStatusRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new CorrelationApi();

  try {
    const data = await api.correlationControllerStatus();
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

[**CorrelationStatusResponseDto**](CorrelationStatusResponseDto.md)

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


## correlationControllerUpdateConfig

> CorrelationConfigResponseDto correlationControllerUpdateConfig(updateCorrelationConfigDto)

Update duplicate settings and schedule a full recompute

### Example

```ts
import {
  Configuration,
  CorrelationApi,
} from '@workspace/api-client';
import type { CorrelationControllerUpdateConfigRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new CorrelationApi();

  const body = {
    // UpdateCorrelationConfigDto
    updateCorrelationConfigDto: ...,
  } satisfies CorrelationControllerUpdateConfigRequest;

  try {
    const data = await api.correlationControllerUpdateConfig(body);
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
| **updateCorrelationConfigDto** | [UpdateCorrelationConfigDto](UpdateCorrelationConfigDto.md) |  | |

### Return type

[**CorrelationConfigResponseDto**](CorrelationConfigResponseDto.md)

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

