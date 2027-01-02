
# TagTargetDto


## Properties

Name | Type
------------ | -------------
`type` | [TagPlace](TagPlace.md)
`assetId` | string
`column` | string
`dataProductId` | string
`fromId` | string
`toId` | string
`relation` | string

## Example

```typescript
import type { TagTargetDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "type": null,
  "assetId": null,
  "column": null,
  "dataProductId": null,
  "fromId": null,
  "toId": null,
  "relation": null,
} satisfies TagTargetDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as TagTargetDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


