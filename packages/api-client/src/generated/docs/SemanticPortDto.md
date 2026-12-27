
# SemanticPortDto


## Properties

Name | Type
------------ | -------------
`id` | string
`name` | string
`label` | string
`sqlName` | string
`columns` | [Array&lt;SemanticColumnDto&gt;](SemanticColumnDto.md)

## Example

```typescript
import type { SemanticPortDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "name": null,
  "label": null,
  "sqlName": null,
  "columns": null,
} satisfies SemanticPortDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as SemanticPortDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


