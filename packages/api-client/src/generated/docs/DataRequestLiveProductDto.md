
# DataRequestLiveProductDto


## Properties

Name | Type
------------ | -------------
`dataProductId` | string
`outputPortId` | string
`backingAssetId` | string
`sqlName` | string
`productName` | string
`productSlug` | string
`portName` | string
`currentVersion` | string
`deliveredVersion` | string
`currentPortRevision` | number
`deliveredPortRevision` | number
`status` | string
`reason` | string

## Example

```typescript
import type { DataRequestLiveProductDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "dataProductId": null,
  "outputPortId": null,
  "backingAssetId": null,
  "sqlName": null,
  "productName": null,
  "productSlug": null,
  "portName": null,
  "currentVersion": null,
  "deliveredVersion": null,
  "currentPortRevision": null,
  "deliveredPortRevision": null,
  "status": null,
  "reason": null,
} satisfies DataRequestLiveProductDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as DataRequestLiveProductDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


