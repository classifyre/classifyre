# WorkflowsApi

All URIs are relative to *http://localhost*

| Method | HTTP request | Description |
|------------- | ------------- | -------------|
| [**workflowsControllerCancel**](WorkflowsApi.md#workflowscontrollercancel) | **POST** /workflow-runs/{runId}/cancel | Stop a run |
| [**workflowsControllerCreate**](WorkflowsApi.md#workflowscontrollercreate) | **POST** /workflows | Create a workflow |
| [**workflowsControllerGet**](WorkflowsApi.md#workflowscontrollerget) | **GET** /workflows/{id} | One workflow with its code |
| [**workflowsControllerList**](WorkflowsApi.md#workflowscontrollerlist) | **GET** /workflows | Workflows of this workspace |
| [**workflowsControllerRemove**](WorkflowsApi.md#workflowscontrollerremove) | **DELETE** /workflows/{id} | Delete your workflow and its results |
| [**workflowsControllerRun**](WorkflowsApi.md#workflowscontrollerrun) | **GET** /workflow-runs/{runId} | One run |
| [**workflowsControllerRuns**](WorkflowsApi.md#workflowscontrollerruns) | **GET** /workflows/{id}/runs | Runs of a workflow, newest first |
| [**workflowsControllerStart**](WorkflowsApi.md#workflowscontrollerstart) | **POST** /workflows/{id}/runs | Run your workflow, test it, or run one cell |
| [**workflowsControllerTakeOver**](WorkflowsApi.md#workflowscontrollertakeover) | **POST** /workflows/{id}/take-over | Become the owner of a workflow |
| [**workflowsControllerUpdate**](WorkflowsApi.md#workflowscontrollerupdate) | **PATCH** /workflows/{id} | Change your workflow |



## workflowsControllerCancel

> WorkflowRunDetailDto workflowsControllerCancel(runId)

Stop a run

### Example

```ts
import {
  Configuration,
  WorkflowsApi,
} from '@workspace/api-client';
import type { WorkflowsControllerCancelRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new WorkflowsApi();

  const body = {
    // string
    runId: runId_example,
  } satisfies WorkflowsControllerCancelRequest;

  try {
    const data = await api.workflowsControllerCancel(body);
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
| **runId** | `string` |  | [Defaults to `undefined`] |

### Return type

[**WorkflowRunDetailDto**](WorkflowRunDetailDto.md)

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


## workflowsControllerCreate

> WorkflowDetailDto workflowsControllerCreate(createWorkflowDto)

Create a workflow

You own it: it runs with your rights, checked on every run.

### Example

```ts
import {
  Configuration,
  WorkflowsApi,
} from '@workspace/api-client';
import type { WorkflowsControllerCreateRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new WorkflowsApi();

  const body = {
    // CreateWorkflowDto
    createWorkflowDto: ...,
  } satisfies WorkflowsControllerCreateRequest;

  try {
    const data = await api.workflowsControllerCreate(body);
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
| **createWorkflowDto** | [CreateWorkflowDto](CreateWorkflowDto.md) |  | |

### Return type

[**WorkflowDetailDto**](WorkflowDetailDto.md)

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


## workflowsControllerGet

> WorkflowDetailDto workflowsControllerGet(id)

One workflow with its code

### Example

```ts
import {
  Configuration,
  WorkflowsApi,
} from '@workspace/api-client';
import type { WorkflowsControllerGetRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new WorkflowsApi();

  const body = {
    // string
    id: id_example,
  } satisfies WorkflowsControllerGetRequest;

  try {
    const data = await api.workflowsControllerGet(body);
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

[**WorkflowDetailDto**](WorkflowDetailDto.md)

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


## workflowsControllerList

> Array&lt;WorkflowDto&gt; workflowsControllerList()

Workflows of this workspace

### Example

```ts
import {
  Configuration,
  WorkflowsApi,
} from '@workspace/api-client';
import type { WorkflowsControllerListRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new WorkflowsApi();

  try {
    const data = await api.workflowsControllerList();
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

[**Array&lt;WorkflowDto&gt;**](WorkflowDto.md)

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


## workflowsControllerRemove

> workflowsControllerRemove(id)

Delete your workflow and its results

### Example

```ts
import {
  Configuration,
  WorkflowsApi,
} from '@workspace/api-client';
import type { WorkflowsControllerRemoveRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new WorkflowsApi();

  const body = {
    // string
    id: id_example,
  } satisfies WorkflowsControllerRemoveRequest;

  try {
    const data = await api.workflowsControllerRemove(body);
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
| **204** |  |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## workflowsControllerRun

> WorkflowRunDetailDto workflowsControllerRun(runId)

One run

### Example

```ts
import {
  Configuration,
  WorkflowsApi,
} from '@workspace/api-client';
import type { WorkflowsControllerRunRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new WorkflowsApi();

  const body = {
    // string
    runId: runId_example,
  } satisfies WorkflowsControllerRunRequest;

  try {
    const data = await api.workflowsControllerRun(body);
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
| **runId** | `string` |  | [Defaults to `undefined`] |

### Return type

[**WorkflowRunDetailDto**](WorkflowRunDetailDto.md)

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


## workflowsControllerRuns

> Array&lt;WorkflowRunDto&gt; workflowsControllerRuns(id)

Runs of a workflow, newest first

### Example

```ts
import {
  Configuration,
  WorkflowsApi,
} from '@workspace/api-client';
import type { WorkflowsControllerRunsRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new WorkflowsApi();

  const body = {
    // string
    id: id_example,
  } satisfies WorkflowsControllerRunsRequest;

  try {
    const data = await api.workflowsControllerRuns(body);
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

[**Array&lt;WorkflowRunDto&gt;**](WorkflowRunDto.md)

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


## workflowsControllerStart

> WorkflowRunDto workflowsControllerStart(id, startWorkflowRunDto)

Run your workflow, test it, or run one cell

### Example

```ts
import {
  Configuration,
  WorkflowsApi,
} from '@workspace/api-client';
import type { WorkflowsControllerStartRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new WorkflowsApi();

  const body = {
    // string
    id: id_example,
    // StartWorkflowRunDto
    startWorkflowRunDto: ...,
  } satisfies WorkflowsControllerStartRequest;

  try {
    const data = await api.workflowsControllerStart(body);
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
| **startWorkflowRunDto** | [StartWorkflowRunDto](StartWorkflowRunDto.md) |  | |

### Return type

[**WorkflowRunDto**](WorkflowRunDto.md)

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


## workflowsControllerTakeOver

> WorkflowDetailDto workflowsControllerTakeOver(id)

Become the owner of a workflow

It runs with your rights from then on. Its schedule is switched off, its secrets are removed and its result closes until the next run.

### Example

```ts
import {
  Configuration,
  WorkflowsApi,
} from '@workspace/api-client';
import type { WorkflowsControllerTakeOverRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new WorkflowsApi();

  const body = {
    // string
    id: id_example,
  } satisfies WorkflowsControllerTakeOverRequest;

  try {
    const data = await api.workflowsControllerTakeOver(body);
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

[**WorkflowDetailDto**](WorkflowDetailDto.md)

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


## workflowsControllerUpdate

> WorkflowDetailDto workflowsControllerUpdate(id, updateWorkflowDto)

Change your workflow

### Example

```ts
import {
  Configuration,
  WorkflowsApi,
} from '@workspace/api-client';
import type { WorkflowsControllerUpdateRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new WorkflowsApi();

  const body = {
    // string
    id: id_example,
    // UpdateWorkflowDto
    updateWorkflowDto: ...,
  } satisfies WorkflowsControllerUpdateRequest;

  try {
    const data = await api.workflowsControllerUpdate(body);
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
| **updateWorkflowDto** | [UpdateWorkflowDto](UpdateWorkflowDto.md) |  | |

### Return type

[**WorkflowDetailDto**](WorkflowDetailDto.md)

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

