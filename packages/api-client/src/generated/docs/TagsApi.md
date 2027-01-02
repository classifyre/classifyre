# TagsApi

All URIs are relative to *http://localhost*

| Method | HTTP request | Description |
|------------- | ------------- | -------------|
| [**tagsControllerAllowScan**](TagsApi.md#tagscontrollerallowscan) | **POST** /tags/{id}/assignments/allow-scan | Let the value of the scan count again |
| [**tagsControllerList**](TagsApi.md#tagscontrollerlist) | **GET** /tags | All tags |
| [**tagsControllerOn**](TagsApi.md#tagscontrolleron) | **GET** /tags/on | The tags on one place |
| [**tagsControllerRemove**](TagsApi.md#tagscontrollerremove) | **DELETE** /tags/{id}/assignments | Remove a tag |
| [**tagsControllerSet**](TagsApi.md#tagscontrollerset) | **PUT** /tags/{id}/assignments | Set a tag |



## tagsControllerAllowScan

> tagsControllerAllowScan(id, tagTargetDto)

Let the value of the scan count again

Takes back what a person set or removed here.

### Example

```ts
import {
  Configuration,
  TagsApi,
} from '@workspace/api-client';
import type { TagsControllerAllowScanRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new TagsApi();

  const body = {
    // string
    id: id_example,
    // TagTargetDto
    tagTargetDto: ...,
  } satisfies TagsControllerAllowScanRequest;

  try {
    const data = await api.tagsControllerAllowScan(body);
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
| **tagTargetDto** | [TagTargetDto](TagTargetDto.md) |  | |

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
| **204** |  |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## tagsControllerList

> Array&lt;TagListItemDto&gt; tagsControllerList()

All tags

What each tag may hold, where it can be set, and how often it is set.

### Example

```ts
import {
  Configuration,
  TagsApi,
} from '@workspace/api-client';
import type { TagsControllerListRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new TagsApi();

  try {
    const data = await api.tagsControllerList();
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

[**Array&lt;TagListItemDto&gt;**](TagListItemDto.md)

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


## tagsControllerOn

> TagsOnDto tagsControllerOn(type, assetId, column, dataProductId, fromId, toId, relation)

The tags on one place

An asset (with its columns), one column, a Data Product or a link. Each tag has the value that counts, and what others say. A person comes before a scan, a scan before a rule.

### Example

```ts
import {
  Configuration,
  TagsApi,
} from '@workspace/api-client';
import type { TagsControllerOnRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new TagsApi();

  const body = {
    // TagPlace
    type: ...,
    // string | asset and column (optional)
    assetId: assetId_example,
    // string | column: its name, exactly as the scan recorded it (optional)
    column: column_example,
    // string | data_product (optional)
    dataProductId: dataProductId_example,
    // string | link: the asset it starts at (optional)
    fromId: fromId_example,
    // string | link: the asset it ends at (optional)
    toId: toId_example,
    // string | link: its relation, such as FEEDS (optional)
    relation: relation_example,
  } satisfies TagsControllerOnRequest;

  try {
    const data = await api.tagsControllerOn(body);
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
| **type** | `TagPlace` |  | [Defaults to `undefined`] [Enum: asset, column, data_product, link] |
| **assetId** | `string` | asset and column | [Optional] [Defaults to `undefined`] |
| **column** | `string` | column: its name, exactly as the scan recorded it | [Optional] [Defaults to `undefined`] |
| **dataProductId** | `string` | data_product | [Optional] [Defaults to `undefined`] |
| **fromId** | `string` | link: the asset it starts at | [Optional] [Defaults to `undefined`] |
| **toId** | `string` | link: the asset it ends at | [Optional] [Defaults to `undefined`] |
| **relation** | `string` | link: its relation, such as FEEDS | [Optional] [Defaults to `undefined`] |

### Return type

[**TagsOnDto**](TagsOnDto.md)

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


## tagsControllerRemove

> tagsControllerRemove(id, type, assetId, column, dataProductId, fromId, toId, relation)

Remove a tag

Stays removed, also when a later scan says it again. See allow-scan.

### Example

```ts
import {
  Configuration,
  TagsApi,
} from '@workspace/api-client';
import type { TagsControllerRemoveRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new TagsApi();

  const body = {
    // string
    id: id_example,
    // TagPlace
    type: ...,
    // string | asset and column (optional)
    assetId: assetId_example,
    // string | column: its name, exactly as the scan recorded it (optional)
    column: column_example,
    // string | data_product (optional)
    dataProductId: dataProductId_example,
    // string | link: the asset it starts at (optional)
    fromId: fromId_example,
    // string | link: the asset it ends at (optional)
    toId: toId_example,
    // string | link: its relation, such as FEEDS (optional)
    relation: relation_example,
  } satisfies TagsControllerRemoveRequest;

  try {
    const data = await api.tagsControllerRemove(body);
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
| **type** | `TagPlace` |  | [Defaults to `undefined`] [Enum: asset, column, data_product, link] |
| **assetId** | `string` | asset and column | [Optional] [Defaults to `undefined`] |
| **column** | `string` | column: its name, exactly as the scan recorded it | [Optional] [Defaults to `undefined`] |
| **dataProductId** | `string` | data_product | [Optional] [Defaults to `undefined`] |
| **fromId** | `string` | link: the asset it starts at | [Optional] [Defaults to `undefined`] |
| **toId** | `string` | link: the asset it ends at | [Optional] [Defaults to `undefined`] |
| **relation** | `string` | link: its relation, such as FEEDS | [Optional] [Defaults to `undefined`] |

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


## tagsControllerSet

> TagOnDto tagsControllerSet(id, setTagDto)

Set a tag

The value a person sets comes before what scans say, and stays after every scan.

### Example

```ts
import {
  Configuration,
  TagsApi,
} from '@workspace/api-client';
import type { TagsControllerSetRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new TagsApi();

  const body = {
    // string
    id: id_example,
    // SetTagDto
    setTagDto: ...,
  } satisfies TagsControllerSetRequest;

  try {
    const data = await api.tagsControllerSet(body);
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
| **setTagDto** | [SetTagDto](SetTagDto.md) |  | |

### Return type

[**TagOnDto**](TagOnDto.md)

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

