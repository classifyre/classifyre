
# OutputPortPreviewDto


## Properties

Name | Type
------------ | -------------
`columns` | [Array&lt;DataProductColumnDto&gt;](DataProductColumnDto.md)
`inputs` | [Array&lt;DataProductInputPortDto&gt;](DataProductInputPortDto.md)
`untraced` | Array&lt;string&gt;
`canPublish` | boolean
`needsConsent` | boolean
`problems` | Array&lt;string&gt;
`warnings` | Array&lt;string&gt;
`breakingChanges` | [BreakingSchemaChangeDto](BreakingSchemaChangeDto.md)

## Example

```typescript
import type { OutputPortPreviewDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "columns": null,
  "inputs": null,
  "untraced": null,
  "canPublish": null,
  "needsConsent": null,
  "problems": null,
  "warnings": null,
  "breakingChanges": null,
} satisfies OutputPortPreviewDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as OutputPortPreviewDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


