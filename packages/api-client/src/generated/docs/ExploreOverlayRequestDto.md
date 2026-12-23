
# ExploreOverlayRequestDto


## Properties

Name | Type
------------ | -------------
`assets` | [SearchAssetsFiltersDto](SearchAssetsFiltersDto.md)
`findings` | [SearchFindingsFiltersDto](SearchFindingsFiltersDto.md)
`options` | [SearchAssetsOptionsDto](SearchAssetsOptionsDto.md)
`semantic` | [SemanticFindingsSearchDto](SemanticFindingsSearchDto.md)
`at` | string
`by` | string
`cards` | Array&lt;string&gt;

## Example

```typescript
import type { ExploreOverlayRequestDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "assets": null,
  "findings": null,
  "options": null,
  "semantic": null,
  "at": null,
  "by": null,
  "cards": null,
} satisfies ExploreOverlayRequestDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as ExploreOverlayRequestDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


