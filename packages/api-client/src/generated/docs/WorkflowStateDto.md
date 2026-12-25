
# WorkflowStateDto


## Properties

Name | Type
------------ | -------------
`revision` | number
`agentAccess` | boolean
`version` | [WorkflowVersionDto](WorkflowVersionDto.md)
`latestRun` | [WorkflowLatestRunDto](WorkflowLatestRunDto.md)

## Example

```typescript
import type { WorkflowStateDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "revision": null,
  "agentAccess": null,
  "version": null,
  "latestRun": null,
} satisfies WorkflowStateDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as WorkflowStateDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


