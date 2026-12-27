
# ImportItemDto


## Properties

Name | Type
------------ | -------------
`what` | string
`name` | string
`table` | string
`action` | string
`notes` | [Array&lt;ImportNoteDto&gt;](ImportNoteDto.md)

## Example

```typescript
import type { ImportItemDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "what": null,
  "name": null,
  "table": null,
  "action": null,
  "notes": null,
} satisfies ImportItemDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as ImportItemDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


