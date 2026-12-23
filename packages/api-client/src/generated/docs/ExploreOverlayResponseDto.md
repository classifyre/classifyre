
# ExploreOverlayResponseDto


## Properties

Name | Type
------------ | -------------
`by` | string
`legendOf` | string
`assets` | number
`legend` | [Array&lt;ExploreOverlayTermDto&gt;](ExploreOverlayTermDto.md)
`more` | number
`marks` | [Array&lt;ExploreOverlayMarkDto&gt;](ExploreOverlayMarkDto.md)
`duplicates` | [Array&lt;ExploreOverlayDuplicateDto&gt;](ExploreOverlayDuplicateDto.md)
`pairs` | [Array&lt;ExploreOverviewEdgeDto&gt;](ExploreOverviewEdgeDto.md)

## Example

```typescript
import type { ExploreOverlayResponseDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "by": null,
  "legendOf": null,
  "assets": null,
  "legend": null,
  "more": null,
  "marks": null,
  "duplicates": null,
  "pairs": null,
} satisfies ExploreOverlayResponseDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as ExploreOverlayResponseDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


