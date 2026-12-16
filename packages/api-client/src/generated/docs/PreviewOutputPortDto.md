
# PreviewOutputPortDto


## Properties

Name | Type
------------ | -------------
`portType` | string
`sqlDefinition` | string
`sourceAssetId` | string
`selectedColumns` | Array&lt;string&gt;
`owningGroupId` | string
`existingPortId` | string

## Example

```typescript
import type { PreviewOutputPortDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "portType": null,
  "sqlDefinition": null,
  "sourceAssetId": null,
  "selectedColumns": null,
  "owningGroupId": null,
  "existingPortId": null,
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


