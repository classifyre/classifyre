
# TagOnDto


## Properties

Name | Type
------------ | -------------
`tag` | [TagSummaryDto](TagSummaryDto.md)
`target` | [TagTargetDto](TagTargetDto.md)
`counts` | [TagSaidDto](TagSaidDto.md)
`others` | [Array&lt;TagSaidDto&gt;](TagSaidDto.md)
`mayChange` | boolean

## Example

```typescript
import type { TagOnDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "tag": null,
  "target": null,
  "counts": null,
  "others": null,
  "mayChange": null,
} satisfies TagOnDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as TagOnDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


