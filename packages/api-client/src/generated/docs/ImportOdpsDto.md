
# ImportOdpsDto


## Properties

Name | Type
------------ | -------------
`yaml` | string
`owningGroupId` | string
`dryRun` | boolean

## Example

```typescript
import type { ImportOdpsDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "yaml": null,
  "owningGroupId": null,
  "dryRun": null,
} satisfies ImportOdpsDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as ImportOdpsDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


