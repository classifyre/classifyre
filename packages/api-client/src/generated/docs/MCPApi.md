# MCPApi

All URIs are relative to *http://localhost*

| Method | HTTP request | Description |
|------------- | ------------- | -------------|
| [**tenantMcpControllerCreate**](MCPApi.md#tenantmcpcontrollercreate) | **POST** /tenant/mcp/tokens | Create an MCP token; the token is returned once |
| [**tenantMcpControllerList**](MCPApi.md#tenantmcpcontrollerlist) | **GET** /tenant/mcp/tokens | MCP tokens: your own, or the whole tenant’s for its access managers |
| [**tenantMcpControllerOverview**](MCPApi.md#tenantmcpcontrolleroverview) | **GET** /tenant/mcp/overview | How MCP clients connect to this tenant |
| [**tenantMcpControllerRemove**](MCPApi.md#tenantmcpcontrollerremove) | **DELETE** /tenant/mcp/tokens/{id} | Delete an MCP token; it stops working at once |
| [**tenantMcpControllerUpdate**](MCPApi.md#tenantmcpcontrollerupdate) | **PATCH** /tenant/mcp/tokens/{id} | Rename, revoke, restore or re-limit an MCP token |
| [**tenantMcpControllerWorkspaces**](MCPApi.md#tenantmcpcontrollerworkspaces) | **GET** /tenant/mcp/workspaces | Workspaces the caller can see, to limit a token to |
| [**workspaceMcpConnectionsControllerList**](MCPApi.md#workspacemcpconnectionscontrollerlist) | **GET** /mcp-connections | MCP connections that reach this workspace |



## tenantMcpControllerCreate

> TenantMcpTokenCreatedDto tenantMcpControllerCreate(createTenantMcpTokenDto)

Create an MCP token; the token is returned once

### Example

```ts
import {
  Configuration,
  MCPApi,
} from '@workspace/api-client';
import type { TenantMcpControllerCreateRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new MCPApi();

  const body = {
    // CreateTenantMcpTokenDto
    createTenantMcpTokenDto: ...,
  } satisfies TenantMcpControllerCreateRequest;

  try {
    const data = await api.tenantMcpControllerCreate(body);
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
| **createTenantMcpTokenDto** | [CreateTenantMcpTokenDto](CreateTenantMcpTokenDto.md) |  | |

### Return type

[**TenantMcpTokenCreatedDto**](TenantMcpTokenCreatedDto.md)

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


## tenantMcpControllerList

> Array&lt;TenantMcpTokenDto&gt; tenantMcpControllerList()

MCP tokens: your own, or the whole tenant’s for its access managers

### Example

```ts
import {
  Configuration,
  MCPApi,
} from '@workspace/api-client';
import type { TenantMcpControllerListRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new MCPApi();

  try {
    const data = await api.tenantMcpControllerList();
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

[**Array&lt;TenantMcpTokenDto&gt;**](TenantMcpTokenDto.md)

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


## tenantMcpControllerOverview

> McpOverviewResponseDto tenantMcpControllerOverview()

How MCP clients connect to this tenant

### Example

```ts
import {
  Configuration,
  MCPApi,
} from '@workspace/api-client';
import type { TenantMcpControllerOverviewRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new MCPApi();

  try {
    const data = await api.tenantMcpControllerOverview();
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

[**McpOverviewResponseDto**](McpOverviewResponseDto.md)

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


## tenantMcpControllerRemove

> any tenantMcpControllerRemove(id)

Delete an MCP token; it stops working at once

### Example

```ts
import {
  Configuration,
  MCPApi,
} from '@workspace/api-client';
import type { TenantMcpControllerRemoveRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new MCPApi();

  const body = {
    // string
    id: id_example,
  } satisfies TenantMcpControllerRemoveRequest;

  try {
    const data = await api.tenantMcpControllerRemove(body);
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


## tenantMcpControllerUpdate

> TenantMcpTokenDto tenantMcpControllerUpdate(id, updateTenantMcpTokenDto)

Rename, revoke, restore or re-limit an MCP token

### Example

```ts
import {
  Configuration,
  MCPApi,
} from '@workspace/api-client';
import type { TenantMcpControllerUpdateRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new MCPApi();

  const body = {
    // string
    id: id_example,
    // UpdateTenantMcpTokenDto
    updateTenantMcpTokenDto: ...,
  } satisfies TenantMcpControllerUpdateRequest;

  try {
    const data = await api.tenantMcpControllerUpdate(body);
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
| **updateTenantMcpTokenDto** | [UpdateTenantMcpTokenDto](UpdateTenantMcpTokenDto.md) |  | |

### Return type

[**TenantMcpTokenDto**](TenantMcpTokenDto.md)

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


## tenantMcpControllerWorkspaces

> Array&lt;TenantMcpWorkspaceDto&gt; tenantMcpControllerWorkspaces()

Workspaces the caller can see, to limit a token to

### Example

```ts
import {
  Configuration,
  MCPApi,
} from '@workspace/api-client';
import type { TenantMcpControllerWorkspacesRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new MCPApi();

  try {
    const data = await api.tenantMcpControllerWorkspaces();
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

[**Array&lt;TenantMcpWorkspaceDto&gt;**](TenantMcpWorkspaceDto.md)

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


## workspaceMcpConnectionsControllerList

> WorkspaceMcpConnectionsDto workspaceMcpConnectionsControllerList()

MCP connections that reach this workspace

Tokens whose person can open this workspace and that reach it, with the roles that person holds here and how many MCP tools they may use to read and to change.

### Example

```ts
import {
  Configuration,
  MCPApi,
} from '@workspace/api-client';
import type { WorkspaceMcpConnectionsControllerListRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new MCPApi();

  try {
    const data = await api.workspaceMcpConnectionsControllerList();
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

[**WorkspaceMcpConnectionsDto**](WorkspaceMcpConnectionsDto.md)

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

