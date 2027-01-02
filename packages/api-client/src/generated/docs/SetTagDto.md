
# SetTagDto


## Properties

Name | Type
------------ | -------------
`target` | [TagTargetDto](TagTargetDto.md)
`value` | [TagSaidDtoValue](TagSaidDtoValue.md)
`seenUpdatedAt` | string

## Example

```typescript
import type { SetTagDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "target": null,
  "value": null,
  "seenUpdatedAt": null,
} satisfies SetTagDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as SetTagDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


