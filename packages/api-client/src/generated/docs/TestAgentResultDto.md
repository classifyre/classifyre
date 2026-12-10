
# TestAgentResultDto


## Properties

Name | Type
------------ | -------------
`status` | string
`dryRun` | boolean
`summary` | string
`error` | string
`toolCalls` | [Array&lt;TestAgentToolCallDto&gt;](TestAgentToolCallDto.md)
`inputTokens` | number
`outputTokens` | number
`costUsd` | number
`durationMs` | number

## Example

```typescript
import type { TestAgentResultDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "status": null,
  "dryRun": null,
  "summary": null,
  "error": null,
  "toolCalls": null,
  "inputTokens": null,
  "outputTokens": null,
  "costUsd": null,
  "durationMs": null,
} satisfies TestAgentResultDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as TestAgentResultDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


