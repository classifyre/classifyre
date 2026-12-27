
# CheckedLinkDto


## Properties

Name | Type
------------ | -------------
`id` | string
`rows` | number
`matched` | number
`hashSafe` | boolean

## Example

```typescript
import type { CheckedLinkDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "rows": null,
  "matched": null,
  "hashSafe": null,
} satisfies CheckedLinkDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as CheckedLinkDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


