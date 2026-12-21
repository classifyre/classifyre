
# DataProductInputPortDto


## Properties

Name | Type
------------ | -------------
`id` | string
`outputPortId` | string
`outputPortName` | string
`inputKind` | string
`consent` | [DataProductInputConsentDto](DataProductInputConsentDto.md)
`assetId` | string
`sqlName` | string
`name` | string
`sourceId` | string
`sourceName` | string
`terms` | [Array&lt;DataProductGlossaryTermDto&gt;](DataProductGlossaryTermDto.md)
`answeredBy` | [Array&lt;DataProductActorDto&gt;](DataProductActorDto.md)
`groupCanQuery` | boolean
`groupRows` | string
`youGovern` | boolean
`blocked` | boolean
`blockedReason` | string
`blockedBy` | [DataProductActorDto](DataProductActorDto.md)
`blockedAt` | Date

## Example

```typescript
import type { DataProductInputPortDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "outputPortId": null,
  "outputPortName": null,
  "inputKind": null,
  "consent": null,
  "assetId": null,
  "sqlName": null,
  "name": null,
  "sourceId": null,
  "sourceName": null,
  "terms": null,
  "answeredBy": null,
  "groupCanQuery": null,
  "groupRows": null,
  "youGovern": null,
  "blocked": null,
  "blockedReason": null,
  "blockedBy": null,
  "blockedAt": null,
} satisfies DataProductInputPortDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as DataProductInputPortDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


