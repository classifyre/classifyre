# AssistantApi

All URIs are relative to *http://localhost*

| Method | HTTP request | Description |
|------------- | ------------- | -------------|
| [**assistantControllerRespond**](AssistantApi.md#assistantcontrollerrespondoperation) | **POST** /assistant/respond | Answer one message to the chat embedded in a page |



## assistantControllerRespond

> assistantControllerRespond(assistantControllerRespondRequest)

Answer one message to the chat embedded in a page

Takes what the page shows and the conversation. Streams one JSON object per line: each step while it is worked out (step, step_done), then the reply with the changes it proposes (reply), or an error. Closing the connection stops it.

### Example

```ts
import {
  Configuration,
  AssistantApi,
} from '@workspace/api-client';
import type { AssistantControllerRespondOperationRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new AssistantApi();

  const body = {
    // AssistantControllerRespondRequest
    assistantControllerRespondRequest: ...,
  } satisfies AssistantControllerRespondOperationRequest;

  try {
    const data = await api.assistantControllerRespond(body);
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
| **assistantControllerRespondRequest** | [AssistantControllerRespondRequest](AssistantControllerRespondRequest.md) |  | |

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
| **200** | Newline-delimited JSON events. |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)

