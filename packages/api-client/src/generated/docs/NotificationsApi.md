# NotificationsApi

All URIs are relative to *http://localhost*

| Method | HTTP request | Description |
|------------- | ------------- | -------------|
| [**notificationsControllerDeleteNotification**](NotificationsApi.md#notificationscontrollerdeletenotification) | **DELETE** /notifications/{id} | Dismiss a notification |
| [**notificationsControllerGetFollow**](NotificationsApi.md#notificationscontrollergetfollow) | **GET** /notifications/follows/{type}/{id} | Whether you hear about something, and why |
| [**notificationsControllerGetPreferences**](NotificationsApi.md#notificationscontrollergetpreferences) | **GET** /notifications/preferences | What you are told, and what you follow |
| [**notificationsControllerListNotifications**](NotificationsApi.md#notificationscontrollerlistnotifications) | **GET** /notifications | List notifications |
| [**notificationsControllerMarkAllRead**](NotificationsApi.md#notificationscontrollermarkallread) | **PATCH** /notifications/mark-all-read | Mark all your notifications as read |
| [**notificationsControllerMarkRead**](NotificationsApi.md#notificationscontrollermarkread) | **PATCH** /notifications/{id}/read | Mark a notification as read |
| [**notificationsControllerSetFollow**](NotificationsApi.md#notificationscontrollersetfollow) | **PUT** /notifications/follows/{type}/{id} | Follow or mute something |
| [**notificationsControllerSetImportant**](NotificationsApi.md#notificationscontrollersetimportant) | **PATCH** /notifications/{id}/important | Set notification importance |
| [**notificationsControllerSetPreference**](NotificationsApi.md#notificationscontrollersetpreference) | **PUT** /notifications/preferences/{kind} | Switch a kind of notification on or off for you |



## notificationsControllerDeleteNotification

> NotificationsControllerDeleteNotification200Response notificationsControllerDeleteNotification(id)

Dismiss a notification

Hides it for you only; everyone else told keeps it.

### Example

```ts
import {
  Configuration,
  NotificationsApi,
} from '@workspace/api-client';
import type { NotificationsControllerDeleteNotificationRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new NotificationsApi();

  const body = {
    // string | Notification ID
    id: a1b2c3d4-e5f6-7890-abcd-ef1234567890,
  } satisfies NotificationsControllerDeleteNotificationRequest;

  try {
    const data = await api.notificationsControllerDeleteNotification(body);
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
| **id** | `string` | Notification ID | [Defaults to `undefined`] |

### Return type

[**NotificationsControllerDeleteNotification200Response**](NotificationsControllerDeleteNotification200Response.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | Notification dismissed for you |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## notificationsControllerGetFollow

> NotificationFollowStateDto notificationsControllerGetFollow(type, id)

Whether you hear about something, and why

### Example

```ts
import {
  Configuration,
  NotificationsApi,
} from '@workspace/api-client';
import type { NotificationsControllerGetFollowRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new NotificationsApi();

  const body = {
    // FollowableType
    type: ...,
    // string
    id: id_example,
  } satisfies NotificationsControllerGetFollowRequest;

  try {
    const data = await api.notificationsControllerGetFollow(body);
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
| **type** | `FollowableType` |  | [Defaults to `undefined`] [Enum: data_product, asset, source, workflow] |
| **id** | `string` |  | [Defaults to `undefined`] |

### Return type

[**NotificationFollowStateDto**](NotificationFollowStateDto.md)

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


## notificationsControllerGetPreferences

> NotificationPreferencesDto notificationsControllerGetPreferences()

What you are told, and what you follow

The kinds of notification your permissions allow, each on or off in the app and by email, and the objects you follow or muted. Only ever your own.

### Example

```ts
import {
  Configuration,
  NotificationsApi,
} from '@workspace/api-client';
import type { NotificationsControllerGetPreferencesRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new NotificationsApi();

  try {
    const data = await api.notificationsControllerGetPreferences();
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

[**NotificationPreferencesDto**](NotificationPreferencesDto.md)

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


## notificationsControllerListNotifications

> NotificationListResponseDto notificationsControllerListNotifications(type, event, severity, sourceId, runnerId, findingId, unreadOnly, importantOnly, needsAction, skip, take)

List notifications

What you were told, newest first, with optional filters.

### Example

```ts
import {
  Configuration,
  NotificationsApi,
} from '@workspace/api-client';
import type { NotificationsControllerListNotificationsRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new NotificationsApi();

  const body = {
    // 'SCAN' | 'FINDING' | 'SOURCE' | 'SYSTEM' | 'GOVERNANCE' (optional)
    type: type_example,
    // string (optional)
    event: event_example,
    // 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFO' (optional)
    severity: severity_example,
    // string (optional)
    sourceId: sourceId_example,
    // string (optional)
    runnerId: runnerId_example,
    // string (optional)
    findingId: findingId_example,
    // boolean (optional)
    unreadOnly: true,
    // boolean (optional)
    importantOnly: true,
    // boolean | Only what still waits for somebody to act. (optional)
    needsAction: true,
    // number (optional)
    skip: 8.14,
    // number (optional)
    take: 8.14,
  } satisfies NotificationsControllerListNotificationsRequest;

  try {
    const data = await api.notificationsControllerListNotifications(body);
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
| **type** | `SCAN`, `FINDING`, `SOURCE`, `SYSTEM`, `GOVERNANCE` |  | [Optional] [Defaults to `undefined`] [Enum: SCAN, FINDING, SOURCE, SYSTEM, GOVERNANCE] |
| **event** | `string` |  | [Optional] [Defaults to `undefined`] |
| **severity** | `CRITICAL`, `HIGH`, `MEDIUM`, `LOW`, `INFO` |  | [Optional] [Defaults to `undefined`] [Enum: CRITICAL, HIGH, MEDIUM, LOW, INFO] |
| **sourceId** | `string` |  | [Optional] [Defaults to `undefined`] |
| **runnerId** | `string` |  | [Optional] [Defaults to `undefined`] |
| **findingId** | `string` |  | [Optional] [Defaults to `undefined`] |
| **unreadOnly** | `boolean` |  | [Optional] [Defaults to `false`] |
| **importantOnly** | `boolean` |  | [Optional] [Defaults to `false`] |
| **needsAction** | `boolean` | Only what still waits for somebody to act. | [Optional] [Defaults to `false`] |
| **skip** | `number` |  | [Optional] [Defaults to `0`] |
| **take** | `number` |  | [Optional] [Defaults to `50`] |

### Return type

[**NotificationListResponseDto**](NotificationListResponseDto.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | List of notifications |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## notificationsControllerMarkAllRead

> NotificationsControllerMarkAllRead200Response notificationsControllerMarkAllRead(markAllReadDto)

Mark all your notifications as read

Marks every unread notification you get as read, for you. Optional filters can narrow the update.

### Example

```ts
import {
  Configuration,
  NotificationsApi,
} from '@workspace/api-client';
import type { NotificationsControllerMarkAllReadRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new NotificationsApi();

  const body = {
    // MarkAllReadDto
    markAllReadDto: {},
  } satisfies NotificationsControllerMarkAllReadRequest;

  try {
    const data = await api.notificationsControllerMarkAllRead(body);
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
| **markAllReadDto** | [MarkAllReadDto](MarkAllReadDto.md) |  | |

### Return type

[**NotificationsControllerMarkAllRead200Response**](NotificationsControllerMarkAllRead200Response.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: `application/json`
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | Notifications marked as read |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## notificationsControllerMarkRead

> NotificationResponseDto notificationsControllerMarkRead(id)

Mark a notification as read

### Example

```ts
import {
  Configuration,
  NotificationsApi,
} from '@workspace/api-client';
import type { NotificationsControllerMarkReadRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new NotificationsApi();

  const body = {
    // string | Notification ID
    id: a1b2c3d4-e5f6-7890-abcd-ef1234567890,
  } satisfies NotificationsControllerMarkReadRequest;

  try {
    const data = await api.notificationsControllerMarkRead(body);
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
| **id** | `string` | Notification ID | [Defaults to `undefined`] |

### Return type

[**NotificationResponseDto**](NotificationResponseDto.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | Notification marked as read |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## notificationsControllerSetFollow

> NotificationFollowStateDto notificationsControllerSetFollow(type, id, updateNotificationFollowDto)

Follow or mute something

Following tells you about it although you have no part in it; muting ends what your part in it gives you, except what asks you to act.

### Example

```ts
import {
  Configuration,
  NotificationsApi,
} from '@workspace/api-client';
import type { NotificationsControllerSetFollowRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new NotificationsApi();

  const body = {
    // FollowableType
    type: ...,
    // string
    id: id_example,
    // UpdateNotificationFollowDto
    updateNotificationFollowDto: ...,
  } satisfies NotificationsControllerSetFollowRequest;

  try {
    const data = await api.notificationsControllerSetFollow(body);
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
| **type** | `FollowableType` |  | [Defaults to `undefined`] [Enum: data_product, asset, source, workflow] |
| **id** | `string` |  | [Defaults to `undefined`] |
| **updateNotificationFollowDto** | [UpdateNotificationFollowDto](UpdateNotificationFollowDto.md) |  | |

### Return type

[**NotificationFollowStateDto**](NotificationFollowStateDto.md)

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


## notificationsControllerSetImportant

> NotificationResponseDto notificationsControllerSetImportant(id, updateNotificationImportanceDto)

Set notification importance

### Example

```ts
import {
  Configuration,
  NotificationsApi,
} from '@workspace/api-client';
import type { NotificationsControllerSetImportantRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new NotificationsApi();

  const body = {
    // string | Notification ID
    id: a1b2c3d4-e5f6-7890-abcd-ef1234567890,
    // UpdateNotificationImportanceDto
    updateNotificationImportanceDto: ...,
  } satisfies NotificationsControllerSetImportantRequest;

  try {
    const data = await api.notificationsControllerSetImportant(body);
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
| **id** | `string` | Notification ID | [Defaults to `undefined`] |
| **updateNotificationImportanceDto** | [UpdateNotificationImportanceDto](UpdateNotificationImportanceDto.md) |  | |

### Return type

[**NotificationResponseDto**](NotificationResponseDto.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: `application/json`
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | Notification importance updated |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## notificationsControllerSetPreference

> NotificationPreferencesDto notificationsControllerSetPreference(kind, updateNotificationKindDto)

Switch a kind of notification on or off for you

### Example

```ts
import {
  Configuration,
  NotificationsApi,
} from '@workspace/api-client';
import type { NotificationsControllerSetPreferenceRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new NotificationsApi();

  const body = {
    // NotificationKind
    kind: ...,
    // UpdateNotificationKindDto
    updateNotificationKindDto: ...,
  } satisfies NotificationsControllerSetPreferenceRequest;

  try {
    const data = await api.notificationsControllerSetPreference(body);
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
| **kind** | `NotificationKind` |  | [Defaults to `undefined`] [Enum: access_requests, request_decisions, sql_connections, data_product_versions, data_product_health, data_product_certification, data_product_end, data_product_team, asset_quality, asset_changes, roles, source_changes, source_scans, source_findings, source_first_scan, workflow_runs, workflow_changes, agent_reviews, cases] |
| **updateNotificationKindDto** | [UpdateNotificationKindDto](UpdateNotificationKindDto.md) |  | |

### Return type

[**NotificationPreferencesDto**](NotificationPreferencesDto.md)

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

