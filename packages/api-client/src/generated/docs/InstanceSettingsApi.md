# InstanceSettingsApi

All URIs are relative to *http://localhost*

| Method | HTTP request | Description |
|------------- | ------------- | -------------|
| [**instanceSettingsControllerGetDisplaySettings**](InstanceSettingsApi.md#instancesettingscontrollergetdisplaysettings) | **GET** /instance-settings/display | How dates and language are shown |
| [**instanceSettingsControllerGetSettings**](InstanceSettingsApi.md#instancesettingscontrollergetsettings) | **GET** /instance-settings | Get instance settings |
| [**instanceSettingsControllerUpdateSettings**](InstanceSettingsApi.md#instancesettingscontrollerupdatesettings) | **PUT** /instance-settings | Update instance settings |
| [**mcpSettingsControllerGetTools**](InstanceSettingsApi.md#mcpsettingscontrollergettools) | **GET** /instance-settings/mcp/tools | List MCP tools |



## instanceSettingsControllerGetDisplaySettings

> DisplaySettingsDto instanceSettingsControllerGetDisplaySettings()

How dates and language are shown

Language, time zone and time format: what every page needs to display dates, for anyone who can open the workspace. The rest of the settings need settings.view.

### Example

```ts
import {
  Configuration,
  InstanceSettingsApi,
} from '@workspace/api-client';
import type { InstanceSettingsControllerGetDisplaySettingsRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new InstanceSettingsApi();

  try {
    const data = await api.instanceSettingsControllerGetDisplaySettings();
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

[**DisplaySettingsDto**](DisplaySettingsDto.md)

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


## instanceSettingsControllerGetSettings

> InstanceSettingsResponseDto instanceSettingsControllerGetSettings()

Get instance settings

Retrieve global instance-level settings used across the entire application.

### Example

```ts
import {
  Configuration,
  InstanceSettingsApi,
} from '@workspace/api-client';
import type { InstanceSettingsControllerGetSettingsRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new InstanceSettingsApi();

  try {
    const data = await api.instanceSettingsControllerGetSettings();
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

[**InstanceSettingsResponseDto**](InstanceSettingsResponseDto.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | Instance settings payload |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## instanceSettingsControllerUpdateSettings

> InstanceSettingsResponseDto instanceSettingsControllerUpdateSettings(updateInstanceSettingsDto)

Update instance settings

Update global instance-level settings used across the entire application.

### Example

```ts
import {
  Configuration,
  InstanceSettingsApi,
} from '@workspace/api-client';
import type { InstanceSettingsControllerUpdateSettingsRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new InstanceSettingsApi();

  const body = {
    // UpdateInstanceSettingsDto
    updateInstanceSettingsDto: ...,
  } satisfies InstanceSettingsControllerUpdateSettingsRequest;

  try {
    const data = await api.instanceSettingsControllerUpdateSettings(body);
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
| **updateInstanceSettingsDto** | [UpdateInstanceSettingsDto](UpdateInstanceSettingsDto.md) |  | |

### Return type

[**InstanceSettingsResponseDto**](InstanceSettingsResponseDto.md)

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: `application/json`
- **Accept**: `application/json`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** | Updated instance settings payload |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## mcpSettingsControllerGetTools

> Array&lt;McpToolSummaryDto&gt; mcpSettingsControllerGetTools()

List MCP tools

Returns every tool exposed by the MCP server — name, description, input parameters, and annotations — introspected directly from the registered tool definitions.

### Example

```ts
import {
  Configuration,
  InstanceSettingsApi,
} from '@workspace/api-client';
import type { McpSettingsControllerGetToolsRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new InstanceSettingsApi();

  try {
    const data = await api.mcpSettingsControllerGetTools();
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

[**Array&lt;McpToolSummaryDto&gt;**](McpToolSummaryDto.md)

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

