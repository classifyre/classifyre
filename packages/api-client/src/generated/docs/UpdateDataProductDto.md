
# UpdateDataProductDto


## Properties

Name | Type
------------ | -------------
`name` | string
`domainIds` | Array&lt;string&gt;
`description` | string
`intendedAudience` | string
`slaMetadata` | [DataProductSlaMetadataDto](DataProductSlaMetadataDto.md)
`context` | [DataProductContextDto](DataProductContextDto.md)
`ownerUserRef` | string
`stewardUserRefs` | Array&lt;string&gt;
`owningGroupId` | string
`sqlGatewayOpen` | boolean
`tags` | Array&lt;string&gt;
`glossaryTermIds` | Array&lt;string&gt;

## Example

```typescript
import type { UpdateDataProductDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "name": null,
  "domainIds": null,
  "description": null,
  "intendedAudience": null,
  "slaMetadata": null,
  "context": null,
  "ownerUserRef": null,
  "stewardUserRefs": null,
  "owningGroupId": null,
  "sqlGatewayOpen": null,
  "tags": null,
  "glossaryTermIds": null,
} satisfies UpdateDataProductDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as UpdateDataProductDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


