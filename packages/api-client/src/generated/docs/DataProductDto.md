
# DataProductDto


## Properties

Name | Type
------------ | -------------
`id` | string
`slug` | string
`name` | string
`domains` | [Array&lt;DataProductGlossaryTermDto&gt;](DataProductGlossaryTermDto.md)
`description` | string
`owner` | [DataProductActorDto](DataProductActorDto.md)
`owningGroup` | [DataProductGroupDto](DataProductGroupDto.md)
`buildKind` | string
`lifecycleStatus` | string
`badge` | string
`currentVersion` | string
`healthStatus` | string
`healthSummary` | [DataProductHealthSummaryDto](DataProductHealthSummaryDto.md)
`sqlGatewayOpen` | boolean
`tags` | Array&lt;string&gt;
`outputPortCount` | number
`inputPortCount` | number
`canQuery` | boolean
`glossaryTerms` | [Array&lt;DataProductGlossaryTermDto&gt;](DataProductGlossaryTermDto.md)
`usage` | [DataProductUsageDto](DataProductUsageDto.md)
`sunset` | [DataProductSunsetDto](DataProductSunsetDto.md)
`certification` | [DataProductCertificationDto](DataProductCertificationDto.md)
`createdAt` | Date
`updatedAt` | Date
`metricCount` | number
`unpublishedMetrics` | [Array&lt;SemanticChangeDto&gt;](SemanticChangeDto.md)
`intendedAudience` | string
`slaMetadata` | [DataProductSlaMetadataDto](DataProductSlaMetadataDto.md)
`context` | [DataProductContextDto](DataProductContextDto.md)
`stewards` | [Array&lt;DataProductActorDto&gt;](DataProductActorDto.md)
`promotedAt` | Date
`certifiedAt` | Date
`outputPorts` | [Array&lt;DataProductOutputPortDto&gt;](DataProductOutputPortDto.md)
`inputPorts` | [Array&lt;DataProductInputPortDto&gt;](DataProductInputPortDto.md)
`grants` | [Array&lt;DataProductGrantDto&gt;](DataProductGrantDto.md)
`accessRequests` | [Array&lt;DataProductAccessRequestDto&gt;](DataProductAccessRequestDto.md)
`versions` | [Array&lt;DataProductVersionDto&gt;](DataProductVersionDto.md)
`certificationGate` | [CertificationGateDto](CertificationGateDto.md)
`createdBy` | [DataProductActorDto](DataProductActorDto.md)
`canEdit` | boolean
`canManage` | boolean
`canCertify` | boolean
`canClaim` | boolean

## Example

```typescript
import type { DataProductDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "slug": null,
  "name": null,
  "domains": null,
  "description": null,
  "owner": null,
  "owningGroup": null,
  "buildKind": null,
  "lifecycleStatus": null,
  "badge": null,
  "currentVersion": null,
  "healthStatus": null,
  "healthSummary": null,
  "sqlGatewayOpen": null,
  "tags": null,
  "outputPortCount": null,
  "inputPortCount": null,
  "canQuery": null,
  "glossaryTerms": null,
  "usage": null,
  "sunset": null,
  "certification": null,
  "createdAt": null,
  "updatedAt": null,
  "metricCount": null,
  "unpublishedMetrics": null,
  "intendedAudience": null,
  "slaMetadata": null,
  "context": null,
  "stewards": null,
  "promotedAt": null,
  "certifiedAt": null,
  "outputPorts": null,
  "inputPorts": null,
  "grants": null,
  "accessRequests": null,
  "versions": null,
  "certificationGate": null,
  "createdBy": null,
  "canEdit": null,
  "canManage": null,
  "canCertify": null,
  "canClaim": null,
} satisfies DataProductDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as DataProductDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


