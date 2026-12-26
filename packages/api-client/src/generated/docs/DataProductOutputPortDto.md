
# DataProductOutputPortDto


## Properties

Name | Type
------------ | -------------
`id` | string
`dataProductId` | string
`portName` | string
`displayName` | string
`description` | string
`portType` | string
`workflow` | [PortWorkflowDto](PortWorkflowDto.md)
`external` | [ExternalPortViewDto](ExternalPortViewDto.md)
`backingAssetId` | string
`isPublished` | boolean
`hasUnpublishedChanges` | boolean
`draft` | [OutputPortDraftDto](OutputPortDraftDto.md)
`sqlName` | string
`owningGroup` | [DataProductGroupDto](DataProductGroupDto.md)
`sqlDefinition` | string
`revision` | number
`isRequiredForHealth` | boolean
`sqlGatewayOverride` | boolean
`runtimeStatus` | string
`unavailableWhy` | string
`canQuery` | boolean
`columnCount` | number
`maskedColumnCount` | number
`inputCount` | number
`columns` | [Array&lt;DataProductColumnDto&gt;](DataProductColumnDto.md)
`inputs` | [Array&lt;DataProductInputPortDto&gt;](DataProductInputPortDto.md)
`sampleQueries` | [Array&lt;OutputPortSampleQueryDto&gt;](OutputPortSampleQueryDto.md)
`context` | [DataProductContextDto](DataProductContextDto.md)
`createdAt` | Date
`updatedAt` | Date

## Example

```typescript
import type { DataProductOutputPortDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "dataProductId": null,
  "portName": null,
  "displayName": null,
  "description": null,
  "portType": null,
  "workflow": null,
  "external": null,
  "backingAssetId": null,
  "isPublished": null,
  "hasUnpublishedChanges": null,
  "draft": null,
  "sqlName": null,
  "owningGroup": null,
  "sqlDefinition": null,
  "revision": null,
  "isRequiredForHealth": null,
  "sqlGatewayOverride": null,
  "runtimeStatus": null,
  "unavailableWhy": null,
  "canQuery": null,
  "columnCount": null,
  "maskedColumnCount": null,
  "inputCount": null,
  "columns": null,
  "inputs": null,
  "sampleQueries": null,
  "context": null,
  "createdAt": null,
  "updatedAt": null,
} satisfies DataProductOutputPortDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as DataProductOutputPortDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


