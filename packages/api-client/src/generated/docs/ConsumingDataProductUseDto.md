
# ConsumingDataProductUseDto


## Properties

Name | Type
------------ | -------------
`dataProductId` | string
`dataProductName` | string
`dataProductSlug` | string
`outputPortId` | string
`outputPortName` | string
`backingAssetId` | string
`sqlName` | string
`inputPortId` | string
`owner` | [DataProductActorDto](DataProductActorDto.md)
`owningGroup` | [DataProductGroupDto](DataProductGroupDto.md)
`blocked` | boolean
`blockedReason` | string
`blockedBy` | [DataProductActorDto](DataProductActorDto.md)
`blockedAt` | Date
`reads30d` | number
`canBlock` | boolean

## Example

```typescript
import type { ConsumingDataProductUseDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "dataProductId": null,
  "dataProductName": null,
  "dataProductSlug": null,
  "outputPortId": null,
  "outputPortName": null,
  "backingAssetId": null,
  "sqlName": null,
  "inputPortId": null,
  "owner": null,
  "owningGroup": null,
  "blocked": null,
  "blockedReason": null,
  "blockedBy": null,
  "blockedAt": null,
  "reads30d": null,
  "canBlock": null,
} satisfies ConsumingDataProductUseDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as ConsumingDataProductUseDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


