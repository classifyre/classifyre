
# CreateAgentDto


## Properties

Name | Type
------------ | -------------
`name` | string
`description` | string
`category` | string
`templateId` | string
`instructions` | string
`eventTypes` | Array&lt;string&gt;
`scopeType` | string
`scopeSourceIds` | Array&lt;string&gt;
`scopeAssetIds` | Array&lt;string&gt;
`toolGroups` | Array&lt;string&gt;
`extraToolNames` | Array&lt;string&gt;
`aiProviderConfigId` | string
`maxRunsPerHour` | number

## Example

```typescript
import type { CreateAgentDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "name": Access Request Reviewer,
  "description": null,
  "category": null,
  "templateId": null,
  "instructions": null,
  "eventTypes": ["access_request.created"],
  "scopeType": null,
  "scopeSourceIds": null,
  "scopeAssetIds": null,
  "toolGroups": ["access_requests:write","assets_governance:read"],
  "extraToolNames": null,
  "aiProviderConfigId": null,
  "maxRunsPerHour": null,
} satisfies CreateAgentDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as CreateAgentDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


