# WebhooksApi

All URIs are relative to *http://localhost*

| Method | HTTP request | Description |
|------------- | ------------- | -------------|
| [**tenantWebhooksControllerCreate**](WebhooksApi.md#tenantwebhookscontrollercreate) | **POST** /tenant/webhooks | Create a webhook; its signing secret is in the answer |
| [**tenantWebhooksControllerDeliveries**](WebhooksApi.md#tenantwebhookscontrollerdeliveries) | **GET** /tenant/webhooks/{id}/deliveries | The delivery log of a webhook, newest first: the deliveries of workspaces and event types the caller may see |
| [**tenantWebhooksControllerDelivery**](WebhooksApi.md#tenantwebhookscontrollerdelivery) | **GET** /tenant/webhooks/{id}/deliveries/{deliveryId} | One delivery: its body and every try, with what came back |
| [**tenantWebhooksControllerGet**](WebhooksApi.md#tenantwebhookscontrollerget) | **GET** /tenant/webhooks/{id} | One webhook |
| [**tenantWebhooksControllerList**](WebhooksApi.md#tenantwebhookscontrollerlist) | **GET** /tenant/webhooks | The webhooks the caller can see |
| [**tenantWebhooksControllerOptions**](WebhooksApi.md#tenantwebhookscontrolleroptions) | **GET** /tenant/webhooks/options | Event types, and the workspaces and events the caller may send to a webhook |
| [**tenantWebhooksControllerPause**](WebhooksApi.md#tenantwebhookscontrollerpause) | **POST** /tenant/webhooks/{id}/pause | Pause a webhook: events are kept for it and sent when it is resumed |
| [**tenantWebhooksControllerRemove**](WebhooksApi.md#tenantwebhookscontrollerremove) | **DELETE** /tenant/webhooks/{id} | Delete a webhook; nothing more is sent to it |
| [**tenantWebhooksControllerReplay**](WebhooksApi.md#tenantwebhookscontrollerreplay) | **POST** /tenant/webhooks/{id}/replay | Resend, once each, the events not received since a moment (after an outage); only to an active webhook |
| [**tenantWebhooksControllerResend**](WebhooksApi.md#tenantwebhookscontrollerresend) | **POST** /tenant/webhooks/{id}/deliveries/{deliveryId}/resend | Send a delivery again, as a new delivery with the same body and webhook-id |
| [**tenantWebhooksControllerResume**](WebhooksApi.md#tenantwebhookscontrollerresume) | **POST** /tenant/webhooks/{id}/resume | Resume a paused webhook, or re-enable a disabled one (its failure count starts over) |
| [**tenantWebhooksControllerRevealSecret**](WebhooksApi.md#tenantwebhookscontrollerrevealsecret) | **POST** /tenant/webhooks/{id}/secret/reveal | Show the signing secret (recorded in the tenant activity) |
| [**tenantWebhooksControllerRotateSecret**](WebhooksApi.md#tenantwebhookscontrollerrotatesecret) | **POST** /tenant/webhooks/{id}/secret/rotate | Replace the signing secret; the old one keeps signing during the grace period |
| [**tenantWebhooksControllerTest**](WebhooksApi.md#tenantwebhookscontrollertest) | **POST** /tenant/webhooks/{id}/test | Send an example event, marked \&quot;test\&quot;: true; it is tried once and shows in the delivery log |
| [**tenantWebhooksControllerUpdate**](WebhooksApi.md#tenantwebhookscontrollerupdate) | **PATCH** /tenant/webhooks/{id} | Rename a webhook, or change its URL, workspaces or events |



## tenantWebhooksControllerCreate

> TenantWebhookCreatedDto tenantWebhooksControllerCreate(createTenantWebhookDto)

Create a webhook; its signing secret is in the answer

### Example

```ts
import {
  Configuration,
  WebhooksApi,
} from '@workspace/api-client';
import type { TenantWebhooksControllerCreateRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new WebhooksApi();

  const body = {
    // CreateTenantWebhookDto
    createTenantWebhookDto: ...,
  } satisfies TenantWebhooksControllerCreateRequest;

  try {
    const data = await api.tenantWebhooksControllerCreate(body);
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
| **createTenantWebhookDto** | [CreateTenantWebhookDto](CreateTenantWebhookDto.md) |  | |

### Return type

[**TenantWebhookCreatedDto**](TenantWebhookCreatedDto.md)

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


## tenantWebhooksControllerDeliveries

> TenantWebhookDeliveriesDto tenantWebhooksControllerDeliveries(id, status, eventType, workspaceId, before, limit)

The delivery log of a webhook, newest first: the deliveries of workspaces and event types the caller may see

### Example

```ts
import {
  Configuration,
  WebhooksApi,
} from '@workspace/api-client';
import type { TenantWebhooksControllerDeliveriesRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new WebhooksApi();

  const body = {
    // string
    id: id_example,
    // 'pending' | 'sending' | 'succeeded' | 'failed' | 'gave_up' (optional)
    status: status_example,
    // string (optional)
    eventType: eventType_example,
    // string (optional)
    workspaceId: workspaceId_example,
    // string | Cursor: the nextCursor of the page before. (optional)
    before: before_example,
    // string (optional)
    limit: limit_example,
  } satisfies TenantWebhooksControllerDeliveriesRequest;

  try {
    const data = await api.tenantWebhooksControllerDeliveries(body);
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
| **status** | `pending`, `sending`, `succeeded`, `failed`, `gave_up` |  | [Optional] [Defaults to `undefined`] [Enum: pending, sending, succeeded, failed, gave_up] |
| **eventType** | `string` |  | [Optional] [Defaults to `undefined`] |
| **workspaceId** | `string` |  | [Optional] [Defaults to `undefined`] |
| **before** | `string` | Cursor: the nextCursor of the page before. | [Optional] [Defaults to `undefined`] |
| **limit** | `string` |  | [Optional] [Defaults to `undefined`] |

### Return type

[**TenantWebhookDeliveriesDto**](TenantWebhookDeliveriesDto.md)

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


## tenantWebhooksControllerDelivery

> TenantWebhookDeliveryDetailDto tenantWebhooksControllerDelivery(id, deliveryId)

One delivery: its body and every try, with what came back

### Example

```ts
import {
  Configuration,
  WebhooksApi,
} from '@workspace/api-client';
import type { TenantWebhooksControllerDeliveryRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new WebhooksApi();

  const body = {
    // string
    id: id_example,
    // string
    deliveryId: deliveryId_example,
  } satisfies TenantWebhooksControllerDeliveryRequest;

  try {
    const data = await api.tenantWebhooksControllerDelivery(body);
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
| **deliveryId** | `string` |  | [Defaults to `undefined`] |

### Return type

[**TenantWebhookDeliveryDetailDto**](TenantWebhookDeliveryDetailDto.md)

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


## tenantWebhooksControllerGet

> TenantWebhookDto tenantWebhooksControllerGet(id)

One webhook

### Example

```ts
import {
  Configuration,
  WebhooksApi,
} from '@workspace/api-client';
import type { TenantWebhooksControllerGetRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new WebhooksApi();

  const body = {
    // string
    id: id_example,
  } satisfies TenantWebhooksControllerGetRequest;

  try {
    const data = await api.tenantWebhooksControllerGet(body);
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

[**TenantWebhookDto**](TenantWebhookDto.md)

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


## tenantWebhooksControllerList

> Array&lt;TenantWebhookDto&gt; tenantWebhooksControllerList(workspaceId, workspaceSlug)

The webhooks the caller can see

### Example

```ts
import {
  Configuration,
  WebhooksApi,
} from '@workspace/api-client';
import type { TenantWebhooksControllerListRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new WebhooksApi();

  const body = {
    // string | Only webhooks covering this workspace. (optional)
    workspaceId: workspaceId_example,
    // string | Only webhooks covering the workspace with this slug. (optional)
    workspaceSlug: workspaceSlug_example,
  } satisfies TenantWebhooksControllerListRequest;

  try {
    const data = await api.tenantWebhooksControllerList(body);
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
| **workspaceId** | `string` | Only webhooks covering this workspace. | [Optional] [Defaults to `undefined`] |
| **workspaceSlug** | `string` | Only webhooks covering the workspace with this slug. | [Optional] [Defaults to `undefined`] |

### Return type

[**Array&lt;TenantWebhookDto&gt;**](TenantWebhookDto.md)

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


## tenantWebhooksControllerOptions

> TenantWebhookOptionsDto tenantWebhooksControllerOptions()

Event types, and the workspaces and events the caller may send to a webhook

### Example

```ts
import {
  Configuration,
  WebhooksApi,
} from '@workspace/api-client';
import type { TenantWebhooksControllerOptionsRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new WebhooksApi();

  try {
    const data = await api.tenantWebhooksControllerOptions();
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

[**TenantWebhookOptionsDto**](TenantWebhookOptionsDto.md)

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


## tenantWebhooksControllerPause

> TenantWebhookDto tenantWebhooksControllerPause(id)

Pause a webhook: events are kept for it and sent when it is resumed

### Example

```ts
import {
  Configuration,
  WebhooksApi,
} from '@workspace/api-client';
import type { TenantWebhooksControllerPauseRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new WebhooksApi();

  const body = {
    // string
    id: id_example,
  } satisfies TenantWebhooksControllerPauseRequest;

  try {
    const data = await api.tenantWebhooksControllerPause(body);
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

[**TenantWebhookDto**](TenantWebhookDto.md)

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


## tenantWebhooksControllerRemove

> any tenantWebhooksControllerRemove(id)

Delete a webhook; nothing more is sent to it

### Example

```ts
import {
  Configuration,
  WebhooksApi,
} from '@workspace/api-client';
import type { TenantWebhooksControllerRemoveRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new WebhooksApi();

  const body = {
    // string
    id: id_example,
  } satisfies TenantWebhooksControllerRemoveRequest;

  try {
    const data = await api.tenantWebhooksControllerRemove(body);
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

**any**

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


## tenantWebhooksControllerReplay

> TenantWebhookReplayResultDto tenantWebhooksControllerReplay(id, replayTenantWebhookDto)

Resend, once each, the events not received since a moment (after an outage); only to an active webhook

### Example

```ts
import {
  Configuration,
  WebhooksApi,
} from '@workspace/api-client';
import type { TenantWebhooksControllerReplayRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new WebhooksApi();

  const body = {
    // string
    id: id_example,
    // ReplayTenantWebhookDto
    replayTenantWebhookDto: ...,
  } satisfies TenantWebhooksControllerReplayRequest;

  try {
    const data = await api.tenantWebhooksControllerReplay(body);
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
| **replayTenantWebhookDto** | [ReplayTenantWebhookDto](ReplayTenantWebhookDto.md) |  | |

### Return type

[**TenantWebhookReplayResultDto**](TenantWebhookReplayResultDto.md)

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


## tenantWebhooksControllerResend

> TenantWebhookDeliveryDto tenantWebhooksControllerResend(id, deliveryId)

Send a delivery again, as a new delivery with the same body and webhook-id

### Example

```ts
import {
  Configuration,
  WebhooksApi,
} from '@workspace/api-client';
import type { TenantWebhooksControllerResendRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new WebhooksApi();

  const body = {
    // string
    id: id_example,
    // string
    deliveryId: deliveryId_example,
  } satisfies TenantWebhooksControllerResendRequest;

  try {
    const data = await api.tenantWebhooksControllerResend(body);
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
| **deliveryId** | `string` |  | [Defaults to `undefined`] |

### Return type

[**TenantWebhookDeliveryDto**](TenantWebhookDeliveryDto.md)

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


## tenantWebhooksControllerResume

> TenantWebhookDto tenantWebhooksControllerResume(id)

Resume a paused webhook, or re-enable a disabled one (its failure count starts over)

### Example

```ts
import {
  Configuration,
  WebhooksApi,
} from '@workspace/api-client';
import type { TenantWebhooksControllerResumeRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new WebhooksApi();

  const body = {
    // string
    id: id_example,
  } satisfies TenantWebhooksControllerResumeRequest;

  try {
    const data = await api.tenantWebhooksControllerResume(body);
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

[**TenantWebhookDto**](TenantWebhookDto.md)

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


## tenantWebhooksControllerRevealSecret

> TenantWebhookSecretDto tenantWebhooksControllerRevealSecret(id)

Show the signing secret (recorded in the tenant activity)

### Example

```ts
import {
  Configuration,
  WebhooksApi,
} from '@workspace/api-client';
import type { TenantWebhooksControllerRevealSecretRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new WebhooksApi();

  const body = {
    // string
    id: id_example,
  } satisfies TenantWebhooksControllerRevealSecretRequest;

  try {
    const data = await api.tenantWebhooksControllerRevealSecret(body);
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

[**TenantWebhookSecretDto**](TenantWebhookSecretDto.md)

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


## tenantWebhooksControllerRotateSecret

> TenantWebhookSecretDto tenantWebhooksControllerRotateSecret(id, rotateTenantWebhookSecretDto)

Replace the signing secret; the old one keeps signing during the grace period

### Example

```ts
import {
  Configuration,
  WebhooksApi,
} from '@workspace/api-client';
import type { TenantWebhooksControllerRotateSecretRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new WebhooksApi();

  const body = {
    // string
    id: id_example,
    // RotateTenantWebhookSecretDto
    rotateTenantWebhookSecretDto: ...,
  } satisfies TenantWebhooksControllerRotateSecretRequest;

  try {
    const data = await api.tenantWebhooksControllerRotateSecret(body);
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
| **rotateTenantWebhookSecretDto** | [RotateTenantWebhookSecretDto](RotateTenantWebhookSecretDto.md) |  | |

### Return type

[**TenantWebhookSecretDto**](TenantWebhookSecretDto.md)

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


## tenantWebhooksControllerTest

> TenantWebhookDeliveryDto tenantWebhooksControllerTest(id, sendTenantWebhookTestDto)

Send an example event, marked \&quot;test\&quot;: true; it is tried once and shows in the delivery log

### Example

```ts
import {
  Configuration,
  WebhooksApi,
} from '@workspace/api-client';
import type { TenantWebhooksControllerTestRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new WebhooksApi();

  const body = {
    // string
    id: id_example,
    // SendTenantWebhookTestDto
    sendTenantWebhookTestDto: ...,
  } satisfies TenantWebhooksControllerTestRequest;

  try {
    const data = await api.tenantWebhooksControllerTest(body);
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
| **sendTenantWebhookTestDto** | [SendTenantWebhookTestDto](SendTenantWebhookTestDto.md) |  | |

### Return type

[**TenantWebhookDeliveryDto**](TenantWebhookDeliveryDto.md)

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


## tenantWebhooksControllerUpdate

> TenantWebhookDto tenantWebhooksControllerUpdate(id, updateTenantWebhookDto)

Rename a webhook, or change its URL, workspaces or events

### Example

```ts
import {
  Configuration,
  WebhooksApi,
} from '@workspace/api-client';
import type { TenantWebhooksControllerUpdateRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new WebhooksApi();

  const body = {
    // string
    id: id_example,
    // UpdateTenantWebhookDto
    updateTenantWebhookDto: ...,
  } satisfies TenantWebhooksControllerUpdateRequest;

  try {
    const data = await api.tenantWebhooksControllerUpdate(body);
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
| **updateTenantWebhookDto** | [UpdateTenantWebhookDto](UpdateTenantWebhookDto.md) |  | |

### Return type

[**TenantWebhookDto**](TenantWebhookDto.md)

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

