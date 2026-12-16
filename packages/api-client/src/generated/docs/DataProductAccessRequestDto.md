
# DataProductAccessRequestDto


## Properties

Name | Type
------------ | -------------
`id` | string
`dataProductId` | string
`requester` | [DataProductActorDto](DataProductActorDto.md)
`group` | [DataProductGroupDto](DataProductGroupDto.md)
`reason` | string
`durationDays` | number
`status` | string
`decidedBy` | [DataProductActorDto](DataProductActorDto.md)
`decidedAt` | Date
`decisionNote` | string
`createdAt` | Date

## Example

```typescript
import type { DataProductAccessRequestDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "dataProductId": null,
  "requester": null,
  "group": null,
  "reason": null,
  "durationDays": null,
  "status": null,
  "decidedBy": null,
  "decidedAt": null,
  "decisionNote": null,
  "createdAt": null,
} satisfies DataProductAccessRequestDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as DataProductAccessRequestDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


