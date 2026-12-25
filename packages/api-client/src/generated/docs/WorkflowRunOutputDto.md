
# WorkflowRunOutputDto


## Properties

Name | Type
------------ | -------------
`name` | string
`rowCount` | number
`bytes` | number

## Example

```typescript
import type { WorkflowRunOutputDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "name": null,
  "rowCount": null,
  "bytes": null,
} satisfies WorkflowRunOutputDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as WorkflowRunOutputDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


