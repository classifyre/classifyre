
# AgentUsageResponseDto


## Properties

Name | Type
------------ | -------------
`days` | number
`totalRuns` | number
`totalInputTokens` | number
`totalOutputTokens` | number
`totalCostUsd` | number
`byDay` | [Array&lt;AgentUsageByDayDto&gt;](AgentUsageByDayDto.md)
`byAgent` | [Array&lt;AgentUsageByAgentDto&gt;](AgentUsageByAgentDto.md)

## Example

```typescript
import type { AgentUsageResponseDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "days": null,
  "totalRuns": null,
  "totalInputTokens": null,
  "totalOutputTokens": null,
  "totalCostUsd": null,
  "byDay": null,
  "byAgent": null,
} satisfies AgentUsageResponseDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as AgentUsageResponseDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


