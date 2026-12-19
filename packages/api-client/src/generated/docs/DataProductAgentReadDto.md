
# DataProductAgentReadDto


## Properties

Name | Type
------------ | -------------
`actor` | [DataProductActorDto](DataProductActorDto.md)
`reads` | number
`lastReadAt` | Date

## Example

```typescript
import type { DataProductAgentReadDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "actor": null,
  "reads": null,
  "lastReadAt": null,
} satisfies DataProductAgentReadDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as DataProductAgentReadDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


