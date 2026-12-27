
# SuggestedLinkDto


## Properties

Name | Type
------------ | -------------
`from` | string
`to` | string
`fromColumns` | Array&lt;string&gt;
`toColumns` | Array&lt;string&gt;

## Example

```typescript
import type { SuggestedLinkDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "from": null,
  "to": null,
  "fromColumns": null,
  "toColumns": null,
} satisfies SuggestedLinkDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as SuggestedLinkDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


