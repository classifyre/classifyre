
# ExploreColumnsResponseDto


## Properties

Name | Type
------------ | -------------
`assets` | [Array&lt;ExploreAssetColumnsDto&gt;](ExploreAssetColumnsDto.md)
`edges` | [Array&lt;ExploreColumnEdgeDto&gt;](ExploreColumnEdgeDto.md)
`truncated` | boolean

## Example

```typescript
import type { ExploreColumnsResponseDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "assets": null,
  "edges": null,
  "truncated": null,
} satisfies ExploreColumnsResponseDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as ExploreColumnsResponseDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


