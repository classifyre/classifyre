
# ExploreGroupStarterDto


## Properties

Name | Type
------------ | -------------
`id` | string
`label` | string
`assetCount` | number
`sourceCount` | number
`assets` | [Array&lt;ExploreAssetRefDto&gt;](ExploreAssetRefDto.md)

## Example

```typescript
import type { ExploreGroupStarterDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "label": null,
  "assetCount": null,
  "sourceCount": null,
  "assets": null,
} satisfies ExploreGroupStarterDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as ExploreGroupStarterDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


