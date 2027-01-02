
# TagSaidDto


## Properties

Name | Type
------------ | -------------
`origin` | string
`removed` | boolean
`value` | [TagSaidDtoValue](TagSaidDtoValue.md)
`hidden` | boolean
`valid` | boolean
`by` | [TagPersonDto](TagPersonDto.md)
`source` | [TagSourceDto](TagSourceDto.md)
`updatedAt` | Date

## Example

```typescript
import type { TagSaidDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "origin": null,
  "removed": null,
  "value": null,
  "hidden": null,
  "valid": null,
  "by": null,
  "source": null,
  "updatedAt": null,
} satisfies TagSaidDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as TagSaidDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


