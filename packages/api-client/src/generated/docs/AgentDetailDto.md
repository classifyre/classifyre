
# AgentDetailDto


## Properties

Name | Type
------------ | -------------
`id` | string
`name` | string
`description` | string
`category` | string
`templateId` | string
`owner` | [AgentOwnerDto](AgentOwnerDto.md)
`status` | string
`instructions` | string
`eventTypes` | Array&lt;string&gt;
`scopeType` | string
`scopeSourceIds` | Array&lt;string&gt;
`scopeAssetIds` | Array&lt;string&gt;
`toolGroups` | Array&lt;string&gt;
`extraToolNames` | Array&lt;string&gt;
`aiProviderConfigId` | string
`maxRunsPerHour` | number
`lastTriggeredAt` | Date
`lastRunStatus` | string
`lastRunSummary` | string
`lastError` | string
`isMine` | boolean
`canEdit` | boolean
`canControl` | boolean
`createdAt` | Date
`updatedAt` | Date
`recentRuns` | [Array&lt;AgentUsageRecordDto&gt;](AgentUsageRecordDto.md)

## Example

```typescript
import type { AgentDetailDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "name": null,
  "description": null,
  "category": null,
  "templateId": null,
  "owner": null,
  "status": null,
  "instructions": null,
  "eventTypes": null,
  "scopeType": null,
  "scopeSourceIds": null,
  "scopeAssetIds": null,
  "toolGroups": null,
  "extraToolNames": null,
  "aiProviderConfigId": null,
  "maxRunsPerHour": null,
  "lastTriggeredAt": null,
  "lastRunStatus": null,
  "lastRunSummary": null,
  "lastError": null,
  "isMine": null,
  "canEdit": null,
  "canControl": null,
  "createdAt": null,
  "updatedAt": null,
  "recentRuns": null,
} satisfies AgentDetailDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as AgentDetailDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


