
# RunnerAssetProgressDto


## Properties

Name | Type
------------ | -------------
`pending` | number
`processing` | number
`processed` | number
`skipped` | number
`error` | number
`total` | number

## Example

```typescript
import type { RunnerAssetProgressDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "pending": null,
  "processing": null,
  "processed": null,
  "skipped": null,
  "error": null,
  "total": null,
} satisfies RunnerAssetProgressDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as RunnerAssetProgressDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


