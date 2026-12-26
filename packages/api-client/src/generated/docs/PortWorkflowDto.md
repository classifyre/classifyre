
# PortWorkflowDto


## Properties

Name | Type
------------ | -------------
`id` | string
`name` | string
`output` | string
`engineName` | string
`hasResult` | boolean
`lastRunStatus` | string
`lastRunAt` | Date
`publishOnFirstRun` | boolean
`heldBecause` | string

## Example

```typescript
import type { PortWorkflowDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "name": null,
  "output": null,
  "engineName": null,
  "hasResult": null,
  "lastRunStatus": null,
  "lastRunAt": null,
  "publishOnFirstRun": null,
  "heldBecause": null,
} satisfies PortWorkflowDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as PortWorkflowDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


