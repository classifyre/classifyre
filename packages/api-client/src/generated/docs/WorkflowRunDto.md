
# WorkflowRunDto


## Properties

Name | Type
------------ | -------------
`id` | string
`workflowId` | string
`kind` | [WorkflowRunKind](WorkflowRunKind.md)
`status` | [WorkflowRunStatus](WorkflowRunStatus.md)
`revision` | number
`runAs` | [WorkflowOwnerDto](WorkflowOwnerDto.md)
`triggeredBy` | string
`targetCellId` | string
`outputs` | [Array&lt;WorkflowRunOutputDto&gt;](WorkflowRunOutputDto.md)
`error` | [WorkflowRunErrorDto](WorkflowRunErrorDto.md)
`runnerId` | string
`published` | boolean
`startedAt` | Date
`finishedAt` | Date
`createdAt` | Date

## Example

```typescript
import type { WorkflowRunDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "workflowId": null,
  "kind": null,
  "status": null,
  "revision": null,
  "runAs": null,
  "triggeredBy": null,
  "targetCellId": null,
  "outputs": null,
  "error": null,
  "runnerId": null,
  "published": null,
  "startedAt": null,
  "finishedAt": null,
  "createdAt": null,
} satisfies WorkflowRunDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as WorkflowRunDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


