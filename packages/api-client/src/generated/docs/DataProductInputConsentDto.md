
# DataProductInputConsentDto


## Properties

Name | Type
------------ | -------------
`status` | string
`reason` | string
`basisRole` | string
`basis` | [DataProductActorDto](DataProductActorDto.md)
`deciders` | [Array&lt;DataProductActorDto&gt;](DataProductActorDto.md)
`requestedBy` | [DataProductActorDto](DataProductActorDto.md)
`requestedAt` | Date
`decidedBy` | [DataProductActorDto](DataProductActorDto.md)
`decidedAt` | Date
`note` | string
`canDecide` | boolean
`expiresAt` | Date
`approvedColumns` | Array&lt;string&gt;
`change` | [DataProductConsentChangeDto](DataProductConsentChangeDto.md)

## Example

```typescript
import type { DataProductInputConsentDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "status": null,
  "reason": null,
  "basisRole": null,
  "basis": null,
  "deciders": null,
  "requestedBy": null,
  "requestedAt": null,
  "decidedBy": null,
  "decidedAt": null,
  "note": null,
  "canDecide": null,
  "expiresAt": null,
  "approvedColumns": null,
  "change": null,
} satisfies DataProductInputConsentDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as DataProductInputConsentDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


