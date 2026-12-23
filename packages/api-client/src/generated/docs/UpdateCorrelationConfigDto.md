
# UpdateCorrelationConfigDto


## Properties

Name | Type
------------ | -------------
`defaultWeight` | number
`relatedMin` | number
`duplicateMin` | number
`matchIdentical` | boolean
`matchValues` | boolean
`matchSpelling` | boolean
`matchRepeatedText` | boolean
`commonValueMax` | number
`labelWeights` | { [key: string]: number; }
`exclusions` | [Array&lt;ExclusionRuleDto&gt;](ExclusionRuleDto.md)

## Example

```typescript
import type { UpdateCorrelationConfigDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "defaultWeight": null,
  "relatedMin": null,
  "duplicateMin": null,
  "matchIdentical": null,
  "matchValues": null,
  "matchSpelling": null,
  "matchRepeatedText": null,
  "commonValueMax": null,
  "labelWeights": null,
  "exclusions": null,
} satisfies UpdateCorrelationConfigDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as UpdateCorrelationConfigDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


