
# TenantWebhookWorkspaceOptionDto


## Properties

Name | Type
------------ | -------------
`id` | string
`slug` | string
`name` | string
`canManage` | boolean
`eventTypes` | Array&lt;string&gt;

## Example

```typescript
import type { TenantWebhookWorkspaceOptionDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "slug": null,
  "name": null,
  "canManage": null,
  "eventTypes": null,
} satisfies TenantWebhookWorkspaceOptionDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as TenantWebhookWorkspaceOptionDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


