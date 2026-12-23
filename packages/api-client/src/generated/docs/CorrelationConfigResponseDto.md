
# CorrelationConfigResponseDto


## Properties

Name | Type
------------ | -------------
`enabled` | boolean
`defaultWeight` | number
`relatedMin` | number
`duplicateMin` | number
`matchIdentical` | boolean
`matchValues` | boolean
`matchSpelling` | boolean
`matchRepeatedText` | boolean
`commonValueMax` | number
`labels` | [Array&lt;CorrelationLabelWeightDto&gt;](CorrelationLabelWeightDto.md)
`exclusions` | [Array&lt;ExclusionRuleDto&gt;](ExclusionRuleDto.md)
`recompute` | [CorrelationRecomputeNoteDto](CorrelationRecomputeNoteDto.md)

## Example

```typescript
import type { CorrelationConfigResponseDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "enabled": null,
  "defaultWeight": null,
  "relatedMin": null,
  "duplicateMin": null,
  "matchIdentical": null,
  "matchValues": null,
  "matchSpelling": null,
  "matchRepeatedText": null,
  "commonValueMax": null,
  "labels": null,
  "exclusions": null,
  "recompute": null,
} satisfies CorrelationConfigResponseDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as CorrelationConfigResponseDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


