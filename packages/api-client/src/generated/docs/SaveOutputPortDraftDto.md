
# SaveOutputPortDraftDto


## Properties

Name | Type
------------ | -------------
`baseVersion` | number
`spec` | object
`sql` | string
`sqlEdited` | boolean
`external` | [ExternalPortSpecDto](ExternalPortSpecDto.md)
`workflow` | [WorkflowPortSpecDto](WorkflowPortSpecDto.md)

## Example

```typescript
import type { SaveOutputPortDraftDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "baseVersion": null,
  "spec": null,
  "sql": null,
  "sqlEdited": null,
  "external": null,
  "workflow": null,
} satisfies SaveOutputPortDraftDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as SaveOutputPortDraftDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


