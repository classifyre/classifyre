
# BreakingSchemaChangeDto


## Properties

Name | Type
------------ | -------------
`breaking` | boolean
`removedColumns` | Array&lt;string&gt;
`typeChangedColumns` | [Array&lt;RetypedColumnDto&gt;](RetypedColumnDto.md)
`addedColumns` | Array&lt;string&gt;
`recommendedBump` | string

## Example

```typescript
import type { BreakingSchemaChangeDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "breaking": null,
  "removedColumns": null,
  "typeChangedColumns": null,
  "addedColumns": null,
  "recommendedBump": null,
} satisfies BreakingSchemaChangeDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as BreakingSchemaChangeDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


