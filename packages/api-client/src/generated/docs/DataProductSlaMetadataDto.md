
# DataProductSlaMetadataDto


## Properties

Name | Type
------------ | -------------
`freshnessTarget` | string
`availabilityNote` | string
`supportChannel` | string
`reviewCycleDays` | number

## Example

```typescript
import type { DataProductSlaMetadataDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "freshnessTarget": null,
  "availabilityNote": null,
  "supportChannel": null,
  "reviewCycleDays": null,
} satisfies DataProductSlaMetadataDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as DataProductSlaMetadataDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


