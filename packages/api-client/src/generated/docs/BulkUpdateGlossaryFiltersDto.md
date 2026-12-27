
# BulkUpdateGlossaryFiltersDto


## Properties

Name | Type
------------ | -------------
`query` | string
`entityType` | string
`kind` | string
`modelKind` | string
`schemeId` | string
`status` | Array&lt;string&gt;
`steward` | string

## Example

```typescript
import type { BulkUpdateGlossaryFiltersDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "query": null,
  "entityType": null,
  "kind": null,
  "modelKind": null,
  "schemeId": null,
  "status": null,
  "steward": null,
} satisfies BulkUpdateGlossaryFiltersDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as BulkUpdateGlossaryFiltersDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


