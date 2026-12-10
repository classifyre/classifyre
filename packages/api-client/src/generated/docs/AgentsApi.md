# AgentsApi

All URIs are relative to *http://localhost*

| Method | HTTP request | Description |
|------------- | ------------- | -------------|
| [**agentsControllerCreate**](AgentsApi.md#agentscontrollercreate) | **POST** /agents | Create an automated agent that acts on your behalf |
| [**agentsControllerDismissReview**](AgentsApi.md#agentscontrollerdismissreview) | **POST** /agents/reviews/{id}/dismiss | Dismiss an agent review item |
| [**agentsControllerGet**](AgentsApi.md#agentscontrollerget) | **GET** /agents/{id} | Get one automated agent with recent runs |
| [**agentsControllerHandleReview**](AgentsApi.md#agentscontrollerhandlereview) | **POST** /agents/reviews/{id}/handle | Mark an agent review item as handled |
| [**agentsControllerList**](AgentsApi.md#agentscontrollerlist) | **GET** /agents | List automated agents in this workspace |
| [**agentsControllerListReviews**](AgentsApi.md#agentscontrollerlistreviews) | **GET** /agents/reviews | List human-in-the-loop review items raised by your agents |
| [**agentsControllerPause**](AgentsApi.md#agentscontrollerpause) | **POST** /agents/{id}/pause | Pause an automated agent (owner or Workspace admin) |
| [**agentsControllerRemove**](AgentsApi.md#agentscontrollerremove) | **DELETE** /agents/{id} | Delete an automated agent (owner or Workspace admin) |
| [**agentsControllerResume**](AgentsApi.md#agentscontrollerresume) | **POST** /agents/{id}/resume | Resume a paused automated agent (owner or Workspace admin) |
| [**agentsControllerTemplates**](AgentsApi.md#agentscontrollertemplates) | **GET** /agents/templates | List starter templates, action areas, and subscribable events |
| [**agentsControllerTest**](AgentsApi.md#agentscontrollertest) | **POST** /agents/{id}/test | Run a test execution of your own agent (dry-run by default) |
| [**agentsControllerUpdate**](AgentsApi.md#agentscontrollerupdate) | **PATCH** /agents/{id} | Update your own automated agent |
| [**agentsControllerUpdateScope**](AgentsApi.md#agentscontrollerupdatescope) | **PATCH** /agents/{id}/scope | Attach or detach a source or asset on your own agent |
| [**agentsControllerUsage**](AgentsApi.md#agentscontrollerusage) | **GET** /agents/usage | Aggregated automated agent token usage and estimated cost |



## agentsControllerCreate

> AgentDto agentsControllerCreate(createAgentDto)

Create an automated agent that acts on your behalf

### Example

```ts
import {
  Configuration,
  AgentsApi,
} from '@workspace/api-client';
import type { AgentsControllerCreateRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new AgentsApi();

  const body = {
    // CreateAgentDto
    createAgentDto: ...,
  } satisfies AgentsControllerCreateRequest;

  try {
    const data = await api.agentsControllerCreate(body);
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
| **createAgentDto** | [CreateAgentDto](CreateAgentDto.md) |  | |

### Return type

[**AgentDto**](AgentDto.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: `application/json`
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **201** |  |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## agentsControllerDismissReview

> AgentReviewItemDto agentsControllerDismissReview(id)

Dismiss an agent review item

### Example

```ts
import {
  Configuration,
  AgentsApi,
} from '@workspace/api-client';
import type { AgentsControllerDismissReviewRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new AgentsApi();

  const body = {
    // string
    id: id_example,
  } satisfies AgentsControllerDismissReviewRequest;

  try {
    const data = await api.agentsControllerDismissReview(body);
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

[**AgentReviewItemDto**](AgentReviewItemDto.md)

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


## agentsControllerGet

> AgentDetailDto agentsControllerGet(id)

Get one automated agent with recent runs

### Example

```ts
import {
  Configuration,
  AgentsApi,
} from '@workspace/api-client';
import type { AgentsControllerGetRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new AgentsApi();

  const body = {
    // string
    id: id_example,
  } satisfies AgentsControllerGetRequest;

  try {
    const data = await api.agentsControllerGet(body);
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

[**AgentDetailDto**](AgentDetailDto.md)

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


## agentsControllerHandleReview

> AgentReviewItemDto agentsControllerHandleReview(id)

Mark an agent review item as handled

### Example

```ts
import {
  Configuration,
  AgentsApi,
} from '@workspace/api-client';
import type { AgentsControllerHandleReviewRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new AgentsApi();

  const body = {
    // string
    id: id_example,
  } satisfies AgentsControllerHandleReviewRequest;

  try {
    const data = await api.agentsControllerHandleReview(body);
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

[**AgentReviewItemDto**](AgentReviewItemDto.md)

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


## agentsControllerList

> Array&lt;AgentDto&gt; agentsControllerList(mine, sourceId, assetId)

List automated agents in this workspace

Visible to everyone in the workspace so teams can see which agents already exist and avoid duplicates. Optional sourceId/assetId filters return agents covering that resource.

### Example

```ts
import {
  Configuration,
  AgentsApi,
} from '@workspace/api-client';
import type { AgentsControllerListRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new AgentsApi();

  const body = {
    // boolean (optional)
    mine: true,
    // string (optional)
    sourceId: sourceId_example,
    // string (optional)
    assetId: assetId_example,
  } satisfies AgentsControllerListRequest;

  try {
    const data = await api.agentsControllerList(body);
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
| **mine** | `boolean` |  | [Optional] [Defaults to `undefined`] |
| **sourceId** | `string` |  | [Optional] [Defaults to `undefined`] |
| **assetId** | `string` |  | [Optional] [Defaults to `undefined`] |

### Return type

[**Array&lt;AgentDto&gt;**](AgentDto.md)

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


## agentsControllerListReviews

> Array&lt;AgentReviewItemDto&gt; agentsControllerListReviews(status)

List human-in-the-loop review items raised by your agents

### Example

```ts
import {
  Configuration,
  AgentsApi,
} from '@workspace/api-client';
import type { AgentsControllerListReviewsRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new AgentsApi();

  const body = {
    // 'OPEN' | 'HANDLED' | 'DISMISSED' (optional)
    status: status_example,
  } satisfies AgentsControllerListReviewsRequest;

  try {
    const data = await api.agentsControllerListReviews(body);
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
| **status** | `OPEN`, `HANDLED`, `DISMISSED` |  | [Optional] [Defaults to `undefined`] [Enum: OPEN, HANDLED, DISMISSED] |

### Return type

[**Array&lt;AgentReviewItemDto&gt;**](AgentReviewItemDto.md)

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


## agentsControllerPause

> AgentDto agentsControllerPause(id)

Pause an automated agent (owner or Workspace admin)

### Example

```ts
import {
  Configuration,
  AgentsApi,
} from '@workspace/api-client';
import type { AgentsControllerPauseRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new AgentsApi();

  const body = {
    // string
    id: id_example,
  } satisfies AgentsControllerPauseRequest;

  try {
    const data = await api.agentsControllerPause(body);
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

[**AgentDto**](AgentDto.md)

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


## agentsControllerRemove

> agentsControllerRemove(id)

Delete an automated agent (owner or Workspace admin)

### Example

```ts
import {
  Configuration,
  AgentsApi,
} from '@workspace/api-client';
import type { AgentsControllerRemoveRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new AgentsApi();

  const body = {
    // string
    id: id_example,
  } satisfies AgentsControllerRemoveRequest;

  try {
    const data = await api.agentsControllerRemove(body);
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

`void` (Empty response body)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: Not defined


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **204** | Deleted. |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## agentsControllerResume

> AgentDto agentsControllerResume(id)

Resume a paused automated agent (owner or Workspace admin)

### Example

```ts
import {
  Configuration,
  AgentsApi,
} from '@workspace/api-client';
import type { AgentsControllerResumeRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new AgentsApi();

  const body = {
    // string
    id: id_example,
  } satisfies AgentsControllerResumeRequest;

  try {
    const data = await api.agentsControllerResume(body);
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

[**AgentDto**](AgentDto.md)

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


## agentsControllerTemplates

> AgentTemplatesResponseDto agentsControllerTemplates()

List starter templates, action areas, and subscribable events

### Example

```ts
import {
  Configuration,
  AgentsApi,
} from '@workspace/api-client';
import type { AgentsControllerTemplatesRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new AgentsApi();

  try {
    const data = await api.agentsControllerTemplates();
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

[**AgentTemplatesResponseDto**](AgentTemplatesResponseDto.md)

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


## agentsControllerTest

> TestAgentResultDto agentsControllerTest(id, testAgentDto)

Run a test execution of your own agent (dry-run by default)

### Example

```ts
import {
  Configuration,
  AgentsApi,
} from '@workspace/api-client';
import type { AgentsControllerTestRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new AgentsApi();

  const body = {
    // string
    id: id_example,
    // TestAgentDto
    testAgentDto: ...,
  } satisfies AgentsControllerTestRequest;

  try {
    const data = await api.agentsControllerTest(body);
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
| **testAgentDto** | [TestAgentDto](TestAgentDto.md) |  | |

### Return type

[**TestAgentResultDto**](TestAgentResultDto.md)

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


## agentsControllerUpdate

> AgentDto agentsControllerUpdate(id, updateAgentDto)

Update your own automated agent

### Example

```ts
import {
  Configuration,
  AgentsApi,
} from '@workspace/api-client';
import type { AgentsControllerUpdateRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new AgentsApi();

  const body = {
    // string
    id: id_example,
    // UpdateAgentDto
    updateAgentDto: ...,
  } satisfies AgentsControllerUpdateRequest;

  try {
    const data = await api.agentsControllerUpdate(body);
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
| **updateAgentDto** | [UpdateAgentDto](UpdateAgentDto.md) |  | |

### Return type

[**AgentDto**](AgentDto.md)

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


## agentsControllerUpdateScope

> AgentDto agentsControllerUpdateScope(id, updateAgentScopeDto)

Attach or detach a source or asset on your own agent

### Example

```ts
import {
  Configuration,
  AgentsApi,
} from '@workspace/api-client';
import type { AgentsControllerUpdateScopeRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new AgentsApi();

  const body = {
    // string
    id: id_example,
    // UpdateAgentScopeDto
    updateAgentScopeDto: ...,
  } satisfies AgentsControllerUpdateScopeRequest;

  try {
    const data = await api.agentsControllerUpdateScope(body);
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
| **updateAgentScopeDto** | [UpdateAgentScopeDto](UpdateAgentScopeDto.md) |  | |

### Return type

[**AgentDto**](AgentDto.md)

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


## agentsControllerUsage

> AgentUsageResponseDto agentsControllerUsage(days)

Aggregated automated agent token usage and estimated cost

### Example

```ts
import {
  Configuration,
  AgentsApi,
} from '@workspace/api-client';
import type { AgentsControllerUsageRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new AgentsApi();

  const body = {
    // number (optional)
    days: 8.14,
  } satisfies AgentsControllerUsageRequest;

  try {
    const data = await api.agentsControllerUsage(body);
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
| **days** | `number` |  | [Optional] [Defaults to `undefined`] |

### Return type

[**AgentUsageResponseDto**](AgentUsageResponseDto.md)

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

