
# SemanticChangeDto


## Properties

Name | Type
------------ | -------------
`what` | string
`change` | string
`name` | string
`from` | string

## Example

```typescript
import type { SemanticChangeDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "what": null,
  "change": null,
  "name": null,
  "from": null,
} satisfies SemanticChangeDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as SemanticChangeDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


