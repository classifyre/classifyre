
# AgentUsageByDayDto


## Properties

Name | Type
------------ | -------------
`date` | string
`runs` | number
`inputTokens` | number
`outputTokens` | number
`costUsd` | number

## Example

```typescript
import type { AgentUsageByDayDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "date": 2026-12-10,
  "runs": null,
  "inputTokens": null,
  "outputTokens": null,
  "costUsd": null,
} satisfies AgentUsageByDayDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as AgentUsageByDayDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


