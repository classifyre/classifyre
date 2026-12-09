
# TenantWebhookDeliveryDto


## Properties

Name | Type
------------ | -------------
`id` | string
`endpointId` | string
`workspaceId` | string
`workspaceSlug` | string
`eventId` | string
`eventType` | string
`status` | string
`attempts` | number
`nextAttemptAt` | Date
`manual` | boolean
`requestedBy` | string
`lastStatus` | number
`lastError` | string
`createdAt` | Date
`finishedAt` | Date

## Example

```typescript
import type { TenantWebhookDeliveryDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "endpointId": null,
  "workspaceId": null,
  "workspaceSlug": null,
  "eventId": null,
  "eventType": null,
  "status": null,
  "attempts": null,
  "nextAttemptAt": null,
  "manual": null,
  "requestedBy": null,
  "lastStatus": null,
  "lastError": null,
  "createdAt": null,
  "finishedAt": null,
} satisfies TenantWebhookDeliveryDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as TenantWebhookDeliveryDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


