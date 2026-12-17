
# DataProductInputSuggestionDto


## Properties

Name | Type
------------ | -------------
`assetId` | string
`sqlName` | string
`name` | string
`sourceName` | string
`sourceType` | string
`columnCount` | number
`reasons` | [Array&lt;DataProductInputSuggestionReasonDto&gt;](DataProductInputSuggestionReasonDto.md)
`note` | string

## Example

```typescript
import type { DataProductInputSuggestionDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "assetId": null,
  "sqlName": null,
  "name": null,
  "sourceName": null,
  "sourceType": null,
  "columnCount": null,
  "reasons": null,
  "note": null,
} satisfies DataProductInputSuggestionDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as DataProductInputSuggestionDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


