
# DataProductInputOptionDto


## Properties

Name | Type
------------ | -------------
`assetId` | string
`kind` | string
`consent` | [DataProductInputConsentDto](DataProductInputConsentDto.md)
`blocked` | boolean
`problem` | string

## Example

```typescript
import type { DataProductInputOptionDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "assetId": null,
  "kind": null,
  "consent": null,
  "blocked": null,
  "problem": null,
} satisfies DataProductInputOptionDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as DataProductInputOptionDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


