
# StoragePlaceDetailDto


## Properties

Name | Type
------------ | -------------
`id` | string
`sourceId` | string
`sourceName` | string
`sourceType` | [AssetType](AssetType.md)
`container` | string
`test` | [ConnectionTestStatusDto](ConnectionTestStatusDto.md)

## Example

```typescript
import type { StoragePlaceDetailDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "sourceId": null,
  "sourceName": null,
  "sourceType": null,
  "container": null,
  "test": null,
} satisfies StoragePlaceDetailDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as StoragePlaceDetailDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


