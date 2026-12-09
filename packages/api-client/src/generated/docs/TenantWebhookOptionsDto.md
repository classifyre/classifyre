
# TenantWebhookOptionsDto


## Properties

Name | Type
------------ | -------------
`destinations` | [Array&lt;TenantWebhookDestinationDto&gt;](TenantWebhookDestinationDto.md)
`categories` | [Array&lt;TenantWebhookCategoryDto&gt;](TenantWebhookCategoryDto.md)
`eventTypes` | [Array&lt;TenantWebhookEventTypeDto&gt;](TenantWebhookEventTypeDto.md)
`workspaces` | [Array&lt;TenantWebhookWorkspaceOptionDto&gt;](TenantWebhookWorkspaceOptionDto.md)
`canManageAll` | boolean
`canCreate` | boolean
`targetPolicy` | string
`publicUrl` | string

## Example

```typescript
import type { TenantWebhookOptionsDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "destinations": null,
  "categories": null,
  "eventTypes": null,
  "workspaces": null,
  "canManageAll": null,
  "canCreate": null,
  "targetPolicy": null,
  "publicUrl": null,
} satisfies TenantWebhookOptionsDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as TenantWebhookOptionsDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


