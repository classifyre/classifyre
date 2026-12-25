
# WorkflowRunErrorDto


## Properties

Name | Type
------------ | -------------
`code` | string
`message` | string
`cellId` | string
`line` | number

## Example

```typescript
import type { WorkflowRunErrorDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "code": null,
  "message": null,
  "cellId": null,
  "line": null,
} satisfies WorkflowRunErrorDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as WorkflowRunErrorDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


