
# TenantWebhookCreatedDto


## Properties

Name | Type
------------ | -------------
`id` | string
`name` | string
`description` | string
`kind` | [TenantWebhookKind](TenantWebhookKind.md)
`provider` | [TenantWebhookProvider](TenantWebhookProvider.md)
`url` | string
`settings` | { [key: string]: any; }
`credentials` | [Array&lt;TenantWebhookCredentialDto&gt;](TenantWebhookCredentialDto.md)
`workspaceIds` | Array&lt;string&gt;
`workspaces` | [Array&lt;TenantWebhookWorkspaceDto&gt;](TenantWebhookWorkspaceDto.md)
`eventTypes` | Array&lt;string&gt;
`status` | string
`disabledReason` | string
`secretPreview` | string
`previousSecretExpiresAt` | Date
`payloadVersion` | string
`health` | [TenantWebhookHealthDto](TenantWebhookHealthDto.md)
`consecutiveFailures` | number
`failingSince` | Date
`lastSuccessAt` | Date
`lastFailureAt` | Date
`canManage` | boolean
`createdBy` | string
`createdByName` | string
`createdAt` | Date
`updatedAt` | Date
`secret` | string

## Example

```typescript
import type { TenantWebhookCreatedDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "name": null,
  "description": null,
  "kind": null,
  "provider": null,
  "url": null,
  "settings": null,
  "credentials": null,
  "workspaceIds": null,
  "workspaces": null,
  "eventTypes": null,
  "status": null,
  "disabledReason": null,
  "secretPreview": whsec_…k3Q=,
  "previousSecretExpiresAt": null,
  "payloadVersion": null,
  "health": null,
  "consecutiveFailures": null,
  "failingSince": null,
  "lastSuccessAt": null,
  "lastFailureAt": null,
  "canManage": null,
  "createdBy": null,
  "createdByName": null,
  "createdAt": null,
  "updatedAt": null,
  "secret": null,
} satisfies TenantWebhookCreatedDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as TenantWebhookCreatedDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


