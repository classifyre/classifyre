
# NextVersionPortDto


## Properties

Name | Type
------------ | -------------
`id` | string
`portName` | string
`isNew` | boolean
`changes` | [BreakingSchemaChangeDto](BreakingSchemaChangeDto.md)
`problems` | Array&lt;string&gt;
`waitingFor` | Array&lt;string&gt;

## Example

```typescript
import type { NextVersionPortDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "portName": null,
  "isNew": null,
  "changes": null,
  "problems": null,
  "waitingFor": null,
} satisfies NextVersionPortDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as NextVersionPortDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


