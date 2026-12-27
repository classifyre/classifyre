
# PublishSemanticsDto


## Properties

Name | Type
------------ | -------------
`draftVersion` | number
`bump` | string
`makeMain` | boolean
`previous` | string
`changeSummary` | string

## Example

```typescript
import type { PublishSemanticsDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "draftVersion": null,
  "bump": null,
  "makeMain": null,
  "previous": null,
  "changeSummary": null,
} satisfies PublishSemanticsDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as PublishSemanticsDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


