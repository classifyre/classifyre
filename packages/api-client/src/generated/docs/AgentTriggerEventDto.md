
# AgentTriggerEventDto


## Properties

Name | Type
------------ | -------------
`type` | string
`category` | string
`categoryTitle` | string
`description` | string
`allowed` | boolean

## Example

```typescript
import type { AgentTriggerEventDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "type": null,
  "category": null,
  "categoryTitle": null,
  "description": null,
  "allowed": null,
} satisfies AgentTriggerEventDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as AgentTriggerEventDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


