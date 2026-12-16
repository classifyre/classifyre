
# DataProductVersionDto


## Properties

Name | Type
------------ | -------------
`id` | string
`version` | string
`changeSummary` | string
`portsSnapshot` | object
`publishedBy` | [DataProductActorDto](DataProductActorDto.md)
`publishedAt` | Date

## Example

```typescript
import type { DataProductVersionDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "version": null,
  "changeSummary": null,
  "portsSnapshot": null,
  "publishedBy": null,
  "publishedAt": null,
} satisfies DataProductVersionDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as DataProductVersionDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


