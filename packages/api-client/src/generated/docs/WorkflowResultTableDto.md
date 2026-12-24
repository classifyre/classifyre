
# WorkflowResultTableDto


## Properties

Name | Type
------------ | -------------
`name` | string
`assetId` | string
`sqlName` | string
`reason` | string

## Example

```typescript
import type { WorkflowResultTableDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "name": null,
  "assetId": null,
  "sqlName": null,
  "reason": null,
} satisfies WorkflowResultTableDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as WorkflowResultTableDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


