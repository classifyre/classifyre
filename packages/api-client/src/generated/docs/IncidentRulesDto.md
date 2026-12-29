
# IncidentRulesDto


## Properties

Name | Type
------------ | -------------
`scanFailures` | boolean
`workflowFailures` | boolean
`dataProductHealth` | boolean
`findingsSpikes` | boolean
`failuresInARow` | number

## Example

```typescript
import type { IncidentRulesDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "scanFailures": null,
  "workflowFailures": null,
  "dataProductHealth": null,
  "findingsSpikes": null,
  "failuresInARow": null,
} satisfies IncidentRulesDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as IncidentRulesDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


