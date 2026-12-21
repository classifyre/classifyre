
# DataProductConsentUsageDto


## Properties

Name | Type
------------ | -------------
`purpose` | string
`owner` | [DataProductActorDto](DataProductActorDto.md)
`readerGroups` | [Array&lt;DataProductConsentReaderGroupDto&gt;](DataProductConsentReaderGroupDto.md)
`columns` | [Array&lt;DataProductConsentColumnDto&gt;](DataProductConsentColumnDto.md)
`rows` | string

## Example

```typescript
import type { DataProductConsentUsageDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "purpose": null,
  "owner": null,
  "readerGroups": null,
  "columns": null,
  "rows": null,
} satisfies DataProductConsentUsageDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as DataProductConsentUsageDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


