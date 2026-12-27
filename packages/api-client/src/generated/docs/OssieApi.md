# OssieApi

All URIs are relative to *http://localhost*

| Method | HTTP request | Description |
|------------- | ------------- | -------------|
| [**ossieApiControllerConfig**](OssieApi.md#ossieapicontrollerconfig) | **GET** /ossie/config | What this Ossie API supports (beta) |
| [**ossieApiControllerList**](OssieApi.md#ossieapicontrollerlist) | **GET** /ossie/v1/models | One model per Data Product with metrics you may see (beta) |
| [**ossieApiControllerModel**](OssieApi.md#ossieapicontrollermodel) | **GET** /ossie/v1/models/{name} | The published metrics of a Data Product as an Ossie model (beta) |
| [**ossieApiControllerValidate**](OssieApi.md#ossieapicontrollervalidate) | **POST** /ossie/v1/validate | What is wrong with an Ossie model; nothing is stored (beta) |



## ossieApiControllerConfig

> OssieServerConfigDto ossieApiControllerConfig()

What this Ossie API supports (beta)

### Example

```ts
import {
  Configuration,
  OssieApi,
} from '@workspace/api-client';
import type { OssieApiControllerConfigRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new OssieApi();

  try {
    const data = await api.ossieApiControllerConfig();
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

[**OssieServerConfigDto**](OssieServerConfigDto.md)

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


## ossieApiControllerList

> OssieModelListDto ossieApiControllerList(pageSize, pageToken, nameContains)

One model per Data Product with metrics you may see (beta)

### Example

```ts
import {
  Configuration,
  OssieApi,
} from '@workspace/api-client';
import type { OssieApiControllerListRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new OssieApi();

  const body = {
    // number (optional)
    pageSize: 8.14,
    // string (optional)
    pageToken: pageToken_example,
    // string (optional)
    nameContains: nameContains_example,
  } satisfies OssieApiControllerListRequest;

  try {
    const data = await api.ossieApiControllerList(body);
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
| **pageSize** | `number` |  | [Optional] [Defaults to `undefined`] |
| **pageToken** | `string` |  | [Optional] [Defaults to `undefined`] |
| **nameContains** | `string` |  | [Optional] [Defaults to `undefined`] |

### Return type

[**OssieModelListDto**](OssieModelListDto.md)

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


## ossieApiControllerModel

> object ossieApiControllerModel(name, accept, ifNoneMatch)

The published metrics of a Data Product as an Ossie model (beta)

### Example

```ts
import {
  Configuration,
  OssieApi,
} from '@workspace/api-client';
import type { OssieApiControllerModelRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new OssieApi();

  const body = {
    // string
    name: name_example,
    // string
    accept: accept_example,
    // string (optional)
    ifNoneMatch: ifNoneMatch_example,
  } satisfies OssieApiControllerModelRequest;

  try {
    const data = await api.ossieApiControllerModel(body);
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
| **name** | `string` |  | [Defaults to `undefined`] |
| **accept** | `string` |  | [Defaults to `undefined`] |
| **ifNoneMatch** | `string` |  | [Optional] [Defaults to `undefined`] |

### Return type

**object**

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `application/vnd.ossie+json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | The model, without what you may not see. |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## ossieApiControllerValidate

> OssieValidationDto ossieApiControllerValidate(contentType, body)

What is wrong with an Ossie model; nothing is stored (beta)

### Example

```ts
import {
  Configuration,
  OssieApi,
} from '@workspace/api-client';
import type { OssieApiControllerValidateRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new OssieApi();

  const body = {
    // string
    contentType: contentType_example,
    // object | The document, as JSON.
    body: Object,
  } satisfies OssieApiControllerValidateRequest;

  try {
    const data = await api.ossieApiControllerValidate(body);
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
| **contentType** | `string` |  | [Defaults to `undefined`] |
| **body** | `object` | The document, as JSON. | |

### Return type

[**OssieValidationDto**](OssieValidationDto.md)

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

