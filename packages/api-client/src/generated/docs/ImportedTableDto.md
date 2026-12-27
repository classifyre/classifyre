
# ImportedTableDto


## Properties

Name | Type
------------ | -------------
`name` | string
`source` | string
`portId` | string
`matchedBy` | string

## Example

```typescript
import type { ImportedTableDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "name": null,
  "source": null,
  "portId": null,
  "matchedBy": null,
} satisfies ImportedTableDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as ImportedTableDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


