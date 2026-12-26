# StorageApi

All URIs are relative to *http://localhost*

| Method | HTTP request | Description |
|------------- | ------------- | -------------|
| [**storageControllerCancel**](StorageApi.md#storagecontrollercancel) | **POST** /storage/places/{id}/test/cancel | Stop the test of a place |
| [**storageControllerGet**](StorageApi.md#storagecontrollerget) | **GET** /storage/places/{id} | A place files or results are kept in, and its last test |
| [**storageControllerOfSource**](StorageApi.md#storagecontrollerofsource) | **GET** /sources/{id}/storage | What keeps files or results in a source |
| [**storageControllerOptions**](StorageApi.md#storagecontrolleroptions) | **GET** /storage/options | Where the person asking may keep files |
| [**storageControllerSetWorkflowStorage**](StorageApi.md#storagecontrollersetworkflowstorage) | **PUT** /sources/{id}/workflow-storage | Let workflows keep results in a source, or stop it |
| [**storageControllerTest**](StorageApi.md#storagecontrollertest) | **POST** /storage/places | Test a bucket, database or catalog of a source, writing included |



## storageControllerCancel

> StoragePlaceDetailDto storageControllerCancel(id)

Stop the test of a place

### Example

```ts
import {
  Configuration,
  StorageApi,
} from '@workspace/api-client';
import type { StorageControllerCancelRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new StorageApi();

  const body = {
    // string
    id: id_example,
  } satisfies StorageControllerCancelRequest;

  try {
    const data = await api.storageControllerCancel(body);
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

[**StoragePlaceDetailDto**](StoragePlaceDetailDto.md)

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


## storageControllerGet

> StoragePlaceDetailDto storageControllerGet(id)

A place files or results are kept in, and its last test

### Example

```ts
import {
  Configuration,
  StorageApi,
} from '@workspace/api-client';
import type { StorageControllerGetRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new StorageApi();

  const body = {
    // string
    id: id_example,
  } satisfies StorageControllerGetRequest;

  try {
    const data = await api.storageControllerGet(body);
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

[**StoragePlaceDetailDto**](StoragePlaceDetailDto.md)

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


## storageControllerOfSource

> SourceStorageDto storageControllerOfSource(id)

What keeps files or results in a source

### Example

```ts
import {
  Configuration,
  StorageApi,
} from '@workspace/api-client';
import type { StorageControllerOfSourceRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new StorageApi();

  const body = {
    // string
    id: id_example,
  } satisfies StorageControllerOfSourceRequest;

  try {
    const data = await api.storageControllerOfSource(body);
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

[**SourceStorageDto**](SourceStorageDto.md)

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


## storageControllerOptions

> StorageOptionsDto storageControllerOptions()

Where the person asking may keep files

### Example

```ts
import {
  Configuration,
  StorageApi,
} from '@workspace/api-client';
import type { StorageControllerOptionsRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new StorageApi();

  try {
    const data = await api.storageControllerOptions();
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

[**StorageOptionsDto**](StorageOptionsDto.md)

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


## storageControllerSetWorkflowStorage

> SourceStorageDto storageControllerSetWorkflowStorage(id, setWorkflowStorageDto)

Let workflows keep results in a source, or stop it

### Example

```ts
import {
  Configuration,
  StorageApi,
} from '@workspace/api-client';
import type { StorageControllerSetWorkflowStorageRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new StorageApi();

  const body = {
    // string
    id: id_example,
    // SetWorkflowStorageDto
    setWorkflowStorageDto: ...,
  } satisfies StorageControllerSetWorkflowStorageRequest;

  try {
    const data = await api.storageControllerSetWorkflowStorage(body);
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
| **setWorkflowStorageDto** | [SetWorkflowStorageDto](SetWorkflowStorageDto.md) |  | |

### Return type

[**SourceStorageDto**](SourceStorageDto.md)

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


## storageControllerTest

> StoragePlaceDetailDto storageControllerTest(testStoragePlaceDto)

Test a bucket, database or catalog of a source, writing included

Answers at once with the test RUNNING; ask GET /storage/places/{id} for its end. The id is what a workflow or a source keeps as its &#x60;storagePlaceId&#x60;.

### Example

```ts
import {
  Configuration,
  StorageApi,
} from '@workspace/api-client';
import type { StorageControllerTestRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new StorageApi();

  const body = {
    // TestStoragePlaceDto
    testStoragePlaceDto: ...,
  } satisfies StorageControllerTestRequest;

  try {
    const data = await api.storageControllerTest(body);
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
| **testStoragePlaceDto** | [TestStoragePlaceDto](TestStoragePlaceDto.md) |  | |

### Return type

[**StoragePlaceDetailDto**](StoragePlaceDetailDto.md)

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

