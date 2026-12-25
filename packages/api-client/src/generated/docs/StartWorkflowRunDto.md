
# StartWorkflowRunDto


## Properties

Name | Type
------------ | -------------
`kind` | [WorkflowRunKind](WorkflowRunKind.md)
`targetCellId` | string
`draft` | [WorkflowDraftDto](WorkflowDraftDto.md)

## Example

```typescript
import type { StartWorkflowRunDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "kind": null,
  "targetCellId": null,
  "draft": null,
} satisfies StartWorkflowRunDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as StartWorkflowRunDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


