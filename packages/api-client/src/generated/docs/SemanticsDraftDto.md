
# SemanticsDraftDto


## Properties

Name | Type
------------ | -------------
`draftVersion` | number
`hasDraft` | boolean
`semantics` | { [key: string]: any; }
`tables` | [Array&lt;SemanticPortDto&gt;](SemanticPortDto.md)
`problems` | [Array&lt;SemanticProblemDto&gt;](SemanticProblemDto.md)
`next` | [SemanticsNextDto](SemanticsNextDto.md)
`check` | [SemanticsCheckDto](SemanticsCheckDto.md)

## Example

```typescript
import type { SemanticsDraftDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "draftVersion": null,
  "hasDraft": null,
  "semantics": null,
  "tables": null,
  "problems": null,
  "next": null,
  "check": null,
} satisfies SemanticsDraftDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as SemanticsDraftDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


