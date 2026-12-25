
# WorkflowVersionDto


## Properties

Name | Type
------------ | -------------
`revision` | number
`actor` | string
`note` | string
`changes` | [Array&lt;WorkflowChangeDto&gt;](WorkflowChangeDto.md)
`restoredFrom` | number
`createdAt` | Date

## Example

```typescript
import type { WorkflowVersionDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "revision": null,
  "actor": null,
  "note": null,
  "changes": null,
  "restoredFrom": null,
  "createdAt": null,
} satisfies WorkflowVersionDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as WorkflowVersionDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


