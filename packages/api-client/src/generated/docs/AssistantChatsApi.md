# AssistantChatsApi

All URIs are relative to *http://localhost*

| Method | HTTP request | Description |
|------------- | ------------- | -------------|
| [**assistantChatsControllerClear**](AssistantChatsApi.md#assistantchatscontrollerclear) | **DELETE** /assistant/chats | Forget your conversations |
| [**assistantChatsControllerList**](AssistantChatsApi.md#assistantchatscontrollerlist) | **GET** /assistant/chats | Your conversations about one thing, most recent first |
| [**assistantChatsControllerSave**](AssistantChatsApi.md#assistantchatscontrollersave) | **PUT** /assistant/chats/{id} | Keep a conversation |



## assistantChatsControllerClear

> assistantChatsControllerClear(subject)

Forget your conversations

Those about one thing, or all of them when no subject is given.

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
    // string (optional)
    subject: subject_example,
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
| **subject** | `string` |  | [Optional] [Defaults to `undefined`] |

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

> Array&lt;AssistantChatDto&gt; assistantChatsControllerList(subject)

Your conversations about one thing, most recent first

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
    // string | The surface and the id of the thing, e.g. data-product:<uuid>.
    subject: subject_example,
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
| **subject** | `string` | The surface and the id of the thing, e.g. data-product:&lt;uuid&gt;. | [Defaults to `undefined`] |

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

Creates the conversation under this id, or brings it up to date. The id is chosen by the caller. Beyond 12 conversations about one thing the least recently used go.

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

