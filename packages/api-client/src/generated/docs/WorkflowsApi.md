# WorkflowsApi

All URIs are relative to *http://localhost*

| Method | HTTP request | Description |
|------------- | ------------- | -------------|
| [**workflowsControllerAgentAccess**](WorkflowsApi.md#workflowscontrolleragentaccess) | **PUT** /workflows/{id}/agent-access | Let agents connected over MCP change and run your workflow |
| [**workflowsControllerAnnotate**](WorkflowsApi.md#workflowscontrollerannotate) | **PATCH** /workflows/{id}/versions/{revision} | Say what a version was for |
| [**workflowsControllerCancel**](WorkflowsApi.md#workflowscontrollercancel) | **POST** /workflow-runs/{runId}/cancel | Stop a run |
| [**workflowsControllerCreate**](WorkflowsApi.md#workflowscontrollercreate) | **POST** /workflows | Create a workflow |
| [**workflowsControllerGet**](WorkflowsApi.md#workflowscontrollerget) | **GET** /workflows/{id} | One workflow with its code |
| [**workflowsControllerList**](WorkflowsApi.md#workflowscontrollerlist) | **GET** /workflows | Workflows of this workspace |
| [**workflowsControllerListEngines**](WorkflowsApi.md#workflowscontrollerlistengines) | **GET** /workflow-engines | Spark sources you may run workflows on |
| [**workflowsControllerRemove**](WorkflowsApi.md#workflowscontrollerremove) | **DELETE** /workflows/{id} | Delete your workflow and its results |
| [**workflowsControllerRestore**](WorkflowsApi.md#workflowscontrollerrestore) | **POST** /workflows/{id}/versions/{revision}/restore | Put back an earlier version, as a new one |
| [**workflowsControllerRun**](WorkflowsApi.md#workflowscontrollerrun) | **GET** /workflow-runs/{runId} | One run |
| [**workflowsControllerRuns**](WorkflowsApi.md#workflowscontrollerruns) | **GET** /workflows/{id}/runs | Runs of a workflow, newest first |
| [**workflowsControllerSaveScanSettings**](WorkflowsApi.md#workflowscontrollersavescansettings) | **PUT** /workflows/{id}/scan | Choose the detectors that read the results of your workflow |
| [**workflowsControllerScanResults**](WorkflowsApi.md#workflowscontrollerscanresults) | **POST** /workflows/{id}/scan | Scan the published results of your workflow again |
| [**workflowsControllerScanSettings**](WorkflowsApi.md#workflowscontrollerscansettings) | **GET** /workflows/{id}/scan | How the results of a workflow are scanned |
| [**workflowsControllerStart**](WorkflowsApi.md#workflowscontrollerstart) | **POST** /workflows/{id}/runs | Run your workflow, test it, or run one cell |
| [**workflowsControllerState**](WorkflowsApi.md#workflowscontrollerstate) | **GET** /workflows/{id}/state | Its latest version and run, for an open page |
| [**workflowsControllerTakeOver**](WorkflowsApi.md#workflowscontrollertakeover) | **POST** /workflows/{id}/take-over | Become the owner of a workflow |
| [**workflowsControllerUpdate**](WorkflowsApi.md#workflowscontrollerupdate) | **PATCH** /workflows/{id} | Change your workflow |
| [**workflowsControllerVersion**](WorkflowsApi.md#workflowscontrollerversion) | **GET** /workflows/{id}/versions/{revision} | One version, with the one before it |
| [**workflowsControllerVersions**](WorkflowsApi.md#workflowscontrollerversions) | **GET** /workflows/{id}/versions | Every saved version, newest first |



## workflowsControllerAgentAccess

> WorkflowDetailDto workflowsControllerAgentAccess(id, workflowAgentAccessDto)

Let agents connected over MCP change and run your workflow

### Example

```ts
import {
  Configuration,
  WorkflowsApi,
} from '@workspace/api-client';
import type { WorkflowsControllerAgentAccessRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new WorkflowsApi();

  const body = {
    // string
    id: id_example,
    // WorkflowAgentAccessDto
    workflowAgentAccessDto: ...,
  } satisfies WorkflowsControllerAgentAccessRequest;

  try {
    const data = await api.workflowsControllerAgentAccess(body);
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
| **workflowAgentAccessDto** | [WorkflowAgentAccessDto](WorkflowAgentAccessDto.md) |  | |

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


## workflowsControllerAnnotate

> WorkflowVersionDto workflowsControllerAnnotate(id, revision, workflowVersionNoteDto)

Say what a version was for

### Example

```ts
import {
  Configuration,
  WorkflowsApi,
} from '@workspace/api-client';
import type { WorkflowsControllerAnnotateRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new WorkflowsApi();

  const body = {
    // string
    id: id_example,
    // number
    revision: 8.14,
    // WorkflowVersionNoteDto
    workflowVersionNoteDto: ...,
  } satisfies WorkflowsControllerAnnotateRequest;

  try {
    const data = await api.workflowsControllerAnnotate(body);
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
| **revision** | `number` |  | [Defaults to `undefined`] |
| **workflowVersionNoteDto** | [WorkflowVersionNoteDto](WorkflowVersionNoteDto.md) |  | |

### Return type

[**WorkflowVersionDto**](WorkflowVersionDto.md)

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

> Array&lt;WorkflowDto&gt; workflowsControllerList(engineSourceId, sourceId)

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

  const body = {
    // string | Only those that run on this Spark source (optional)
    engineSourceId: engineSourceId_example,
    // string | Only the one whose results this source holds (optional)
    sourceId: sourceId_example,
  } satisfies WorkflowsControllerListRequest;

  try {
    const data = await api.workflowsControllerList(body);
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
| **engineSourceId** | `string` | Only those that run on this Spark source | [Optional] [Defaults to `undefined`] |
| **sourceId** | `string` | Only the one whose results this source holds | [Optional] [Defaults to `undefined`] |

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


## workflowsControllerListEngines

> Array&lt;WorkflowEngineDto&gt; workflowsControllerListEngines()

Spark sources you may run workflows on

Those you have query access to.

### Example

```ts
import {
  Configuration,
  WorkflowsApi,
} from '@workspace/api-client';
import type { WorkflowsControllerListEnginesRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new WorkflowsApi();

  try {
    const data = await api.workflowsControllerListEngines();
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

[**Array&lt;WorkflowEngineDto&gt;**](WorkflowEngineDto.md)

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


## workflowsControllerRestore

> WorkflowDetailDto workflowsControllerRestore(id, revision, restoreWorkflowVersionDto)

Put back an earlier version, as a new one

Its schedule and secrets stay as they are now.

### Example

```ts
import {
  Configuration,
  WorkflowsApi,
} from '@workspace/api-client';
import type { WorkflowsControllerRestoreRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new WorkflowsApi();

  const body = {
    // string
    id: id_example,
    // number
    revision: 8.14,
    // RestoreWorkflowVersionDto
    restoreWorkflowVersionDto: ...,
  } satisfies WorkflowsControllerRestoreRequest;

  try {
    const data = await api.workflowsControllerRestore(body);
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
| **revision** | `number` |  | [Defaults to `undefined`] |
| **restoreWorkflowVersionDto** | [RestoreWorkflowVersionDto](RestoreWorkflowVersionDto.md) |  | |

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


## workflowsControllerSaveScanSettings

> WorkflowScanSettingsDto workflowsControllerSaveScanSettings(id, workflowScanDto)

Choose the detectors that read the results of your workflow

Used by the check of every run and by a scan started by hand. Personal data and secrets are always looked for.

### Example

```ts
import {
  Configuration,
  WorkflowsApi,
} from '@workspace/api-client';
import type { WorkflowsControllerSaveScanSettingsRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new WorkflowsApi();

  const body = {
    // string
    id: id_example,
    // WorkflowScanDto
    workflowScanDto: ...,
  } satisfies WorkflowsControllerSaveScanSettingsRequest;

  try {
    const data = await api.workflowsControllerSaveScanSettings(body);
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
| **workflowScanDto** | [WorkflowScanDto](WorkflowScanDto.md) |  | |

### Return type

[**WorkflowScanSettingsDto**](WorkflowScanSettingsDto.md)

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


## workflowsControllerScanResults

> WorkflowScanStartedDto workflowsControllerScanResults(id)

Scan the published results of your workflow again

Without running it.

### Example

```ts
import {
  Configuration,
  WorkflowsApi,
} from '@workspace/api-client';
import type { WorkflowsControllerScanResultsRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new WorkflowsApi();

  const body = {
    // string
    id: id_example,
  } satisfies WorkflowsControllerScanResultsRequest;

  try {
    const data = await api.workflowsControllerScanResults(body);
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

[**WorkflowScanStartedDto**](WorkflowScanStartedDto.md)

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


## workflowsControllerScanSettings

> WorkflowScanSettingsDto workflowsControllerScanSettings(id)

How the results of a workflow are scanned

### Example

```ts
import {
  Configuration,
  WorkflowsApi,
} from '@workspace/api-client';
import type { WorkflowsControllerScanSettingsRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new WorkflowsApi();

  const body = {
    // string
    id: id_example,
  } satisfies WorkflowsControllerScanSettingsRequest;

  try {
    const data = await api.workflowsControllerScanSettings(body);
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

[**WorkflowScanSettingsDto**](WorkflowScanSettingsDto.md)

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


## workflowsControllerState

> WorkflowStateDto workflowsControllerState(id)

Its latest version and run, for an open page

### Example

```ts
import {
  Configuration,
  WorkflowsApi,
} from '@workspace/api-client';
import type { WorkflowsControllerStateRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new WorkflowsApi();

  const body = {
    // string
    id: id_example,
  } satisfies WorkflowsControllerStateRequest;

  try {
    const data = await api.workflowsControllerState(body);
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

[**WorkflowStateDto**](WorkflowStateDto.md)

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


## workflowsControllerVersion

> WorkflowVersionDetailDto workflowsControllerVersion(id, revision)

One version, with the one before it

### Example

```ts
import {
  Configuration,
  WorkflowsApi,
} from '@workspace/api-client';
import type { WorkflowsControllerVersionRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new WorkflowsApi();

  const body = {
    // string
    id: id_example,
    // number
    revision: 8.14,
  } satisfies WorkflowsControllerVersionRequest;

  try {
    const data = await api.workflowsControllerVersion(body);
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
| **revision** | `number` |  | [Defaults to `undefined`] |

### Return type

[**WorkflowVersionDetailDto**](WorkflowVersionDetailDto.md)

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


## workflowsControllerVersions

> Array&lt;WorkflowVersionDto&gt; workflowsControllerVersions(id)

Every saved version, newest first

### Example

```ts
import {
  Configuration,
  WorkflowsApi,
} from '@workspace/api-client';
import type { WorkflowsControllerVersionsRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new WorkflowsApi();

  const body = {
    // string
    id: id_example,
  } satisfies WorkflowsControllerVersionsRequest;

  try {
    const data = await api.workflowsControllerVersions(body);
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

[**Array&lt;WorkflowVersionDto&gt;**](WorkflowVersionDto.md)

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

