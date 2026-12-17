
# DataProductInputSuggestionsDto


## Properties

Name | Type
------------ | -------------
`suggestions` | [Array&lt;DataProductInputSuggestionDto&gt;](DataProductInputSuggestionDto.md)
`byAi` | boolean

## Example

```typescript
import type { DataProductInputSuggestionsDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "suggestions": null,
  "byAi": null,
} satisfies DataProductInputSuggestionsDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as DataProductInputSuggestionsDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


