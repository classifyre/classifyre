
# DataProductGrantDto


## Properties

Name | Type
------------ | -------------
`id` | string
`group` | [DataProductGroupDto](DataProductGroupDto.md)
`role` | string
`expiresAt` | Date
`grantedBy` | [DataProductActorDto](DataProductActorDto.md)
`createdAt` | Date

## Example

```typescript
import type { DataProductGrantDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "group": null,
  "role": null,
  "expiresAt": null,
  "grantedBy": null,
  "createdAt": null,
} satisfies DataProductGrantDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as DataProductGrantDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


