
# SendTenantWebhookTestDto


## Properties

Name | Type
------------ | -------------
`eventType` | string
`workspaceId` | string

## Example

```typescript
import type { SendTenantWebhookTestDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "eventType": scan.failed,
  "workspaceId": null,
} satisfies SendTenantWebhookTestDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as SendTenantWebhookTestDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


