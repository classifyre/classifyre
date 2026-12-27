
# ModelTermRefDto


## Properties

Name | Type
------------ | -------------
`id` | string
`key` | string
`term` | string
`modelKind` | [GlossaryModelKind](GlossaryModelKind.md)
`status` | string
`scheme` | [GlossarySchemeRefDto](GlossarySchemeRefDto.md)

## Example

```typescript
import type { ModelTermRefDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "key": null,
  "term": null,
  "modelKind": null,
  "status": null,
  "scheme": null,
} satisfies ModelTermRefDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as ModelTermRefDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


