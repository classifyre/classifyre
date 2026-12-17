
# DataProductOptionsDto


## Properties

Name | Type
------------ | -------------
`canPublish` | boolean
`canPropose` | boolean
`viaRole` | boolean
`groups` | [Array&lt;DataProductGroupDto&gt;](DataProductGroupDto.md)
`domains` | [Array&lt;DataProductGlossaryTermDto&gt;](DataProductGlossaryTermDto.md)
`canCreateDomain` | boolean
`editableProducts` | [Array&lt;DataProductExistingOptionDto&gt;](DataProductExistingOptionDto.md)

## Example

```typescript
import type { DataProductOptionsDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "canPublish": null,
  "canPropose": null,
  "viaRole": null,
  "groups": null,
  "domains": null,
  "canCreateDomain": null,
  "editableProducts": null,
} satisfies DataProductOptionsDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as DataProductOptionsDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


