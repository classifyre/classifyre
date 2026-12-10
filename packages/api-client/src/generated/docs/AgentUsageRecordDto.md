
# AgentUsageRecordDto


## Properties

Name | Type
------------ | -------------
`id` | string
`agentId` | string
`eventId` | string
`eventType` | string
`status` | string
`summary` | string
`error` | string
`model` | string
`inputTokens` | number
`outputTokens` | number
`cachedInputTokens` | number
`costUsd` | number
`toolCalls` | number
`durationMs` | number
`startedAt` | Date
`finishedAt` | Date

## Example

```typescript
import type { AgentUsageRecordDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "agentId": null,
  "eventId": null,
  "eventType": null,
  "status": null,
  "summary": null,
  "error": null,
  "model": null,
  "inputTokens": null,
  "outputTokens": null,
  "cachedInputTokens": null,
  "costUsd": null,
  "toolCalls": null,
  "durationMs": null,
  "startedAt": null,
  "finishedAt": null,
} satisfies AgentUsageRecordDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as AgentUsageRecordDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


