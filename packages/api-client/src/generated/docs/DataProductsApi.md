# DataProductsApi

All URIs are relative to *http://localhost*

| Method | HTTP request | Description |
|------------- | ------------- | -------------|
| [**dataProductsControllerAddGrant**](DataProductsApi.md#dataproductscontrolleraddgrant) | **POST** /data-products/{id}/grants | Grant a group Data reader access across all Output Ports of this Data Product |
| [**dataProductsControllerAddOutputPort**](DataProductsApi.md#dataproductscontrolleraddoutputport) | **POST** /data-products/{id}/output-ports | Add an Output Port: published when it has SQL and nobody has to approve first, else a draft |
| [**dataProductsControllerBlockInput**](DataProductsApi.md#dataproductscontrollerblockinput) | **POST** /data-products/{id}/blocks | Upstream table/source owner blocks a Data Product Input Port immediately |
| [**dataProductsControllerByPortAsset**](DataProductsApi.md#dataproductscontrollerbyportasset) | **GET** /data-products/by-port-asset/{assetId} | Look up the parent Data Product for an Output Port backing Asset |
| [**dataProductsControllerClaim**](DataProductsApi.md#dataproductscontrollerclaim) | **POST** /data-products/{id}/claim | Take a proposed Data Product on for a group |
| [**dataProductsControllerConsumers**](DataProductsApi.md#dataproductscontrollerconsumers) | **GET** /data-products/{id}/consumers | Who uses a Data Product: products built on it, SQL connections and MCP readers of the last 30 days |
| [**dataProductsControllerCreate**](DataProductsApi.md#dataproductscontrollercreate) | **POST** /data-products | Create a Data Product, or propose one by leaving out the owning group |
| [**dataProductsControllerCreateDomain**](DataProductsApi.md#dataproductscontrollercreatedomain) | **POST** /data-products/domains | Start a domain, a glossary term of the \&quot;Domains\&quot; scheme, or get the one with this name |
| [**dataProductsControllerDecideAccessRequest**](DataProductsApi.md#dataproductscontrollerdecideaccessrequest) | **POST** /data-products/{id}/access-requests/{requestId}/decide | Approve or deny a Data Product access request |
| [**dataProductsControllerDecideConsent**](DataProductsApi.md#dataproductscontrollerdecideconsent) | **POST** /data-products/{id}/input-consents/{assetId}/decide | An owner or steward allows or refuses the use of a table |
| [**dataProductsControllerExportBundle**](DataProductsApi.md#dataproductscontrollerexportbundle) | **GET** /data-products/{id}/bundle | Download the ODPS document, the ODCS contract of every published port and the Ossie documents of the metrics as a ZIP |
| [**dataProductsControllerExportOdps**](DataProductsApi.md#dataproductscontrollerexportodps) | **GET** /data-products/{id}/odps | Export the Bitol ODPS v1.1.0 document; contractId names the ODCS contract of each port |
| [**dataProductsControllerExternalTarget**](DataProductsApi.md#dataproductscontrollerexternaltarget) | **GET** /data-products/external-target/{assetId} | A scanned table to share as an external Data Product port: its columns with the masks they inherit, which are restricted (also through lineage), and where it comes from |
| [**dataProductsControllerGet**](DataProductsApi.md#dataproductscontrollerget) | **GET** /data-products/{id} | Get full Data Product specification and ports |
| [**dataProductsControllerImportOdps**](DataProductsApi.md#dataproductscontrollerimportodps) | **POST** /data-products/import-odps | Dry-run or apply a Bitol ODPS v1.1.0 YAML Data Product manifest, checked against the official schema |
| [**dataProductsControllerInputConsents**](DataProductsApi.md#dataproductscontrollerinputconsents) | **GET** /data-products/input-consents | Data Products that asked to use a table or source, and the answer |
| [**dataProductsControllerInputOptions**](DataProductsApi.md#dataproductscontrollerinputoptions) | **GET** /data-products/input-options | What each visible table needs before a Data Product can use it: nothing, an approval already given, or an owner who is asked |
| [**dataProductsControllerList**](DataProductsApi.md#dataproductscontrollerlist) | **GET** /data-products | List Data Products in the workspace storefront |
| [**dataProductsControllerMakeMainVersion**](DataProductsApi.md#dataproductscontrollermakemainversion) | **POST** /data-products/{id}/versions/{versionId}/main | Make a version the one products.&lt;slug&gt;.&lt;port&gt; gives |
| [**dataProductsControllerNextVersion**](DataProductsApi.md#dataproductscontrollernextversion) | **GET** /data-products/{id}/versions/next | What the next version would be, and what it would change |
| [**dataProductsControllerOptions**](DataProductsApi.md#dataproductscontrolleroptions) | **GET** /data-products/options | Publishing capabilities, eligible owning groups, domains, and editable Data Products |
| [**dataProductsControllerPendingDecisions**](DataProductsApi.md#dataproductscontrollerpendingdecisions) | **GET** /data-products/pending-decisions | Approvals waiting for the caller, and proposals a team of theirs can claim |
| [**dataProductsControllerPreviewPort**](DataProductsApi.md#dataproductscontrollerpreviewport) | **POST** /data-products/preview-port | Pre-flight Output Port check: auto-derived Input Ports, owning-group access, strict-floor column preview, and breaking-change check |
| [**dataProductsControllerPublishPort**](DataProductsApi.md#dataproductscontrollerpublishport) | **POST** /data-products/{id}/output-ports/{portId}/publish | Publish the draft of an Output Port, or ask the owners whose approval is missing |
| [**dataProductsControllerPublishVersion**](DataProductsApi.md#dataproductscontrollerpublishversion) | **POST** /data-products/{id}/publish-version | Publish the changed drafts as the next version, or ask the owners whose approval is missing |
| [**dataProductsControllerRemoveGrant**](DataProductsApi.md#dataproductscontrollerremovegrant) | **DELETE** /data-products/{id}/grants/{grantId} | Revoke a group grant from a Data Product |
| [**dataProductsControllerRemoveOutputPort**](DataProductsApi.md#dataproductscontrollerremoveoutputport) | **DELETE** /data-products/{id}/output-ports/{portId} | Remove an Output Port from a Data Product |
| [**dataProductsControllerRequestAccess**](DataProductsApi.md#dataproductscontrollerrequestaccess) | **POST** /data-products/{id}/access-requests | Request Data reader access to a Data Product |
| [**dataProductsControllerRequestConsent**](DataProductsApi.md#dataproductscontrollerrequestconsent) | **POST** /data-products/{id}/input-consents/request | Ask the owners of governed inputs for approval |
| [**dataProductsControllerRetireVersion**](DataProductsApi.md#dataproductscontrollerretireversion) | **POST** /data-products/{id}/versions/{versionId}/retire | Close the own address of a version |
| [**dataProductsControllerSaveDraft**](DataProductsApi.md#dataproductscontrollersavedraft) | **PUT** /data-products/{id}/output-ports/{portId}/draft | Save the canvas and SQL of an Output Port; readers keep the published version |
| [**dataProductsControllerServeVersion**](DataProductsApi.md#dataproductscontrollerserveversion) | **POST** /data-products/{id}/versions/{versionId}/serve | Make a retired version readable again, at its own address |
| [**dataProductsControllerSuggestInputs**](DataProductsApi.md#dataproductscontrollersuggestinputs) | **POST** /data-products/suggest-inputs | Tables and Data Products a Data Product could be built from, with the reasons: its name and description, foreign keys, lineage and key columns. Only what the caller can see. |
| [**dataProductsControllerTransitionLifecycle**](DataProductsApi.md#dataproductscontrollertransitionlifecycle) | **POST** /data-products/{id}/lifecycle | Transition Data Product lifecycle or badge (runs Certification Gate for Certified) |
| [**dataProductsControllerUnblockInput**](DataProductsApi.md#dataproductscontrollerunblockinput) | **DELETE** /data-products/{id}/blocks/{inputPortId} | Lift an upstream owner block on an Input Port |
| [**dataProductsControllerUpdate**](DataProductsApi.md#dataproductscontrollerupdate) | **PATCH** /data-products/{id} | Update Data Product metadata, SLA, glossary terms, or SQL gateway toggle |
| [**dataProductsControllerUpdateOutputPort**](DataProductsApi.md#dataproductscontrollerupdateoutputport) | **PATCH** /data-products/{id}/output-ports/{portId} | Update an Output Port definition or metadata |
| [**dataProductsControllerUses**](DataProductsApi.md#dataproductscontrolleruses) | **GET** /data-products/uses | List Data Products consuming an upstream table or source (with 30d reads and block controls) |
| [**heldObjectsControllerList**](DataProductsApi.md#heldobjectscontrollerlist) | **GET** /data-products/held-objects | Which tables of Data Products hold which business object |
| [**productSemanticsControllerApplyProposal**](DataProductsApi.md#productsemanticscontrollerapplyproposal) | **POST** /data-products/{id}/semantics/proposal | Put proposed metrics, keys and links into the draft |
| [**productSemanticsControllerCheck**](DataProductsApi.md#productsemanticscontrollercheck) | **POST** /data-products/{id}/semantics/check | Check the draft with your rights: keys, links and one value per metric. Read the draft until &#x60;check.status&#x60; is no longer &#x60;running&#x60; |
| [**productSemanticsControllerDiscardDraft**](DataProductsApi.md#productsemanticscontrollerdiscarddraft) | **DELETE** /data-products/{id}/semantics/draft | Discard the draft of the metrics |
| [**productSemanticsControllerDraft**](DataProductsApi.md#productsemanticscontrollerdraft) | **GET** /data-products/{id}/semantics/draft | The draft of the metrics, and its last check |
| [**productSemanticsControllerImportOssie**](DataProductsApi.md#productsemanticscontrollerimportossie) | **POST** /data-products/{id}/semantics/import | Read metrics, keys and links from Apache Ossie files: a report, and with &#x60;apply&#x60; the draft. Nothing is published, and no table or source is added. |
| [**productSemanticsControllerMetrics**](DataProductsApi.md#productsemanticscontrollermetrics) | **GET** /data-products/{id}/metrics | The published metrics, what they can be split by, and which you can use |
| [**productSemanticsControllerOssie**](DataProductsApi.md#productsemanticscontrollerossie) | **GET** /data-products/{id}/ossie | The metrics and business objects as Apache Ossie documents, without what you may not see |
| [**productSemanticsControllerPublish**](DataProductsApi.md#productsemanticscontrollerpublish) | **POST** /data-products/{id}/semantics/publish | Publish the checked draft as a version |
| [**productSemanticsControllerQuery**](DataProductsApi.md#productsemanticscontrollerquery) | **POST** /data-products/{id}/metrics/query | Ask for metrics. Answers with a query run: poll it, then fetch its result |
| [**productSemanticsControllerSaveDraft**](DataProductsApi.md#productsemanticscontrollersavedraft) | **PUT** /data-products/{id}/semantics/draft | Save the draft of the metrics; readers keep what they have |
| [**productSemanticsControllerSuggestions**](DataProductsApi.md#productsemanticscontrollersuggestions) | **GET** /data-products/{id}/semantics/suggestions | Keys, links and first metrics the catalog suggests |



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

Add an Output Port: published when it has SQL and nobody has to approve first, else a draft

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


## dataProductsControllerClaim

> DataProductDto dataProductsControllerClaim(id, claimDataProductDto)

Take a proposed Data Product on for a group

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerClaimRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    id: id_example,
    // ClaimDataProductDto
    claimDataProductDto: ...,
  } satisfies DataProductsControllerClaimRequest;

  try {
    const data = await api.dataProductsControllerClaim(body);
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
| **claimDataProductDto** | [ClaimDataProductDto](ClaimDataProductDto.md) |  | |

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


## dataProductsControllerConsumers

> DataProductConsumersDto dataProductsControllerConsumers(id)

Who uses a Data Product: products built on it, SQL connections and MCP readers of the last 30 days

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerConsumersRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    id: id_example,
  } satisfies DataProductsControllerConsumersRequest;

  try {
    const data = await api.dataProductsControllerConsumers(body);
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

[**DataProductConsumersDto**](DataProductConsumersDto.md)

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

Create a Data Product, or propose one by leaving out the owning group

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


## dataProductsControllerCreateDomain

> DataProductGlossaryTermDto dataProductsControllerCreateDomain(createDataProductDomainDto)

Start a domain, a glossary term of the \&quot;Domains\&quot; scheme, or get the one with this name

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerCreateDomainRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // CreateDataProductDomainDto
    createDataProductDomainDto: ...,
  } satisfies DataProductsControllerCreateDomainRequest;

  try {
    const data = await api.dataProductsControllerCreateDomain(body);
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
| **createDataProductDomainDto** | [CreateDataProductDomainDto](CreateDataProductDomainDto.md) |  | |

### Return type

[**DataProductGlossaryTermDto**](DataProductGlossaryTermDto.md)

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


## dataProductsControllerDecideConsent

> DataProductConsentRequestDto dataProductsControllerDecideConsent(id, assetId, decideInputConsentDto)

An owner or steward allows or refuses the use of a table

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerDecideConsentRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    id: id_example,
    // string
    assetId: assetId_example,
    // DecideInputConsentDto
    decideInputConsentDto: ...,
  } satisfies DataProductsControllerDecideConsentRequest;

  try {
    const data = await api.dataProductsControllerDecideConsent(body);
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
| **assetId** | `string` |  | [Defaults to `undefined`] |
| **decideInputConsentDto** | [DecideInputConsentDto](DecideInputConsentDto.md) |  | |

### Return type

[**DataProductConsentRequestDto**](DataProductConsentRequestDto.md)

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


## dataProductsControllerExportBundle

> Blob dataProductsControllerExportBundle(id)

Download the ODPS document, the ODCS contract of every published port and the Ossie documents of the metrics as a ZIP

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerExportBundleRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    id: id_example,
  } satisfies DataProductsControllerExportBundleRequest;

  try {
    const data = await api.dataProductsControllerExportBundle(body);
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

**Blob**

### Authorization

No authorization required

### HTTP request headers

- **Content-Type**: Not defined
- **Accept**: `application/zip`


### HTTP response details
| Status code | Description | Response headers |
|-------------|-------------|------------------|
| **200** |  |  -  |

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


## dataProductsControllerExportOdps

> OdpsExportDto dataProductsControllerExportOdps(id)

Export the Bitol ODPS v1.1.0 document; contractId names the ODCS contract of each port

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


## dataProductsControllerExternalTarget

> ExternalTargetDto dataProductsControllerExternalTarget(assetId)

A scanned table to share as an external Data Product port: its columns with the masks they inherit, which are restricted (also through lineage), and where it comes from

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerExternalTargetRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    assetId: assetId_example,
  } satisfies DataProductsControllerExternalTargetRequest;

  try {
    const data = await api.dataProductsControllerExternalTarget(body);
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

[**ExternalTargetDto**](ExternalTargetDto.md)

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

Dry-run or apply a Bitol ODPS v1.1.0 YAML Data Product manifest, checked against the official schema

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


## dataProductsControllerInputConsents

> Array&lt;DataProductConsentRequestDto&gt; dataProductsControllerInputConsents(scopeType, scopeId)

Data Products that asked to use a table or source, and the answer

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerInputConsentsRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // 'asset' | 'source'
    scopeType: scopeType_example,
    // string
    scopeId: scopeId_example,
  } satisfies DataProductsControllerInputConsentsRequest;

  try {
    const data = await api.dataProductsControllerInputConsents(body);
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

[**Array&lt;DataProductConsentRequestDto&gt;**](DataProductConsentRequestDto.md)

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


## dataProductsControllerInputOptions

> Array&lt;DataProductInputOptionDto&gt; dataProductsControllerInputOptions(productId)

What each visible table needs before a Data Product can use it: nothing, an approval already given, or an owner who is asked

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerInputOptionsRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string (optional)
    productId: productId_example,
  } satisfies DataProductsControllerInputOptionsRequest;

  try {
    const data = await api.dataProductsControllerInputOptions(body);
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
| **productId** | `string` |  | [Optional] [Defaults to `undefined`] |

### Return type

[**Array&lt;DataProductInputOptionDto&gt;**](DataProductInputOptionDto.md)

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


## dataProductsControllerList

> Array&lt;DataProductSummaryDto&gt; dataProductsControllerList(domain, badge, health, lifecycle, glossaryTermId, q, mine)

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
    // string | Id or key of a domain, or several separated by commas (optional)
    domain: domain_example,
    // string (optional)
    badge: badge_example,
    // string (optional)
    health: health_example,
    // string | Without it, retired Data Products are left out (optional)
    lifecycle: lifecycle_example,
    // string (optional)
    glossaryTermId: glossaryTermId_example,
    // string (optional)
    q: q_example,
    // string | true: only the ones the signed-in person owns or stews, or whose owning group they belong to (optional)
    mine: mine_example,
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
| **domain** | `string` | Id or key of a domain, or several separated by commas | [Optional] [Defaults to `undefined`] |
| **badge** | `string` |  | [Optional] [Defaults to `undefined`] |
| **health** | `string` |  | [Optional] [Defaults to `undefined`] |
| **lifecycle** | `string` | Without it, retired Data Products are left out | [Optional] [Defaults to `undefined`] |
| **glossaryTermId** | `string` |  | [Optional] [Defaults to `undefined`] |
| **q** | `string` |  | [Optional] [Defaults to `undefined`] |
| **mine** | `string` | true: only the ones the signed-in person owns or stews, or whose owning group they belong to | [Optional] [Defaults to `undefined`] |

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


## dataProductsControllerMakeMainVersion

> DataProductDto dataProductsControllerMakeMainVersion(id, versionId, makeMainVersionDto)

Make a version the one products.&lt;slug&gt;.&lt;port&gt; gives

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerMakeMainVersionRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    id: id_example,
    // string
    versionId: versionId_example,
    // MakeMainVersionDto
    makeMainVersionDto: ...,
  } satisfies DataProductsControllerMakeMainVersionRequest;

  try {
    const data = await api.dataProductsControllerMakeMainVersion(body);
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
| **versionId** | `string` |  | [Defaults to `undefined`] |
| **makeMainVersionDto** | [MakeMainVersionDto](MakeMainVersionDto.md) |  | |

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


## dataProductsControllerNextVersion

> NextVersionDto dataProductsControllerNextVersion(id)

What the next version would be, and what it would change

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerNextVersionRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    id: id_example,
  } satisfies DataProductsControllerNextVersionRequest;

  try {
    const data = await api.dataProductsControllerNextVersion(body);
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

[**NextVersionDto**](NextVersionDto.md)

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


## dataProductsControllerPendingDecisions

> DataProductPendingDecisionsDto dataProductsControllerPendingDecisions()

Approvals waiting for the caller, and proposals a team of theirs can claim

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerPendingDecisionsRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  try {
    const data = await api.dataProductsControllerPendingDecisions();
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

[**DataProductPendingDecisionsDto**](DataProductPendingDecisionsDto.md)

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


## dataProductsControllerPublishPort

> PublishOutputPortResultDto dataProductsControllerPublishPort(id, portId)

Publish the draft of an Output Port, or ask the owners whose approval is missing

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerPublishPortRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    id: id_example,
    // string
    portId: portId_example,
  } satisfies DataProductsControllerPublishPortRequest;

  try {
    const data = await api.dataProductsControllerPublishPort(body);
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

[**PublishOutputPortResultDto**](PublishOutputPortResultDto.md)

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


## dataProductsControllerPublishVersion

> PublishOutputPortResultDto dataProductsControllerPublishVersion(id, publishDataProductVersionDto)

Publish the changed drafts as the next version, or ask the owners whose approval is missing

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

[**PublishOutputPortResultDto**](PublishOutputPortResultDto.md)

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

> DataProductDto dataProductsControllerRemoveOutputPort(id, portId, metrics)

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
    // 'drop_broken' | Removes the metrics and links this would break. Without it, such a version is refused (409 `METRICS_WOULD_BREAK`). (optional)
    metrics: metrics_example,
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
| **metrics** | `drop_broken` | Removes the metrics and links this would break. Without it, such a version is refused (409 &#x60;METRICS_WOULD_BREAK&#x60;). | [Optional] [Defaults to `undefined`] [Enum: drop_broken] |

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


## dataProductsControllerRequestConsent

> DataProductDto dataProductsControllerRequestConsent(id, requestInputConsentDto)

Ask the owners of governed inputs for approval

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerRequestConsentRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    id: id_example,
    // RequestInputConsentDto
    requestInputConsentDto: ...,
  } satisfies DataProductsControllerRequestConsentRequest;

  try {
    const data = await api.dataProductsControllerRequestConsent(body);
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
| **requestInputConsentDto** | [RequestInputConsentDto](RequestInputConsentDto.md) |  | |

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


## dataProductsControllerRetireVersion

> DataProductDto dataProductsControllerRetireVersion(id, versionId)

Close the own address of a version

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerRetireVersionRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    id: id_example,
    // string
    versionId: versionId_example,
  } satisfies DataProductsControllerRetireVersionRequest;

  try {
    const data = await api.dataProductsControllerRetireVersion(body);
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
| **versionId** | `string` |  | [Defaults to `undefined`] |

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


## dataProductsControllerSaveDraft

> SavedOutputPortDraftDto dataProductsControllerSaveDraft(id, portId, saveOutputPortDraftDto)

Save the canvas and SQL of an Output Port; readers keep the published version

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerSaveDraftRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    id: id_example,
    // string
    portId: portId_example,
    // SaveOutputPortDraftDto
    saveOutputPortDraftDto: ...,
  } satisfies DataProductsControllerSaveDraftRequest;

  try {
    const data = await api.dataProductsControllerSaveDraft(body);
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
| **saveOutputPortDraftDto** | [SaveOutputPortDraftDto](SaveOutputPortDraftDto.md) |  | |

### Return type

[**SavedOutputPortDraftDto**](SavedOutputPortDraftDto.md)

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


## dataProductsControllerServeVersion

> DataProductDto dataProductsControllerServeVersion(id, versionId)

Make a retired version readable again, at its own address

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerServeVersionRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    id: id_example,
    // string
    versionId: versionId_example,
  } satisfies DataProductsControllerServeVersionRequest;

  try {
    const data = await api.dataProductsControllerServeVersion(body);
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
| **versionId** | `string` |  | [Defaults to `undefined`] |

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


## dataProductsControllerSuggestInputs

> DataProductInputSuggestionsDto dataProductsControllerSuggestInputs(suggestDataProductInputsDto)

Tables and Data Products a Data Product could be built from, with the reasons: its name and description, foreign keys, lineage and key columns. Only what the caller can see.

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { DataProductsControllerSuggestInputsRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // SuggestDataProductInputsDto
    suggestDataProductInputsDto: ...,
  } satisfies DataProductsControllerSuggestInputsRequest;

  try {
    const data = await api.dataProductsControllerSuggestInputs(body);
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
| **suggestDataProductInputsDto** | [SuggestDataProductInputsDto](SuggestDataProductInputsDto.md) |  | |

### Return type

[**DataProductInputSuggestionsDto**](DataProductInputSuggestionsDto.md)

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


## heldObjectsControllerList

> Array&lt;HeldObjectDto&gt; heldObjectsControllerList(term)

Which tables of Data Products hold which business object

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { HeldObjectsControllerListRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string | Key of a business object; all of them without. (optional)
    term: term_example,
  } satisfies HeldObjectsControllerListRequest;

  try {
    const data = await api.heldObjectsControllerList(body);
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
| **term** | `string` | Key of a business object; all of them without. | [Optional] [Defaults to `undefined`] |

### Return type

[**Array&lt;HeldObjectDto&gt;**](HeldObjectDto.md)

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


## productSemanticsControllerApplyProposal

> SemanticsDraftDto productSemanticsControllerApplyProposal(id, applyMetricsProposalDto)

Put proposed metrics, keys and links into the draft

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { ProductSemanticsControllerApplyProposalRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    id: id_example,
    // ApplyMetricsProposalDto
    applyMetricsProposalDto: ...,
  } satisfies ProductSemanticsControllerApplyProposalRequest;

  try {
    const data = await api.productSemanticsControllerApplyProposal(body);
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
| **applyMetricsProposalDto** | [ApplyMetricsProposalDto](ApplyMetricsProposalDto.md) |  | |

### Return type

[**SemanticsDraftDto**](SemanticsDraftDto.md)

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


## productSemanticsControllerCheck

> SemanticsDraftDto productSemanticsControllerCheck(id, semanticsDraftVersionDto)

Check the draft with your rights: keys, links and one value per metric. Read the draft until &#x60;check.status&#x60; is no longer &#x60;running&#x60;

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { ProductSemanticsControllerCheckRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    id: id_example,
    // SemanticsDraftVersionDto
    semanticsDraftVersionDto: ...,
  } satisfies ProductSemanticsControllerCheckRequest;

  try {
    const data = await api.productSemanticsControllerCheck(body);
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
| **semanticsDraftVersionDto** | [SemanticsDraftVersionDto](SemanticsDraftVersionDto.md) |  | |

### Return type

[**SemanticsDraftDto**](SemanticsDraftDto.md)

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


## productSemanticsControllerDiscardDraft

> SemanticsDraftDto productSemanticsControllerDiscardDraft(id, draftVersion)

Discard the draft of the metrics

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { ProductSemanticsControllerDiscardDraftRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    id: id_example,
    // number | The draft you saw; another one gives 409.
    draftVersion: 8.14,
  } satisfies ProductSemanticsControllerDiscardDraftRequest;

  try {
    const data = await api.productSemanticsControllerDiscardDraft(body);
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
| **draftVersion** | `number` | The draft you saw; another one gives 409. | [Defaults to `undefined`] |

### Return type

[**SemanticsDraftDto**](SemanticsDraftDto.md)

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


## productSemanticsControllerDraft

> SemanticsDraftDto productSemanticsControllerDraft(id)

The draft of the metrics, and its last check

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { ProductSemanticsControllerDraftRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    id: id_example,
  } satisfies ProductSemanticsControllerDraftRequest;

  try {
    const data = await api.productSemanticsControllerDraft(body);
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

[**SemanticsDraftDto**](SemanticsDraftDto.md)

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


## productSemanticsControllerImportOssie

> OssieImportReportDto productSemanticsControllerImportOssie(id, ossieImportDto)

Read metrics, keys and links from Apache Ossie files: a report, and with &#x60;apply&#x60; the draft. Nothing is published, and no table or source is added.

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { ProductSemanticsControllerImportOssieRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    id: id_example,
    // OssieImportDto
    ossieImportDto: ...,
  } satisfies ProductSemanticsControllerImportOssieRequest;

  try {
    const data = await api.productSemanticsControllerImportOssie(body);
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
| **ossieImportDto** | [OssieImportDto](OssieImportDto.md) |  | |

### Return type

[**OssieImportReportDto**](OssieImportReportDto.md)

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


## productSemanticsControllerMetrics

> ProductMetricsDto productSemanticsControllerMetrics(id, version)

The published metrics, what they can be split by, and which you can use

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { ProductSemanticsControllerMetricsRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    id: id_example,
    // string | A version that is still served; the main one if left out. (optional)
    version: version_example,
  } satisfies ProductSemanticsControllerMetricsRequest;

  try {
    const data = await api.productSemanticsControllerMetrics(body);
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
| **version** | `string` | A version that is still served; the main one if left out. | [Optional] [Defaults to `undefined`] |

### Return type

[**ProductMetricsDto**](ProductMetricsDto.md)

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


## productSemanticsControllerOssie

> OssieExportDto productSemanticsControllerOssie(id, version, format)

The metrics and business objects as Apache Ossie documents, without what you may not see

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { ProductSemanticsControllerOssieRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    id: id_example,
    // string | A version that is still served; the main one if left out. (optional)
    version: version_example,
    // OssieFormat | 0.1 is for tools that read nothing newer, and has the semantic model only. (optional)
    format: ...,
  } satisfies ProductSemanticsControllerOssieRequest;

  try {
    const data = await api.productSemanticsControllerOssie(body);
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
| **version** | `string` | A version that is still served; the main one if left out. | [Optional] [Defaults to `undefined`] |
| **format** | `OssieFormat` | 0.1 is for tools that read nothing newer, and has the semantic model only. | [Optional] [Defaults to `undefined`] [Enum: 0.3, 0.1] |

### Return type

[**OssieExportDto**](OssieExportDto.md)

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


## productSemanticsControllerPublish

> SemanticsDraftDto productSemanticsControllerPublish(id, publishSemanticsDto)

Publish the checked draft as a version

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { ProductSemanticsControllerPublishRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    id: id_example,
    // PublishSemanticsDto
    publishSemanticsDto: ...,
  } satisfies ProductSemanticsControllerPublishRequest;

  try {
    const data = await api.productSemanticsControllerPublish(body);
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
| **publishSemanticsDto** | [PublishSemanticsDto](PublishSemanticsDto.md) |  | |

### Return type

[**SemanticsDraftDto**](SemanticsDraftDto.md)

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


## productSemanticsControllerQuery

> QueryRunDto productSemanticsControllerQuery(id, metricQueryDto)

Ask for metrics. Answers with a query run: poll it, then fetch its result

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { ProductSemanticsControllerQueryRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    id: id_example,
    // MetricQueryDto
    metricQueryDto: ...,
  } satisfies ProductSemanticsControllerQueryRequest;

  try {
    const data = await api.productSemanticsControllerQuery(body);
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
| **metricQueryDto** | [MetricQueryDto](MetricQueryDto.md) |  | |

### Return type

[**QueryRunDto**](QueryRunDto.md)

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


## productSemanticsControllerSaveDraft

> SemanticsDraftDto productSemanticsControllerSaveDraft(id, saveSemanticsDraftDto)

Save the draft of the metrics; readers keep what they have

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { ProductSemanticsControllerSaveDraftRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    id: id_example,
    // SaveSemanticsDraftDto
    saveSemanticsDraftDto: ...,
  } satisfies ProductSemanticsControllerSaveDraftRequest;

  try {
    const data = await api.productSemanticsControllerSaveDraft(body);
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
| **saveSemanticsDraftDto** | [SaveSemanticsDraftDto](SaveSemanticsDraftDto.md) |  | |

### Return type

[**SemanticsDraftDto**](SemanticsDraftDto.md)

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


## productSemanticsControllerSuggestions

> SemanticsSuggestionsDto productSemanticsControllerSuggestions(id)

Keys, links and first metrics the catalog suggests

### Example

```ts
import {
  Configuration,
  DataProductsApi,
} from '@workspace/api-client';
import type { ProductSemanticsControllerSuggestionsRequest } from '@workspace/api-client';

async function example() {
  console.log("🚀 Testing @workspace/api-client SDK...");
  const api = new DataProductsApi();

  const body = {
    // string
    id: id_example,
  } satisfies ProductSemanticsControllerSuggestionsRequest;

  try {
    const data = await api.productSemanticsControllerSuggestions(body);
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

[**SemanticsSuggestionsDto**](SemanticsSuggestionsDto.md)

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

