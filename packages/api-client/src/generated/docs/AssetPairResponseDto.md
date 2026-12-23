
# AssetPairResponseDto


## Properties

Name | Type
------------ | -------------
`a` | [AssetPairMemberDto](AssetPairMemberDto.md)
`b` | [AssetPairMemberDto](AssetPairMemberDto.md)
`family` | string
`weighted` | number
`labels` | Array&lt;string&gt;
`fields` | [Array&lt;AssetPairFieldDto&gt;](AssetPairFieldDto.md)
`valuesHidden` | boolean
`waterfall` | [MatchWaterfallDto](MatchWaterfallDto.md)
`lineage` | [AssetPairLineageDto](AssetPairLineageDto.md)

## Example

```typescript
import type { AssetPairResponseDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "a": null,
  "b": null,
  "family": null,
  "weighted": null,
  "labels": null,
  "fields": null,
  "valuesHidden": null,
  "waterfall": null,
  "lineage": null,
} satisfies AssetPairResponseDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as AssetPairResponseDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


