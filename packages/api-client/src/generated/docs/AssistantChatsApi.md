# AssistantChatsApi

All URIs are relative to *http://localhost*

| Method | HTTP request | Description |
|------------- | ------------- | -------------|
| [**assistantChatsControllerClear**](AssistantChatsApi.md#assistantchatscontrollerclear) | **DELETE** /assistant/chats | Forget your conversations |
| [**assistantChatsControllerList**](AssistantChatsApi.md#assistantchatscontrollerlist) | **GET** /assistant/chats | Your conversations with the assistant on one kind of page |
| [**assistantChatsControllerSave**](AssistantChatsApi.md#assistantchatscontrollersave) | **PUT** /assistant/chats/{id} | Keep a conversation |



## assistantChatsControllerClear

> assistantChatsControllerClear(scope)

Forget your conversations

Those of one kind of page, or all of them when no scope is given.

### Example

```ts
import {
  Configuration,
  AssistantChatsApi,
} from '@workspace/api-client';
import type { AssistantChatsControllerClearRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new AssistantChatsApi();

  const body = {
    // 'source.create' | 'source.edit' | 'detector.create' | 'detector.edit' | 'fingerprints.tune' | 'inquiry.create' | 'inquiry.manage' | 'case.create' | 'case.manage' | 'data-product' | 'app.global' (optional)
    scope: scope_example,
  } satisfies AssistantChatsControllerClearRequest;

  try {
    const data = await api.assistantChatsControllerClear(body);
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
| **scope** | `source.create`, `source.edit`, `detector.create`, `detector.edit`, `fingerprints.tune`, `inquiry.create`, `inquiry.manage`, `case.create`, `case.manage`, `data-product`, `app.global` |  | [Optional] [Defaults to `undefined`] [Enum: source.create, source.edit, detector.create, detector.edit, fingerprints.tune, inquiry.create, inquiry.manage, case.create, case.manage, data-product, app.global] |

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


## assistantChatsControllerList

> Array&lt;AssistantChatDto&gt; assistantChatsControllerList(scope)

Your conversations with the assistant on one kind of page

### Example

```ts
import {
  Configuration,
  AssistantChatsApi,
} from '@workspace/api-client';
import type { AssistantChatsControllerListRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new AssistantChatsApi();

  const body = {
    // 'source.create' | 'source.edit' | 'detector.create' | 'detector.edit' | 'fingerprints.tune' | 'inquiry.create' | 'inquiry.manage' | 'case.create' | 'case.manage' | 'data-product' | 'app.global'
    scope: scope_example,
  } satisfies AssistantChatsControllerListRequest;

  try {
    const data = await api.assistantChatsControllerList(body);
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
| **scope** | `source.create`, `source.edit`, `detector.create`, `detector.edit`, `fingerprints.tune`, `inquiry.create`, `inquiry.manage`, `case.create`, `case.manage`, `data-product`, `app.global` |  | [Defaults to `undefined`] [Enum: source.create, source.edit, detector.create, detector.edit, fingerprints.tune, inquiry.create, inquiry.manage, case.create, case.manage, data-product, app.global] |

### Return type

[**Array&lt;AssistantChatDto&gt;**](AssistantChatDto.md)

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


## assistantChatsControllerSave

> AssistantChatDto assistantChatsControllerSave(id, saveAssistantChatDto)

Keep a conversation

Creates the conversation under this id, or brings it up to date. The id is chosen by the caller. Beyond 12 conversations per kind of page the least recently used go.

### Example

```ts
import {
  Configuration,
  AssistantChatsApi,
} from '@workspace/api-client';
import type { AssistantChatsControllerSaveRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new AssistantChatsApi();

  const body = {
    // string
    id: id_example,
    // SaveAssistantChatDto
    saveAssistantChatDto: ...,
  } satisfies AssistantChatsControllerSaveRequest;

  try {
    const data = await api.assistantChatsControllerSave(body);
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
| **saveAssistantChatDto** | [SaveAssistantChatDto](SaveAssistantChatDto.md) |  | |

### Return type

[**AssistantChatDto**](AssistantChatDto.md)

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

