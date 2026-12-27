
# DataProductVersionDto


## Properties

Name | Type
------------ | -------------
`id` | string
`version` | string
`state` | string
`changeSummary` | string
`ports` | [Array&lt;DataProductVersionPortDto&gt;](DataProductVersionPortDto.md)
`metricChanges` | [Array&lt;SemanticChangeDto&gt;](SemanticChangeDto.md)
`canServe` | boolean
`mainSince` | Date
`mainUntil` | Date
`usage` | [DataProductUsageDto](DataProductUsageDto.md)
`lastReadAt` | Date
`publishedBy` | [DataProductActorDto](DataProductActorDto.md)
`publishedAt` | Date

## Example

```typescript
import type { DataProductVersionDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "version": null,
  "state": null,
  "changeSummary": null,
  "ports": null,
  "metricChanges": null,
  "canServe": null,
  "mainSince": null,
  "mainUntil": null,
  "usage": null,
  "lastReadAt": null,
  "publishedBy": null,
  "publishedAt": null,
} satisfies DataProductVersionDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as DataProductVersionDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


