
# RunnerAugmentationTagDto


## Properties

Name | Type
------------ | -------------
`assetId` | string
`key` | string
`value` | object
`column` | string
`several` | boolean
`text` | string
`severity` | string

## Example

```typescript
import type { RunnerAugmentationTagDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "assetId": null,
  "key": null,
  "value": null,
  "column": null,
  "several": null,
  "text": null,
  "severity": null,
} satisfies RunnerAugmentationTagDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as RunnerAugmentationTagDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


