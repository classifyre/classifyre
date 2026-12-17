
# OutputPortDraftDto


## Properties

Name | Type
------------ | -------------
`spec` | object
`sql` | string
`sqlEdited` | boolean
`version` | number
`inputs` | [Array&lt;DataProductInputPortDto&gt;](DataProductInputPortDto.md)

## Example

```typescript
import type { OutputPortDraftDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "spec": null,
  "sql": null,
  "sqlEdited": null,
  "version": null,
  "inputs": null,
} satisfies OutputPortDraftDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as OutputPortDraftDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


