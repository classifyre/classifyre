
# WorkflowOutputDto


## Properties

Name | Type
------------ | -------------
`name` | string
`description` | string
`columns` | [Array&lt;WorkflowOutputColumnDto&gt;](WorkflowOutputColumnDto.md)
`design` | object

## Example

```typescript
import type { WorkflowOutputDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "name": null,
  "description": null,
  "columns": null,
  "design": null,
} satisfies WorkflowOutputDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as WorkflowOutputDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


