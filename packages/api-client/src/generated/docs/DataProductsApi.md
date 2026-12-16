# DataProductsApi

All URIs are relative to *http://localhost*

| Method | HTTP request | Description |
|------------- | ------------- | -------------|
| [**dataProductsControllerAddGrant**](DataProductsApi.md#dataproductscontrolleraddgrant) | **POST** /data-products/{id}/grants | Grant a group Data reader access across all Output Ports of this Data Product |
| [**dataProductsControllerAddOutputPort**](DataProductsApi.md#dataproductscontrolleraddoutputport) | **POST** /data-products/{id}/output-ports | Add a live_sql or governed_table Output Port |
| [**dataProductsControllerBlockInput**](DataProductsApi.md#dataproductscontrollerblockinput) | **POST** /data-products/{id}/blocks | Upstream table/source owner blocks a Data Product Input Port immediately |
| [**dataProductsControllerByPortAsset**](DataProductsApi.md#dataproductscontrollerbyportasset) | **GET** /data-products/by-port-asset/{assetId} | Look up the parent Data Product for an Output Port backing Asset |
| [**dataProductsControllerCreate**](DataProductsApi.md#dataproductscontrollercreate) | **POST** /data-products | Create a Data Product (supports 1-click inline first Output Port) |
| [**dataProductsControllerDecideAccessRequest**](DataProductsApi.md#dataproductscontrollerdecideaccessrequest) | **POST** /data-products/{id}/access-requests/{requestId}/decide | Approve or deny a Data Product access request |
| [**dataProductsControllerExportOdps**](DataProductsApi.md#dataproductscontrollerexportodps) | **GET** /data-products/{id}/odps | Export Bitol ODPS v1.0 YAML manifest linking each Output Port ODCS contractId |
| [**dataProductsControllerGet**](DataProductsApi.md#dataproductscontrollerget) | **GET** /data-products/{id} | Get full Data Product specification and ports |
| [**dataProductsControllerImportOdps**](DataProductsApi.md#dataproductscontrollerimportodps) | **POST** /data-products/import-odps | Dry-run or apply a Bitol ODPS v1.0 YAML Data Product manifest (live strict-floor enforcement) |
| [**dataProductsControllerList**](DataProductsApi.md#dataproductscontrollerlist) | **GET** /data-products | List Data Products in the workspace storefront |
| [**dataProductsControllerOptions**](DataProductsApi.md#dataproductscontrolleroptions) | **GET** /data-products/options | Publishing capabilities, eligible owning groups, domains, and editable Data Products |
| [**dataProductsControllerPreviewPort**](DataProductsApi.md#dataproductscontrollerpreviewport) | **POST** /data-products/preview-port | Pre-flight Output Port check: auto-derived Input Ports, owning-group access, strict-floor column preview, and breaking-change check |
| [**dataProductsControllerPublishVersion**](DataProductsApi.md#dataproductscontrollerpublishversion) | **POST** /data-products/{id}/publish-version | Cut an immutable SemVer release and ODPS snapshot |
| [**dataProductsControllerRemove**](DataProductsApi.md#dataproductscontrollerremove) | **DELETE** /data-products/{id} | Delete a Draft, Deprecated, or Retired Data Product |
| [**dataProductsControllerRemoveGrant**](DataProductsApi.md#dataproductscontrollerremovegrant) | **DELETE** /data-products/{id}/grants/{grantId} | Revoke a group grant from a Data Product |
| [**dataProductsControllerRemoveOutputPort**](DataProductsApi.md#dataproductscontrollerremoveoutputport) | **DELETE** /data-products/{id}/output-ports/{portId} | Remove an Output Port from a Data Product |
| [**dataProductsControllerRequestAccess**](DataProductsApi.md#dataproductscontrollerrequestaccess) | **POST** /data-products/{id}/access-requests | Request Data reader access to a Data Product |
| [**dataProductsControllerTransitionLifecycle**](DataProductsApi.md#dataproductscontrollertransitionlifecycle) | **POST** /data-products/{id}/lifecycle | Transition Data Product lifecycle or badge (runs Certification Gate for Certified) |
| [**dataProductsControllerUnblockInput**](DataProductsApi.md#dataproductscontrollerunblockinput) | **DELETE** /data-products/{id}/blocks/{inputPortId} | Lift an upstream owner block on an Input Port |
| [**dataProductsControllerUpdate**](DataProductsApi.md#dataproductscontrollerupdate) | **PATCH** /data-products/{id} | Update Data Product metadata, SLA, glossary terms, or SQL gateway toggle |
| [**dataProductsControllerUpdateOutputPort**](DataProductsApi.md#dataproductscontrollerupdateoutputport) | **PATCH** /data-products/{id}/output-ports/{portId} | Update an Output Port definition or metadata |
| [**dataProductsControllerUses**](DataProductsApi.md#dataproductscontrolleruses) | **GET** /data-products/uses | List Data Products consuming an upstream table or source (with 30d reads and block controls) |



## dataProductsControllerAddGrant

> Array&lt;DataProductGrantDto&gt; dataProductsControllerAddGrant(id, createDataProductGrantDto)

Grant a group Data reader access across all Output Ports of this Data Product

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerAddGrantRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    id: id_example,
    // CreateDataProductGrantDto
    createDataProductGrantDto: ...,
  } satisfies DataProductsControllerAddGrantRequest;

  try {
    const data = await api.dataProductsControllerAddGrant(body);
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
| **createDataProductGrantDto** | [CreateDataProductGrantDto](CreateDataProductGrantDto.md) |  | |

### Return type

[**Array&lt;DataProductGrantDto&gt;**](DataProductGrantDto.md)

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


## dataProductsControllerAddOutputPort

> DataProductDto dataProductsControllerAddOutputPort(id, addOutputPortDto)

Add a live_sql or governed_table Output Port

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerAddOutputPortRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    id: id_example,
    // AddOutputPortDto
    addOutputPortDto: ...,
  } satisfies DataProductsControllerAddOutputPortRequest;

  try {
    const data = await api.dataProductsControllerAddOutputPort(body);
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
| **addOutputPortDto** | [AddOutputPortDto](AddOutputPortDto.md) |  | |

### Return type

[**DataProductDto**](DataProductDto.md)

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


## dataProductsControllerBlockInput

> Array&lt;ConsumingDataProductUseDto&gt; dataProductsControllerBlockInput(id, blockDataProductInputDto)

Upstream table/source owner blocks a Data Product Input Port immediately

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerBlockInputRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    id: id_example,
    // BlockDataProductInputDto
    blockDataProductInputDto: ...,
  } satisfies DataProductsControllerBlockInputRequest;

  try {
    const data = await api.dataProductsControllerBlockInput(body);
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
| **blockDataProductInputDto** | [BlockDataProductInputDto](BlockDataProductInputDto.md) |  | |

### Return type

[**Array&lt;ConsumingDataProductUseDto&gt;**](ConsumingDataProductUseDto.md)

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


## dataProductsControllerByPortAsset

> DataProductDto dataProductsControllerByPortAsset(assetId)

Look up the parent Data Product for an Output Port backing Asset

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerByPortAssetRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    assetId: assetId_example,
  } satisfies DataProductsControllerByPortAssetRequest;

  try {
    const data = await api.dataProductsControllerByPortAsset(body);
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
| **assetId** | `string` |  | [Defaults to `undefined`] |

### Return type

[**DataProductDto**](DataProductDto.md)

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


## dataProductsControllerCreate

> DataProductDto dataProductsControllerCreate(createDataProductDto)

Create a Data Product (supports 1-click inline first Output Port)

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerCreateRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // CreateDataProductDto
    createDataProductDto: ...,
  } satisfies DataProductsControllerCreateRequest;

  try {
    const data = await api.dataProductsControllerCreate(body);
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
| **createDataProductDto** | [CreateDataProductDto](CreateDataProductDto.md) |  | |

### Return type

[**DataProductDto**](DataProductDto.md)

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


## dataProductsControllerDecideAccessRequest

> DataProductDto dataProductsControllerDecideAccessRequest(id, requestId, decideDataProductAccessRequestDto)

Approve or deny a Data Product access request

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerDecideAccessRequestRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    id: id_example,
    // string
    requestId: requestId_example,
    // DecideDataProductAccessRequestDto
    decideDataProductAccessRequestDto: ...,
  } satisfies DataProductsControllerDecideAccessRequestRequest;

  try {
    const data = await api.dataProductsControllerDecideAccessRequest(body);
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
| **requestId** | `string` |  | [Defaults to `undefined`] |
| **decideDataProductAccessRequestDto** | [DecideDataProductAccessRequestDto](DecideDataProductAccessRequestDto.md) |  | |

### Return type

[**DataProductDto**](DataProductDto.md)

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


## dataProductsControllerExportOdps

> OdpsExportDto dataProductsControllerExportOdps(id)

Export Bitol ODPS v1.0 YAML manifest linking each Output Port ODCS contractId

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerExportOdpsRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    id: id_example,
  } satisfies DataProductsControllerExportOdpsRequest;

  try {
    const data = await api.dataProductsControllerExportOdps(body);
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

[**OdpsExportDto**](OdpsExportDto.md)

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


## dataProductsControllerGet

> DataProductDto dataProductsControllerGet(id)

Get full Data Product specification and ports

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerGetRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    id: id_example,
  } satisfies DataProductsControllerGetRequest;

  try {
    const data = await api.dataProductsControllerGet(body);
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

[**DataProductDto**](DataProductDto.md)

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


## dataProductsControllerImportOdps

> ImportOdpsResultDto dataProductsControllerImportOdps(importOdpsDto)

Dry-run or apply a Bitol ODPS v1.0 YAML Data Product manifest (live strict-floor enforcement)

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerImportOdpsRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // ImportOdpsDto
    importOdpsDto: ...,
  } satisfies DataProductsControllerImportOdpsRequest;

  try {
    const data = await api.dataProductsControllerImportOdps(body);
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
| **importOdpsDto** | [ImportOdpsDto](ImportOdpsDto.md) |  | |

### Return type

[**ImportOdpsResultDto**](ImportOdpsResultDto.md)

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


## dataProductsControllerList

> Array&lt;DataProductSummaryDto&gt; dataProductsControllerList(domain, badge, health, lifecycle, glossaryTermId, q)

List Data Products in the workspace storefront

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerListRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string (optional)
    domain: domain_example,
    // string (optional)
    badge: badge_example,
    // string (optional)
    health: health_example,
    // string (optional)
    lifecycle: lifecycle_example,
    // string (optional)
    glossaryTermId: glossaryTermId_example,
    // string (optional)
    q: q_example,
  } satisfies DataProductsControllerListRequest;

  try {
    const data = await api.dataProductsControllerList(body);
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
| **domain** | `string` |  | [Optional] [Defaults to `undefined`] |
| **badge** | `string` |  | [Optional] [Defaults to `undefined`] |
| **health** | `string` |  | [Optional] [Defaults to `undefined`] |
| **lifecycle** | `string` |  | [Optional] [Defaults to `undefined`] |
| **glossaryTermId** | `string` |  | [Optional] [Defaults to `undefined`] |
| **q** | `string` |  | [Optional] [Defaults to `undefined`] |

### Return type

[**Array&lt;DataProductSummaryDto&gt;**](DataProductSummaryDto.md)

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


## dataProductsControllerOptions

> DataProductOptionsDto dataProductsControllerOptions()

Publishing capabilities, eligible owning groups, domains, and editable Data Products

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerOptionsRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  try {
    const data = await api.dataProductsControllerOptions();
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

[**DataProductOptionsDto**](DataProductOptionsDto.md)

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


## dataProductsControllerPreviewPort

> OutputPortPreviewDto dataProductsControllerPreviewPort(previewOutputPortDto)

Pre-flight Output Port check: auto-derived Input Ports, owning-group access, strict-floor column preview, and breaking-change check

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerPreviewPortRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // PreviewOutputPortDto
    previewOutputPortDto: ...,
  } satisfies DataProductsControllerPreviewPortRequest;

  try {
    const data = await api.dataProductsControllerPreviewPort(body);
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
| **previewOutputPortDto** | [PreviewOutputPortDto](PreviewOutputPortDto.md) |  | |

### Return type

[**OutputPortPreviewDto**](OutputPortPreviewDto.md)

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


## dataProductsControllerPublishVersion

> DataProductDto dataProductsControllerPublishVersion(id, publishDataProductVersionDto)

Cut an immutable SemVer release and ODPS snapshot

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerPublishVersionRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    id: id_example,
    // PublishDataProductVersionDto
    publishDataProductVersionDto: ...,
  } satisfies DataProductsControllerPublishVersionRequest;

  try {
    const data = await api.dataProductsControllerPublishVersion(body);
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
| **publishDataProductVersionDto** | [PublishDataProductVersionDto](PublishDataProductVersionDto.md) |  | |

### Return type

[**DataProductDto**](DataProductDto.md)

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


## dataProductsControllerRemove

> dataProductsControllerRemove(id)

Delete a Draft, Deprecated, or Retired Data Product

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerRemoveRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    id: id_example,
  } satisfies DataProductsControllerRemoveRequest;

  try {
    const data = await api.dataProductsControllerRemove(body);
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
| **200** |  |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## dataProductsControllerRemoveGrant

> Array&lt;DataProductGrantDto&gt; dataProductsControllerRemoveGrant(id, grantId)

Revoke a group grant from a Data Product

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerRemoveGrantRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    id: id_example,
    // string
    grantId: grantId_example,
  } satisfies DataProductsControllerRemoveGrantRequest;

  try {
    const data = await api.dataProductsControllerRemoveGrant(body);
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
| **grantId** | `string` |  | [Defaults to `undefined`] |

### Return type

[**Array&lt;DataProductGrantDto&gt;**](DataProductGrantDto.md)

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


## dataProductsControllerRemoveOutputPort

> DataProductDto dataProductsControllerRemoveOutputPort(id, portId)

Remove an Output Port from a Data Product

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerRemoveOutputPortRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    id: id_example,
    // string
    portId: portId_example,
  } satisfies DataProductsControllerRemoveOutputPortRequest;

  try {
    const data = await api.dataProductsControllerRemoveOutputPort(body);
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
| **portId** | `string` |  | [Defaults to `undefined`] |

### Return type

[**DataProductDto**](DataProductDto.md)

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


## dataProductsControllerRequestAccess

> DataProductAccessRequestDto dataProductsControllerRequestAccess(id, createDataProductAccessRequestDto)

Request Data reader access to a Data Product

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerRequestAccessRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    id: id_example,
    // CreateDataProductAccessRequestDto
    createDataProductAccessRequestDto: ...,
  } satisfies DataProductsControllerRequestAccessRequest;

  try {
    const data = await api.dataProductsControllerRequestAccess(body);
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
| **createDataProductAccessRequestDto** | [CreateDataProductAccessRequestDto](CreateDataProductAccessRequestDto.md) |  | |

### Return type

[**DataProductAccessRequestDto**](DataProductAccessRequestDto.md)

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


## dataProductsControllerTransitionLifecycle

> DataProductDto dataProductsControllerTransitionLifecycle(id, transitionDataProductLifecycleDto)

Transition Data Product lifecycle or badge (runs Certification Gate for Certified)

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerTransitionLifecycleRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    id: id_example,
    // TransitionDataProductLifecycleDto
    transitionDataProductLifecycleDto: ...,
  } satisfies DataProductsControllerTransitionLifecycleRequest;

  try {
    const data = await api.dataProductsControllerTransitionLifecycle(body);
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
| **transitionDataProductLifecycleDto** | [TransitionDataProductLifecycleDto](TransitionDataProductLifecycleDto.md) |  | |

### Return type

[**DataProductDto**](DataProductDto.md)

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


## dataProductsControllerUnblockInput

> Array&lt;ConsumingDataProductUseDto&gt; dataProductsControllerUnblockInput(id, inputPortId)

Lift an upstream owner block on an Input Port

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerUnblockInputRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    id: id_example,
    // string
    inputPortId: inputPortId_example,
  } satisfies DataProductsControllerUnblockInputRequest;

  try {
    const data = await api.dataProductsControllerUnblockInput(body);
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
| **inputPortId** | `string` |  | [Defaults to `undefined`] |

### Return type

[**Array&lt;ConsumingDataProductUseDto&gt;**](ConsumingDataProductUseDto.md)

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


## dataProductsControllerUpdate

> DataProductDto dataProductsControllerUpdate(id, updateDataProductDto)

Update Data Product metadata, SLA, glossary terms, or SQL gateway toggle

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerUpdateRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    id: id_example,
    // UpdateDataProductDto
    updateDataProductDto: ...,
  } satisfies DataProductsControllerUpdateRequest;

  try {
    const data = await api.dataProductsControllerUpdate(body);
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
| **updateDataProductDto** | [UpdateDataProductDto](UpdateDataProductDto.md) |  | |

### Return type

[**DataProductDto**](DataProductDto.md)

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


## dataProductsControllerUpdateOutputPort

> DataProductDto dataProductsControllerUpdateOutputPort(id, portId, updateOutputPortDto)

Update an Output Port definition or metadata

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerUpdateOutputPortRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    id: id_example,
    // string
    portId: portId_example,
    // UpdateOutputPortDto
    updateOutputPortDto: ...,
  } satisfies DataProductsControllerUpdateOutputPortRequest;

  try {
    const data = await api.dataProductsControllerUpdateOutputPort(body);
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
| **portId** | `string` |  | [Defaults to `undefined`] |
| **updateOutputPortDto** | [UpdateOutputPortDto](UpdateOutputPortDto.md) |  | |

### Return type

[**DataProductDto**](DataProductDto.md)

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


## dataProductsControllerUses

> Array&lt;ConsumingDataProductUseDto&gt; dataProductsControllerUses(scopeType, scopeId)

List Data Products consuming an upstream table or source (with 30d reads and block controls)

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerUsesRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // 'asset' | 'source'
    scopeType: scopeType_example,
    // string
    scopeId: scopeId_example,
  } satisfies DataProductsControllerUsesRequest;

  try {
    const data = await api.dataProductsControllerUses(body);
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
| **scopeType** | `asset`, `source` |  | [Defaults to `undefined`] [Enum: asset, source] |
| **scopeId** | `string` |  | [Defaults to `undefined`] |

### Return type

[**Array&lt;ConsumingDataProductUseDto&gt;**](ConsumingDataProductUseDto.md)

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

