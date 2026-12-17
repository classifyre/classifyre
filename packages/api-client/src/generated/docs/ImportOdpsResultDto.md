
# ImportOdpsResultDto


## Properties

Name | Type
------------ | -------------
`dryRun` | boolean
`valid` | boolean
`name` | string
`slug` | string
`domains` | Array&lt;string&gt;
`warnings` | Array&lt;string&gt;
`problems` | Array&lt;string&gt;
`portCount` | number
`product` | [DataProductDto](DataProductDto.md)

## Example

```typescript
import type { ImportOdpsResultDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "dryRun": null,
  "valid": null,
  "name": null,
  "slug": null,
  "domains": null,
  "warnings": null,
  "problems": null,
  "portCount": null,
  "product": null,
} satisfies ImportOdpsResultDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as ImportOdpsResultDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


