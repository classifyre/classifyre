
# TestAgentDto


## Properties

Name | Type
------------ | -------------
`eventType` | string
`dryRun` | boolean
`sampleData` | object

## Example

```typescript
import type { TestAgentDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "eventType": null,
  "dryRun": null,
  "sampleData": null,
} satisfies TestAgentDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as TestAgentDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


