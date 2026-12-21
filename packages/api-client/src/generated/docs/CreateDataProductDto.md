
# CreateDataProductDto


## Properties

Name | Type
------------ | -------------
`name` | string
`slug` | string
`domainIds` | Array&lt;string&gt;
`description` | string
`intendedAudience` | string
`owningGroupId` | string
`buildKind` | string
`slaMetadata` | [DataProductSlaMetadataDto](DataProductSlaMetadataDto.md)
`context` | [DataProductContextDto](DataProductContextDto.md)
`tags` | Array&lt;string&gt;
`glossaryTermIds` | Array&lt;string&gt;
`audience` | [Array&lt;DataProductAudienceInputDto&gt;](DataProductAudienceInputDto.md)
`initialPort` | [InitialOutputPortInputDto](InitialOutputPortInputDto.md)

## Example

```typescript
import type { CreateDataProductDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "name": null,
  "slug": null,
  "domainIds": null,
  "description": null,
  "intendedAudience": null,
  "owningGroupId": null,
  "buildKind": null,
  "slaMetadata": null,
  "context": null,
  "tags": null,
  "glossaryTermIds": null,
  "audience": null,
  "initialPort": null,
} satisfies CreateDataProductDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as CreateDataProductDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


