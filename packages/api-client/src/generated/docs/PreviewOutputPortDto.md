
# PreviewOutputPortDto


## Properties

Name | Type
------------ | -------------
`portType` | string
`external` | [ExternalPortSpecDto](ExternalPortSpecDto.md)
`sqlDefinition` | string
`dataProductId` | string
`owningGroupId` | string
`existingPortId` | string
`result` | [Array&lt;ResultContractColumnDto&gt;](ResultContractColumnDto.md)

## Example

```typescript
import type { PreviewOutputPortDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "portType": null,
  "external": null,
  "sqlDefinition": null,
  "dataProductId": null,
  "owningGroupId": null,
  "existingPortId": null,
  "result": null,
} satisfies PreviewOutputPortDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as PreviewOutputPortDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


