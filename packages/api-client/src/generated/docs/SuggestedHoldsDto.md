
# SuggestedHoldsDto


## Properties

Name | Type
------------ | -------------
`table` | string
`termKey` | string
`term` | string
`properties` | { [key: string]: string; }

## Example

```typescript
import type { SuggestedHoldsDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "table": null,
  "termKey": null,
  "term": null,
  "properties": null,
} satisfies SuggestedHoldsDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as SuggestedHoldsDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


