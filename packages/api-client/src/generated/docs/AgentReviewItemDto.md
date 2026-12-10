
# AgentReviewItemDto


## Properties

Name | Type
------------ | -------------
`id` | string
`agentId` | string
`agentName` | string
`title` | string
`summary` | string
`recommendation` | string
`urgency` | string
`entityType` | string
`entityId` | string
`actionUrl` | string
`status` | string
`createdAt` | Date
`handledAt` | Date

## Example

```typescript
import type { AgentReviewItemDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "agentId": null,
  "agentName": null,
  "title": null,
  "summary": null,
  "recommendation": null,
  "urgency": null,
  "entityType": null,
  "entityId": null,
  "actionUrl": null,
  "status": null,
  "createdAt": null,
  "handledAt": null,
} satisfies AgentReviewItemDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as AgentReviewItemDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


