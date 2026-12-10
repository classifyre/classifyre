
# AgentUsageByAgentDto


## Properties

Name | Type
------------ | -------------
`agentId` | string
`agentName` | string
`runs` | number
`failedRuns` | number
`blockedRuns` | number
`inputTokens` | number
`outputTokens` | number
`costUsd` | number

## Example

```typescript
import type { AgentUsageByAgentDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "agentId": null,
  "agentName": null,
  "runs": null,
  "failedRuns": null,
  "blockedRuns": null,
  "inputTokens": null,
  "outputTokens": null,
  "costUsd": null,
} satisfies AgentUsageByAgentDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as AgentUsageByAgentDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


