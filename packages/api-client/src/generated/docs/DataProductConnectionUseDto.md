
# DataProductConnectionUseDto


## Properties

Name | Type
------------ | -------------
`id` | string
`name` | string
`person` | [DataProductActorDto](DataProductActorDto.md)
`scoped` | boolean
`queries` | number
`lastUsedAt` | Date

## Example

```typescript
import type { DataProductConnectionUseDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "name": null,
  "person": null,
  "scoped": null,
  "queries": null,
  "lastUsedAt": null,
} satisfies DataProductConnectionUseDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as DataProductConnectionUseDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


