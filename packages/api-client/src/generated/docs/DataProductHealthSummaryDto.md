
# DataProductHealthSummaryDto


## Properties

Name | Type
------------ | -------------
`totalPorts` | number
`healthyPorts` | number
`failingQualityPorts` | number
`blockedPorts` | number
`unavailablePorts` | number
`updatedAt` | string
`measuredStatus` | string
`causes` | [Array&lt;DataProductHealthCauseDto&gt;](DataProductHealthCauseDto.md)

## Example

```typescript
import type { DataProductHealthSummaryDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "totalPorts": null,
  "healthyPorts": null,
  "failingQualityPorts": null,
  "blockedPorts": null,
  "unavailablePorts": null,
  "updatedAt": null,
  "measuredStatus": null,
  "causes": null,
} satisfies DataProductHealthSummaryDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as DataProductHealthSummaryDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


