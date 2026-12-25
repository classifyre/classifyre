
# WorkflowLatestRunDto


## Properties

Name | Type
------------ | -------------
`id` | string
`kind` | [WorkflowRunKind](WorkflowRunKind.md)
`status` | [WorkflowRunStatus](WorkflowRunStatus.md)
`triggeredBy` | string
`createdAt` | Date

## Example

```typescript
import type { WorkflowLatestRunDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "kind": null,
  "status": null,
  "triggeredBy": null,
  "createdAt": null,
} satisfies WorkflowLatestRunDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as WorkflowLatestRunDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


