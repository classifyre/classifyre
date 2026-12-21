
# DataProductSummaryDto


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

## Example

```typescript
import type { DataProductSummaryDto } from '@workspace/api-client'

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
} satisfies DataProductSummaryDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as DataProductSummaryDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


