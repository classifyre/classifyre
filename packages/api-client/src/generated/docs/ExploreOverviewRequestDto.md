
# ExploreOverviewRequestDto


## Properties

Name | Type
------------ | -------------
`assets` | [SearchAssetsFiltersDto](SearchAssetsFiltersDto.md)
`findings` | [SearchFindingsFiltersDto](SearchFindingsFiltersDto.md)
`options` | [SearchAssetsOptionsDto](SearchAssetsOptionsDto.md)
`semantic` | [SemanticFindingsSearchDto](SemanticFindingsSearchDto.md)
`at` | string
`pick` | Array&lt;string&gt;

## Example

```typescript
import type { ExploreOverviewRequestDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "assets": null,
  "findings": null,
  "options": null,
  "semantic": null,
  "at": null,
  "pick": null,
} satisfies ExploreOverviewRequestDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as ExploreOverviewRequestDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


