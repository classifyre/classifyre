
# SemanticsSuggestionsDto


## Properties

Name | Type
------------ | -------------
`keys` | [Array&lt;SuggestedKeyDto&gt;](SuggestedKeyDto.md)
`holds` | [Array&lt;SuggestedHoldsDto&gt;](SuggestedHoldsDto.md)
`links` | [Array&lt;SuggestedLinkDto&gt;](SuggestedLinkDto.md)
`metrics` | [Array&lt;SuggestedMetricDto&gt;](SuggestedMetricDto.md)

## Example

```typescript
import type { SemanticsSuggestionsDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "keys": null,
  "holds": null,
  "links": null,
  "metrics": null,
} satisfies SemanticsSuggestionsDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as SemanticsSuggestionsDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


