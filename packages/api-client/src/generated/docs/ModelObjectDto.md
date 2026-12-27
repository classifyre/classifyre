
# ModelObjectDto


## Properties

Name | Type
------------ | -------------
`id` | string
`key` | string
`term` | string
`modelKind` | [GlossaryModelKind](GlossaryModelKind.md)
`status` | string
`scheme` | [GlossarySchemeRefDto](GlossarySchemeRefDto.md)
`definition` | string
`origin` | string
`identified` | boolean
`broader` | [Array&lt;ModelTermRefDto&gt;](ModelTermRefDto.md)
`properties` | [Array&lt;GlossaryPropertyDto&gt;](GlossaryPropertyDto.md)

## Example

```typescript
import type { ModelObjectDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "key": null,
  "term": null,
  "modelKind": null,
  "status": null,
  "scheme": null,
  "definition": null,
  "origin": null,
  "identified": null,
  "broader": null,
  "properties": null,
} satisfies ModelObjectDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as ModelObjectDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


