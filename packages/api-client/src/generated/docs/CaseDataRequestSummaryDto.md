
# CaseDataRequestSummaryDto


## Properties

Name | Type
------------ | -------------
`state` | string
`routeGroup` | [CaseRequestGroupDto](CaseRequestGroupDto.md)
`audienceGroup` | [CaseRequestGroupDto](CaseRequestGroupDto.md)
`productSqlName` | string
`deliveredVersion` | string

## Example

```typescript
import type { CaseDataRequestSummaryDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "state": null,
  "routeGroup": null,
  "audienceGroup": null,
  "productSqlName": null,
  "deliveredVersion": null,
} satisfies CaseDataRequestSummaryDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as CaseDataRequestSummaryDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


